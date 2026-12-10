import { z } from "zod";

export const CLASS_LEVELS = ["9", "10", "11", "12", "dropper"] as const;

export const emailPasswordSchema = z.object({
  email: z.email({ error: "Enter a valid email address." }).max(254),
  // Mirrors supabase/config.jsonc: at least 8 characters, letters and digits.
  password: z
    .string()
    .min(8, { error: "Use at least 8 characters." })
    .max(72, { error: "Use at most 72 characters." })
    .regex(/[A-Za-z]/, { error: "Include at least one letter." })
    .regex(/[0-9]/, { error: "Include at least one digit." }),
});
export type EmailPasswordInput = z.infer<typeof emailPasswordSchema>;

export const profileUpdateSchema = z
  .object({
    displayName: z
      .string()
      .trim()
      .min(1, { error: "Enter a name." })
      .max(80, { error: "Use at most 80 characters." })
      .optional(),
    classLevel: z.enum(CLASS_LEVELS).nullable().optional(),
    dateOfBirth: z.iso
      .date({ error: "Use the format YYYY-MM-DD." })
      .refine((value) => value >= "1900-01-01" && value <= new Date().toISOString().slice(0, 10), {
        error: "Enter a real date of birth.",
      })
      .nullable()
      .optional(),
    /** true records that onboarding is finished (the time is set on the server). */
    onboardingCompleted: z.literal(true).optional(),
  })
  .strict();
export type ProfileUpdateInput = z.infer<typeof profileUpdateSchema>;

export const enrollmentSchema = z
  .object({
    trackId: z.uuid({ error: "Choose an exam track." }),
    targetYear: z.coerce
      .number()
      .int()
      .min(2025, { error: "Choose a year from 2025." })
      .max(2100)
      .nullable()
      .optional(),
    isPrimary: z.boolean().default(false),
  })
  .strict();
export type EnrollmentInput = z.input<typeof enrollmentSchema>;

/** Turns Zod issues into one message per field for forms. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? issue.path.join(".") : "form";
    fields[key] ??= issue.message;
  }
  return fields;
}
