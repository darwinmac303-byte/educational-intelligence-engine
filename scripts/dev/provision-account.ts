/**
 * Owner and synthetic-account provisioning for the LOCAL Supabase stack
 * (registration is closed, so this is how accounts come to exist).
 *
 *   npm run accounts:provision -- --email owner@synthetic.eie.invalid --role super_admin [--name "Owner"]
 *   npm run accounts:provision -- --demo
 *
 * --role       a role from src/server/authz/permissions.ts (default: student).
 *              super_admin (the Owner) can be granted ONLY here: no page or
 *              API of the app can grant it.
 * --demo       creates one synthetic account per kind: Owner, content admin,
 *              support, and two students.
 *
 * Safety:
 *   * Refuses anything but a loopback Supabase URL: it uses the local stack's
 *     service-role key, which never leaves this machine and is never sent to
 *     a browser. Provisioning a hosted project is a deployment step that
 *     needs the owner's approval.
 *   * Only the reserved synthetic domains (synthetic.eie.invalid,
 *     example.test) are accepted; real people's accounts need the owner's
 *     approval and the security review first.
 *   * The password comes from EIE_PROVISION_PASSWORD, or a random one is
 *     generated and printed once. Nothing is written to disk.
 *   * The role insert is recorded in audit_log by the existing trigger.
 */
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { parseArgs } from "node:util";
import { createClient } from "@supabase/supabase-js";

const ROLES = [
  "student",
  "contributor",
  "reviewer",
  "senior_reviewer",
  "rights_manager",
  "content_admin",
  "support",
  "analyst",
  "super_admin",
] as const;
type Role = (typeof ROLES)[number];

const SYNTHETIC = /@(synthetic\.eie\.invalid|example\.test)$/i;

function fail(message: string): never {
  console.error(`provision-account: ${message}`);
  process.exit(1);
}

function localStack(): { url: string; serviceKey: string } {
  let raw: string;
  try {
    raw = execFileSync("npx", ["supabase", "status", "-o", "json"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
  } catch {
    fail("the local Supabase stack is not running (npm run db:start).");
  }
  const s = JSON.parse(raw.slice(raw.indexOf("{"))) as {
    API_URL: string;
    SERVICE_ROLE_KEY: string;
  };
  const host = new URL(s.API_URL).hostname;
  if (host !== "127.0.0.1" && host !== "localhost")
    fail("only a local (loopback) stack is allowed.");
  return { url: s.API_URL, serviceKey: s.SERVICE_ROLE_KEY };
}

type Spec = { email: string; role: Role; name: string };

async function provision(spec: Spec, password: string) {
  const { url, serviceKey } = localStack();
  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Find an existing account by exact e-mail (paged; local stacks are small).
  let userId: string | undefined;
  for (let page = 1; page <= 50 && !userId; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) fail(`could not list users: ${error.message}`);
    userId = data.users.find((u) => u.email?.toLowerCase() === spec.email.toLowerCase())?.id;
    if (data.users.length < 200) break;
  }

  let created = false;
  if (!userId) {
    const { data, error } = await admin.auth.admin.createUser({
      email: spec.email,
      password,
      email_confirm: true,
      user_metadata: { full_name: spec.name },
    });
    if (error || !data.user) fail(`could not create ${spec.email}: ${error?.message ?? "no user"}`);
    userId = data.user.id;
    created = true;
  }

  if (spec.role !== "student") {
    const { error } = await admin
      .from("user_roles")
      .upsert(
        { user_id: userId, role: spec.role },
        { onConflict: "user_id,role", ignoreDuplicates: true },
      );
    if (error) fail(`could not grant ${spec.role}: ${error.message}`);
  }
  console.log(
    `${created ? "created " : "existing"}  ${spec.role.padEnd(14)} ${spec.email}${created ? `  password: ${password}` : ""}`,
  );
}

const { values } = parseArgs({
  options: {
    email: { type: "string" },
    role: { type: "string", default: "student" },
    name: { type: "string" },
    demo: { type: "boolean", default: false },
  },
});

const password = (): string =>
  process.env.EIE_PROVISION_PASSWORD ?? `Eie-${randomBytes(9).toString("base64url")}-1`;

if (values.demo) {
  const specs: Spec[] = [
    { email: "owner@synthetic.eie.invalid", role: "super_admin", name: "Synthetic Owner" },
    {
      email: "content.admin@synthetic.eie.invalid",
      role: "content_admin",
      name: "Synthetic Content Admin",
    },
    { email: "support@synthetic.eie.invalid", role: "support", name: "Synthetic Support" },
    { email: "student.a@synthetic.eie.invalid", role: "student", name: "Synthetic Student A" },
    { email: "student.b@synthetic.eie.invalid", role: "student", name: "Synthetic Student B" },
  ];
  for (const spec of specs) await provision(spec, password());
} else {
  const email = values.email?.trim();
  if (!email) fail("give --email, or --demo.");
  if (!SYNTHETIC.test(email)) {
    fail(
      "only synthetic addresses (@synthetic.eie.invalid, @example.test) until the owner approves real accounts.",
    );
  }
  const role = values.role as Role;
  if (!ROLES.includes(role)) fail(`unknown role ${values.role}; one of ${ROLES.join(", ")}.`);
  await provision(
    { email, role, name: values.name ?? email.split("@")[0] ?? "Account" },
    password(),
  );
}
