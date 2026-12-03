import { NextResponse, type NextRequest } from "next/server";
import { signOut } from "@/server/auth";
import { createUserClient } from "@/server/supabase/server";

/** POST only, so a link or image on another site cannot sign the user out. */
export async function POST(request: NextRequest) {
  const client = await createUserClient();
  await signOut(client);
  // 303 turns the POST into a GET of the home page.
  return NextResponse.redirect(new URL("/", request.nextUrl.origin), { status: 303 });
}
