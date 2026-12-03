import { z } from "zod";

export const trackCodeSchema = z
  .string()
  .regex(/^[A-Z][A-Z0-9_]{1,31}$/, { error: "Unknown exam track." });
export const versionCodeSchema = z
  .string()
  .regex(/^[a-z0-9][a-z0-9_.-]{1,63}$/, { error: "Unknown syllabus version." });
export const chapterCodeSchema = z
  .string()
  .regex(/^[a-z0-9][a-z0-9_-]{1,95}$/, { error: "Unknown chapter." });
