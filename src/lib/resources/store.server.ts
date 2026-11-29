import fs from "node:fs";
import path from "node:path";
import type { AppRole } from "@/lib/auth";
import { createMockSupabaseClient } from "@/integrations/supabase/mock";
import { hasModulePermission } from "@/lib/owner/logic";
import { createAuthedSupabase, getOwnerWorkspaceState } from "@/lib/owner/store.server";
import {
  MAX_RESOURCE_FILE_BYTES,
  VALID_RESOURCE_PATH,
  contentTypeForFilename,
  formatFileSizeLabel,
  resourceFileUrl,
  sanitizeResourceFilename,
} from "@/lib/resource-utils";

export const RESOURCES_STORAGE_BUCKET = "learning-resources";
const RESOURCES_ROOT = path.resolve(process.cwd(), ".data", "resources");

let bucketInitPromise: Promise<void> | null = null;

export function resolveSafeLocalResourcePath(storagePath: string): string {
  const normalized = storagePath.trim().replace(/^\/+/, "");
  if (!normalized || normalized.includes("..") || !VALID_RESOURCE_PATH.test(normalized)) {
    throw new Error("Invalid resource storage path.");
  }
  const resolved = path.resolve(RESOURCES_ROOT, normalized);
  if (!resolved.startsWith(RESOURCES_ROOT + path.sep)) {
    throw new Error("Resource path escapes allowed directory.");
  }
  return resolved;
}

export async function authorizeResourceUpload(
  request: Request,
): Promise<
  | { ok: true; userId: string; roles: AppRole[]; isMock: boolean }
  | { ok: false; response: Response }
> {
  const supabaseUrl = process.env["SUPABASE_URL"];
  const supabaseKey = process.env["SUPABASE_PUBLISHABLE_KEY"];
  const authHeader = request.headers.get("authorization");

  const hasUploadPermission = (roles: AppRole[]) => {
    const state = getOwnerWorkspaceState();
    return (
      hasModulePermission(state.rolePermissions, roles, "resources", "create") ||
      hasModulePermission(state.rolePermissions, roles, "resources", "edit") ||
      hasModulePermission(state.rolePermissions, roles, "courses", "create") ||
      hasModulePermission(state.rolePermissions, roles, "courses", "edit")
    );
  };

  if (!supabaseUrl || !supabaseKey) {
    const mockClient = createMockSupabaseClient();
    const token = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    let userId: string | null = null;
    if (token.startsWith("mock.")) {
      try {
        userId = Buffer.from(token.split(".")[1] ?? "", "base64").toString("utf8");
      } catch {
        userId = null;
      }
    }
    if (!userId) {
      const { data } = await mockClient.auth.getUser();
      userId = data.user?.id ?? null;
    }
    if (!userId) {
      return {
        ok: false,
        response: Response.json({ error: "Unauthorized: sign in required." }, { status: 401 }),
      };
    }
    const { data: roleRows } = await mockClient
      .from("user_roles")
      .select("role")
      .eq("user_id", userId);
    const roles = (roleRows ?? []).map((r) => r.role as AppRole);
    const effectiveRoles: AppRole[] = roles.length ? roles : ["owner"];
    const isStaffOrInstructor =
      effectiveRoles.includes("owner") ||
      effectiveRoles.includes("admin") ||
      effectiveRoles.includes("instructor");
    if (!isStaffOrInstructor || !hasUploadPermission(effectiveRoles)) {
      return {
        ok: false,
        response: Response.json(
          { error: "Forbidden: resource upload permission required." },
          { status: 403 },
        ),
      };
    }
    return { ok: true, userId, roles: effectiveRoles, isMock: true };
  }

  if (!authHeader?.startsWith("Bearer ")) {
    return {
      ok: false,
      response: Response.json({ error: "Unauthorized: sign in required." }, { status: 401 }),
    };
  }
  const token = authHeader.slice(7).trim();
  const supabase = createAuthedSupabase(supabaseUrl, supabaseKey, token);
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims(token);
  const userId = claimsData?.claims?.sub;
  if (claimsError || !userId) {
    return {
      ok: false,
      response: Response.json({ error: "Unauthorized: invalid session." }, { status: 401 }),
    };
  }

  const { data: roleRows, error: roleError } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", userId);
  if (roleError) {
    return {
      ok: false,
      response: Response.json({ error: "Could not verify account role." }, { status: 500 }),
    };
  }
  const roles = (roleRows ?? []).map((r) => r.role as AppRole);
  const isStaffOrInstructor =
    roles.includes("owner") || roles.includes("admin") || roles.includes("instructor");
  if (!isStaffOrInstructor || !hasUploadPermission(roles)) {
    return {
      ok: false,
      response: Response.json(
        { error: "Forbidden: your role cannot upload course or learning resources." },
        { status: 403 },
      ),
    };
  }

  return { ok: true, userId, roles, isMock: false };
}

