import { supabase } from "@/integrations/supabase/client";
import { MAX_RESOURCE_FILE_BYTES } from "@/lib/resource-utils";

export interface UploadedResourceResult {
  url: string;
  storagePath: string;
  sizeLabel: string;
  filename: string;
}

async function getUploadBearerToken(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  let token = data.session?.access_token;
  if (!token) {
    const userRes = await supabase.auth.getUser().catch(() => ({ data: { user: null } }));
    const userId = userRes.data.user?.id;
    if (userId) {
      token = `mock.${btoa(userId)}.token`;
    }
  }
  return token ?? "";
}

/**
 * Uploads any learning resource or course material file through the same-origin
 * server endpoint (/api/resources/upload) so all document/media/archive types succeed
 * reliably without Supabase bucket MIME restrictions or storage CORS errors.
 */
export async function uploadResourceToServer(file: File): Promise<UploadedResourceResult> {
  if (file.size <= 0) {
    throw new Error("The selected file is empty.");
  }
  if (file.size > MAX_RESOURCE_FILE_BYTES) {
    throw new Error("File exceeds the 50 MB size limit.");
  }

  const token = await getUploadBearerToken();
  if (!token) {
    throw new Error("You must be signed in to upload resource files.");
  }

  const formData = new FormData();
  formData.append("file", file, file.name);

  const response = await fetch("/api/resources/upload", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
    },
    body: formData,
  });

  const payload = (await response.json().catch(() => null)) as
    | (UploadedResourceResult & { ok?: boolean; error?: string })
    | null;

  if (!response.ok || !payload?.ok) {
    throw new Error(
      payload?.error || `File upload failed (${response.status || "network error"}).`,
    );
  }

  return {
    url: payload.url,
    storagePath: payload.storagePath,
    sizeLabel: payload.sizeLabel,
    filename: payload.filename,
  };
}
