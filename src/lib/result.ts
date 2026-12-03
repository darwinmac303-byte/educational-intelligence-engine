/**
 * Typed results for the service layer (CLAUDE.md §7). Services return these
 * instead of throwing; route handlers and server actions map them to HTTP
 * status codes or UI messages. `message` is safe to show to users: it never
 * contains SQL, stack traces or another user's data.
 */
export type ServiceErrorCode =
  "invalid_input" | "unauthenticated" | "forbidden" | "not_found" | "conflict" | "internal";

export type ServiceError = {
  readonly code: ServiceErrorCode;
  readonly message: string;
  /** Field-level messages for form validation, keyed by field name. */
  readonly fields?: Readonly<Record<string, string>>;
};

export type Result<T, E = ServiceError> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: E };

export const ok = <T>(value: T): Result<T, never> => ({ ok: true, value });

export const err = (
  code: ServiceErrorCode,
  message: string,
  fields?: Record<string, string>,
): Result<never> => ({ ok: false, error: fields ? { code, message, fields } : { code, message } });

const STATUS: Record<ServiceErrorCode, number> = {
  invalid_input: 400,
  unauthenticated: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  internal: 500,
};

export function httpStatusFor(code: ServiceErrorCode): number {
  return STATUS[code];
}
