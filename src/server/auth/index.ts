// Public entry point of the auth module (ADR-001: modules talk only through
// their entry points). Owns profiles, roles and enrolments.
export * from "./auth-service";
export * from "./enrollment-service";
export * from "./profile-service";
export * from "./session";
export { CLASS_LEVELS } from "./schemas";
export type { EnrollmentInput, ProfileUpdateInput } from "./schemas";
