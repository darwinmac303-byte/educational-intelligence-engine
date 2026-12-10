import { NextResponse, type NextRequest } from "next/server";
import { signOut } from "@/server/auth";
import { createUserClient } from "@/server/supabase/server";

/**
 * POST only, so a link or image on another site cannot sign the user out
 * (the proxy also refuses cross-site POSTs). `scope=global` ends every
 * session of the account, on every device.
 */
export async function POST(request: NextRequest) {
  const form = await request.formData().catch(() => null);
  const global = form?.get("scope") === "global";
  const client = await createUserClient();
  await signOut(client, global ? "global" : "local");
  // 303 turns the POST into a GET.
  const to = global ? "/login?reason=signed_out" : "/";
  return NextResponse.redirect(new URL(to, request.nextUrl.origin), { status: 303 });
}
