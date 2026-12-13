export type ApiErrorBody = {
  statusCode?: number;
  error?: string;
  message?: string | string[];
  code?: string;
  /** Stable refinement of `code`, e.g. EMAIL_TAKEN / USERNAME_TAKEN on 409. */
  reason?: string;
};

export class GatewayError extends Error {
  constructor(
    public readonly status: number,
    public readonly body: ApiErrorBody | null,
    message?: string,
  ) {
    super(message ?? bodyMessage(body) ?? `Request failed (${status})`);
    this.name = "GatewayError";
  }
}

function bodyMessage(body: ApiErrorBody | null): string | undefined {
  const message = body?.message;
  if (Array.isArray(message)) return message.filter(Boolean).join(" ");
  return typeof message === "string" && message ? message : undefined;
}

/**
 * One user-facing sentence for any failure. Server bodies are "safe errors"
 * (no stack or secrets), so a 4xx message is shown as-is; 5xx and network
 * failures get a generic sentence instead of internals.
 */
export function describeError(err: unknown, fallback: string): string {
  if (err instanceof GatewayError) {
    if (err.status === 401) return "Your session ended. Sign in again.";
    if (err.status === 403)
      return bodyMessage(err.body) ?? "You don't have access to this.";
    if (err.status === 429) return "Too many attempts. Wait a moment and try again.";
    if (err.status >= 500) return "Something went wrong on our side. Try again.";
    return bodyMessage(err.body) ?? fallback;
  }
  if (err instanceof TypeError) {
    // fetch() rejects with TypeError when the network or CORS fails.
    return "Can't reach KinVue. Check your connection and try again.";
  }
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}
