import type { SupabaseClient } from "@supabase/supabase-js";
import type { QueryClient } from "@tanstack/react-query";
import type { Database } from "@/integrations/supabase/types";
import { hasFreeCreatorAccess } from "@/lib/access";

export const UNLOCK_INVALIDATION_KEYS = [
  ["payments"],
  ["unlocked"],
  ["video"],
  ["student-db"],
  ["student-workspace"],
  ["owner-db"],
  ["owner-workspace"],
  ["parent-db"],
  ["parent-workspace"],
  ["role-dashboard"],
  ["public", "course"],
] as const;

export async function invalidateCourseUnlockQueries(qc: QueryClient): Promise<void> {
  await Promise.all(
    UNLOCK_INVALIDATION_KEYS.map((queryKey) => qc.invalidateQueries({ queryKey: [...queryKey] })),
  );
}

/**
 * Ensures the student has an enrollment row for the course once staff approve payment,
 * so the course and all its unlocked videos appear immediately in My Courses & Continue Learning.
 */
export async function ensureEnrollmentForApprovedPayment(
  sb: SupabaseClient<Database>,
  userId: string,
  courseId: string,
): Promise<void> {
  if (!userId || !courseId) return;
  const { data: existing } = await sb
    .from("enrollments")
    .select("id")
    .eq("user_id", userId)
    .eq("course_id", courseId)
    .maybeSingle();

  if (existing?.id) return;

  const { error } = await sb
    .from("enrollments")
    .insert({ user_id: userId, course_id: courseId });
  if (error && error.code !== "23505") {
    console.warn("Could not auto-enroll student after payment approval:", error.message);
  }
}

export async function checkCourseUnlockedForUser(
  sb: SupabaseClient<Database>,
  params: {
    courseId: string | undefined;
    userId: string | undefined;
    isStaff?: boolean | undefined;
    roles?: readonly string[] | undefined;
    instructorId?: string | null | undefined;
    isFreeCourse?: boolean | undefined;
  },
): Promise<boolean> {
  const { courseId, userId, isStaff, roles: providedRoles, instructorId, isFreeCourse } = params;
  if (!courseId || !userId) return false;
  if (
    isFreeCourse ||
    isStaff ||
    hasFreeCreatorAccess(providedRoles) ||
    (instructorId && instructorId === userId)
  ) {
    return true;
  }

  try {
    const { data: roleRows } = await sb.from("user_roles").select("role").eq("user_id", userId);
    const roles = (roleRows ?? []).map((r) => r.role);
    if (hasFreeCreatorAccess(roles)) {
      return true;
    }
  } catch {
    // Ignore role lookup errors
  }

  const { data } = await sb
    .from("payments")
    .select("id")
    .eq("course_id", courseId)
    .eq("user_id", userId)
    .eq("status", "approved")
    .limit(1);

  return (data ?? []).length > 0;
}

/**
 * Subscribes to live payment & enrollment updates for a user so video access unlocks
 * immediately when an Owner or Admin approves payment without waiting for a manual refresh.
 */
export function subscribeToUserPaymentUnlocks(
  sb: SupabaseClient<Database>,
  userId: string | undefined,
  onChange: () => void,
): () => void {
  if (!userId || typeof window === "undefined") return () => {};

  const cleanups: Array<() => void> = [];

  const handleStorage = (e: StorageEvent) => {
    if (e.key === "ezana_mock_payments" || e.key === "ezana_mock_enrollments") {
      onChange();
    }
  };
  window.addEventListener("storage", handleStorage);
  cleanups.push(() => window.removeEventListener("storage", handleStorage));

  const maybeRealtime = sb as unknown as {
    channel?: (name: string) => {
      on: (
        type: string,
        filter: Record<string, string>,
        cb: () => void,
      ) => ReturnType<NonNullable<typeof maybeRealtime.channel>>;
      subscribe: () => unknown;
    };
    removeChannel?: (ch: unknown) => Promise<unknown>;
  };

  if (typeof maybeRealtime.channel === "function") {
    try {
      const ch = maybeRealtime
        .channel(`course-unlocks-${userId}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "payments",
            filter: `user_id=eq.${userId}`,
          },
          () => onChange(),
        )
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "enrollments",
            filter: `user_id=eq.${userId}`,
          },
          () => onChange(),
        );
      ch.subscribe();
      cleanups.push(() => {
        if (typeof maybeRealtime.removeChannel === "function") {
          void maybeRealtime.removeChannel(ch);
        }
      });
    } catch {
      // Ignore if realtime is disabled
    }
  }

  return () => {
    for (const fn of cleanups) fn();
  };
}
