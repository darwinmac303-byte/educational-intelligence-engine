import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getSessionUser } from "@/server/auth";
import { getAttempt } from "@/server/exams";
import { createUserClient } from "@/server/supabase/server";
import { AttemptRunner } from "./AttemptRunner";

export const metadata: Metadata = { title: "Attempt" };

export default async function AttemptPage({ params }: PageProps<"/attempts/[id]">) {
  const { id } = await params;
  const client = await createUserClient();
  const user = await getSessionUser(client);
  if (!user.ok) redirect(`/login?next=/attempts/${id}`);
  const attempt = await getAttempt(client, id);
  if (!attempt.ok) notFound();
  return <AttemptRunner attempt={attempt.value} />;
}