async function ensureLearningResourcesBucket() {
  const supabaseUrl = process.env["SUPABASE_URL"];
  const serviceKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!supabaseUrl || !serviceKey) return false;

  if (!bucketInitPromise) {
    bucketInitPromise = (async () => {
      try {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { error } = await supabaseAdmin.storage.createBucket(RESOURCES_STORAGE_BUCKET, {
          public: false,
          fileSizeLimit: MAX_RESOURCE_FILE_BYTES,
        });
        if (error && !/already exists|duplicate/i.test(error.message)) {
          console.warn("[resources] createBucket warning:", error.message);
        }
      } catch (err) {
        console.warn("[resources] createBucket skipped:", err);
      }
    })();
  }

  await bucketInitPromise;
  return true;
}

export async function saveResourceFile(params: {
  userId: string;
  filename: string;
  contentType?: string | null;
  bytes: Buffer;
}): Promise<{ url: string; storagePath: string; sizeLabel: string; filename: string }> {
  const { userId, filename, bytes } = params;
  if (!userId || !/^[a-zA-Z0-9_-]{8,64}$/.test(userId)) {
    throw new Error("Invalid uploader identifier.");
  }
  if (!bytes || bytes.byteLength === 0) {
    throw new Error("Cannot upload an empty file.");
  }
  if (bytes.byteLength > MAX_RESOURCE_FILE_BYTES) {
    throw new Error("File exceeds the 50 MB upload limit.");
  }

  const safeName = sanitizeResourceFilename(filename);
  const storagePath = `${userId}/${crypto.randomUUID()}-${safeName}`;
  const resolvedLocal = resolveSafeLocalResourcePath(storagePath);
  const resolvedType =
    params.contentType && params.contentType.trim()
      ? params.contentType.trim()
      : contentTypeForFilename(safeName);

  let savedLocally = false;
  try {
    fs.mkdirSync(path.dirname(resolvedLocal), { recursive: true });
    fs.writeFileSync(resolvedLocal, bytes);
    savedLocally = true;
  } catch (err) {
    console.warn("[resources] Local disk write failed:", err);
  }

  let savedToSupabase = false;
  if (await ensureLearningResourcesBucket()) {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { error } = await supabaseAdmin.storage
        .from(RESOURCES_STORAGE_BUCKET)
        .upload(storagePath, bytes, {
          contentType: resolvedType,
          upsert: true,
        });
      if (!error) {
        savedToSupabase = true;
      } else {
        console.warn("[resources] Supabase bucket upload warning:", error.message);
      }
    } catch (err) {
      console.warn("[resources] Supabase bucket upload error:", err);
    }
  }

  if (!savedLocally && !savedToSupabase) {
    throw new Error("Could not store uploaded resource file on server.");
  }

  return {
    url: resourceFileUrl(storagePath),
    storagePath,
    sizeLabel: formatFileSizeLabel(bytes.byteLength),
    filename: safeName,
  };
}

export async function readResourceFile(storagePath: string): Promise<{
  body: Buffer | Blob;
  contentType: string;
  filename: string;
} | null> {
  const safePath = storagePath.trim().replace(/^\/+/, "");
  if (!safePath || safePath.includes("..") || !VALID_RESOURCE_PATH.test(safePath)) {
    return null;
  }

  const filename = safePath.split("/").pop() ?? "resource";
  const localPath = resolveSafeLocalResourcePath(safePath);
  if (fs.existsSync(localPath)) {
    const stat = fs.statSync(localPath);
    if (stat.isFile()) {
      return {
        body: fs.readFileSync(localPath),
        contentType: contentTypeForFilename(safePath),
        filename,
      };
    }
  }

  const supabaseUrl = process.env["SUPABASE_URL"];
  const serviceKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (supabaseUrl && serviceKey) {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    for (const bucket of [RESOURCES_STORAGE_BUCKET, "course-covers"] as const) {
      const { data, error } = await supabaseAdmin.storage.from(bucket).download(safePath);
      if (!error && data) {
        const resolvedType =
          data.type && data.type !== "application/octet-stream"
            ? data.type
            : contentTypeForFilename(safePath);
        return { body: data, contentType: resolvedType, filename };
      }
    }
  }

  return null;
}
