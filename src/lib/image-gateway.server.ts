import { GoogleGenAI, type GenerateContentResponse } from "@google/genai";

export const GEMINI_IMAGE_MODEL = "gemini-3.1-flash-lite-image";
export const LOVABLE_IMAGE_MODEL = "google/gemini-2.5-flash-image";
export const LOVABLE_AI_GATEWAY_URL = "https://ai.gateway.lovable.dev/v1/chat/completions";

export type CourseThumbnailPromptInput = {
  title: string;
  shortDescription?: string | undefined;
  description?: string | undefined;
  level?: string | undefined;
  category?: string | undefined;
};

export type GeneratedImageResult = {
  b64Json: string;
  mimeType: string;
};

export function buildCourseThumbnailPrompt(input: CourseThumbnailPromptInput): string {
  const title = input.title.trim();
  const subjectDetails = [
    input.category?.trim(),
    input.shortDescription?.trim(),
    input.description?.trim().slice(0, 240),
  ]
    .filter(Boolean)
    .join(". ");
  const level = input.level?.trim() || "Beginner";

  return [
    `Create a masterpiece, ultra-high-resolution 16:9 professional course cover thumbnail design for "${title}".`,
    subjectDetails ? `Course subject focus and core topics: ${subjectDetails}.` : "",
    `Target learner level: ${level}.`,
    "Visual style: Highly engaging, visually descriptive, premium editorial e-learning hero art with exquisite visual clarity, professional color harmony of deep emerald green, warm burnished gold, and sophisticated cream neutrals, cinematic studio lighting, and rich depth of field.",
    "Composition: Centered balanced focal point with clean negative space, polished conceptual details, and compelling symbolic imagery directly representing the course topic.",
    "Strict exclusions: No blurry elements, no random artifacts, no letters, no text, no watermarks, and no UI chrome.",
  ]
    .filter(Boolean)
    .join(" ");
}

export function extractGeminiImageResult(
  response: GenerateContentResponse,
): GeneratedImageResult | null {
  for (const part of response.candidates?.[0]?.content?.parts ?? []) {
    if (part.inlineData?.data) {
      return {
        b64Json: part.inlineData.data,
        mimeType: part.inlineData.mimeType ?? "image/png",
      };
    }
  }
  return null;
}

export function parseDataUrlImage(dataUrl: string): GeneratedImageResult | null {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/s);
  if (!match?.[2]) return null;
  return {
    mimeType: match[1] || "image/png",
    b64Json: match[2].trim(),
  };
}

export function extractLovableImageResult(payload: unknown): GeneratedImageResult | null {
  if (!payload || typeof payload !== "object") return null;
  const root = payload as {
    choices?: Array<{
      message?: {
        images?: Array<{ image_url?: { url?: string }; url?: string }>;
        content?: string | Array<{ type?: string; image_url?: { url?: string } }>;
      };
    }>;
    data?: Array<{ b64_json?: string; mime_type?: string }>;
  };

  const firstData = root.data?.[0];
  if (firstData?.b64_json) {
    return {
      b64Json: firstData.b64_json,
      mimeType: firstData.mime_type ?? "image/png",
    };
  }

  const msg = root.choices?.[0]?.message;
  if (!msg) return null;

  for (const img of msg.images ?? []) {
    const url = img.image_url?.url ?? img.url;
    if (typeof url === "string") {
      const parsed = parseDataUrlImage(url);
      if (parsed) return parsed;
    }
  }

  if (Array.isArray(msg.content)) {
    for (const part of msg.content) {
      const url = part?.image_url?.url;
      if (typeof url === "string") {
        const parsed = parseDataUrlImage(url);
        if (parsed) return parsed;
      }
    }
  }

  if (typeof msg.content === "string") {
    const dataUrlMatch = msg.content.match(/data:image\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=]+/);
    if (dataUrlMatch) {
      const parsed = parseDataUrlImage(dataUrlMatch[0]);
      if (parsed) return parsed;
    }
  }

  return null;
}

export function formatImageSsePayload(result: GeneratedImageResult): string {
  const payload = JSON.stringify({
    type: "image_generation.completed",
    b64_json: result.b64Json,
    mime_type: result.mimeType,
  });
  return `event: image_generation.completed\ndata: ${payload}\n\n`;
}

export function createGeminiClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

export async function generateCourseThumbnailWithLovable(
  lovableApiKey: string,
  prompt: string,
  signal?: AbortSignal,
): Promise<GeneratedImageResult> {
  const res = await fetch(LOVABLE_AI_GATEWAY_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${lovableApiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: LOVABLE_IMAGE_MODEL,
      messages: [{ role: "user", content: prompt }],
      modalities: ["image", "text"],
    }),
    ...(signal ? { signal } : {}),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    const err = new Error(errText || `AI gateway image generation failed (${res.status})`);
    (err as { status?: number }).status = res.status;
    throw err;
  }

  const json = (await res.json()) as unknown;
  const image = extractLovableImageResult(json);
  if (!image) {
    throw new Error("AI gateway returned no image data.");
  }
  return image;
}

export async function generateCourseThumbnailImage(
  apiKey: string,
  prompt: string,
  signal?: AbortSignal,
): Promise<GeneratedImageResult> {
  const ai = createGeminiClient(apiKey);
  const response = await ai.models.generateContent({
    model: GEMINI_IMAGE_MODEL,
    contents: {
      parts: [{ text: prompt }],
    },
    config: {
      imageConfig: {
        aspectRatio: "16:9",
      },
      ...(signal ? { abortSignal: signal } : {}),
    },
  });

  const image = extractGeminiImageResult(response);
  if (!image) {
    throw new Error("Gemini API returned no image data.");
  }
  return image;
}

export async function generateCourseThumbnailAuto(
  keys: { geminiApiKey?: string | undefined; lovableApiKey?: string | undefined },
  prompt: string,
  signal?: AbortSignal,
): Promise<GeneratedImageResult> {
  const geminiKey = keys.geminiApiKey?.trim();
  const lovableKey = keys.lovableApiKey?.trim();

  if (geminiKey) {
    try {
      return await generateCourseThumbnailImage(geminiKey, prompt, signal);
    } catch (err) {
      if (lovableKey) {
        return await generateCourseThumbnailWithLovable(lovableKey, prompt, signal);
      }
      throw err;
    }
  }

  if (lovableKey) {
    return await generateCourseThumbnailWithLovable(lovableKey, prompt, signal);
  }

  const missingErr = new Error(
    "Missing AI API key: configure GEMINI_API_KEY or LOVABLE_API_KEY in Settings > Secrets.",
  );
  (missingErr as { status?: number }).status = 500;
  throw missingErr;
}
