import { GoogleGenAI } from "@google/genai";

export const GEMINI_TEXT_MODEL = "gemini-4-hydrogen";
export const LOVABLE_TEXT_MODEL = "google/gemini-2.5-flash";
export const LOVABLE_AI_GATEWAY_URL = "https://ai.gateway.lovable.dev/v1/chat/completions";

function stripJsonCodeFence(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced?.[1] ? fenced[1].trim() : trimmed;
}

export async function generateJsonWithAiAuto(options: {
  prompt: string;
  systemInstruction: string;
  geminiApiKey?: string | undefined;
  lovableApiKey?: string | undefined;
}): Promise<string> {
  const geminiKey = options.geminiApiKey?.trim();
  const lovableKey = options.lovableApiKey?.trim();

  if (geminiKey) {
    try {
      const ai = new GoogleGenAI({
        apiKey: geminiKey,
        httpOptions: {
          headers: { "User-Agent": "aistudio-build" },
        },
      });
      const response = await ai.models.generateContent({
        model: GEMINI_TEXT_MODEL,
        contents: options.prompt,
        config: {
          responseMimeType: "application/json",
          systemInstruction: options.systemInstruction,
        },
      });
      return stripJsonCodeFence(response.text ?? "{}");
    } catch (err) {
      if (!lovableKey) throw err;
    }
  }

  if (lovableKey) {
    const res = await fetch(LOVABLE_AI_GATEWAY_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${lovableKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: LOVABLE_TEXT_MODEL,
        messages: [
          { role: "system", content: options.systemInstruction },
          { role: "user", content: options.prompt },
        ],
        response_format: { type: "json_object" },
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(errText || `AI gateway request failed (${res.status})`);
    }

    const payload = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    return stripJsonCodeFence(payload.choices?.[0]?.message?.content ?? "{}");
  }

  throw new Error(
    "Missing AI API key: configure GEMINI_API_KEY or LOVABLE_API_KEY in Settings > Secrets.",
  );
}
