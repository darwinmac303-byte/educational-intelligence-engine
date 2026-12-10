"use server";

import { revalidatePath } from "next/cache";
import type { Result } from "@/lib/result";
import { requireStaff, type Permission } from "@/server/authz";
import {
  changeStaffRole,
  confirmSyllabusVersion,
  findAccount,
  setFeatureFlag,
  setStudentStatus,
  type StaffAccount,
} from "@/server/owner";
import { createUserClient } from "@/server/supabase/server";
import type { ActionState } from "./action-state";

// Server actions of the owner console. Each checks the caller's permission
// here first (a refused caller learns nothing more), then calls a service
// that validates the input; the database function checks the permission a
// third time and writes the audit row. Nothing here trusts a role or user id
// sent by the browser: the actor is always the signed-in session.

const text = (fd: FormData, key: string) => fd.get(key)?.toString() ?? "";

async function staffClient(permission: Permission) {
  const client = await createUserClient();
  const staff = await requireStaff(client, permission);
  return staff.ok ? client : null;
}

const DENIED: ActionState = { tone: "error", message: "You do not have permission to do this." };

function answer(result: Result<unknown>, done: string, paths: readonly string[]): ActionState {
  if (!result.ok) return { tone: "error", message: result.error.message };
  for (const p of paths) revalidatePath(p);
  return { tone: "info", message: done };
}

// --- Students -----------------------------------------------------------------

export async function setStudentStatusAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const client = await staffClient("students.manage_access");
  if (!client) return DENIED;
  const userId = text(fd, "userId");
  const status = text(fd, "status");
  if (status === "suspended" && fd.get("confirm") !== "yes") {
    return { tone: "error", message: "Tick the box to confirm the suspension." };
  }
  const result = await setStudentStatus(client, { userId, status, reason: text(fd, "reason") });
  return answer(
    result,
    status === "suspended"
      ? "Account suspended. Every session of this student has been ended."
      : "Account reactivated. The student can sign in again.",
    [`/owner/students/${userId}`, "/owner/students"],
  );
}

// --- Administrators ---------------------------------------------------------------

export type FindState = ActionState & { readonly account?: StaffAccount | null };

export async function findAccountAction(_p: FindState, fd: FormData): Promise<FindState> {
  const client = await staffClient("roles.manage");
  if (!client) return DENIED;
  const result = await findAccount(client, { email: text(fd, "email") });
  if (!result.ok) return { tone: "error", message: result.error.message };
  if (result.value === null) {
    return {
      tone: "error",
      message:
        "No account has that e-mail address. Registration is closed: new staff accounts are created with the provisioning script (see Settings).",
      account: null,
    };
  }
  return { account: result.value };
}

export async function grantRoleAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const client = await staffClient("roles.manage");
  if (!client) return DENIED;
  const result = await changeStaffRole(client, "grant", {
    userId: text(fd, "userId"),
    role: text(fd, "role"),
  });
  return answer(result, "Role granted. It applies on the account's next page load.", [
    "/owner/admins",
  ]);
}

export async function revokeRoleAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const client = await staffClient("roles.manage");
  if (!client) return DENIED;
  const result = await changeStaffRole(client, "revoke", {
    userId: text(fd, "userId"),
    role: text(fd, "role"),
  });
  return answer(result, "Role revoked. It stops working on the account's next request.", [
    "/owner/admins",
  ]);
}

// --- Settings ------------------------------------------------------------------------

export async function setFlagAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const client = await staffClient("settings.manage");
  if (!client) return DENIED;
  const result = await setFeatureFlag(client, {
    key: text(fd, "key"),
    enabled: text(fd, "enabled"),
  });
  return answer(result, "Setting saved and recorded in the audit log.", [
    "/owner/settings",
    "/owner",
  ]);
}

// --- Curriculum -------------------------------------------------------------------------

export async function confirmSyllabusAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const client = await staffClient("exams.configure");
  if (!client) return DENIED;
  const result = await confirmSyllabusVersion(client, {
    versionId: text(fd, "versionId"),
    typedCode: text(fd, "typedCode"),
  });
  return answer(
    result,
    "Syllabus version confirmed. It is now frozen; corrections need a new version.",
    ["/owner/curriculum"],
  );
}
