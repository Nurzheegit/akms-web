import { t } from "./i18n";
export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function api<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method,
    headers: { "X-Requested-With": "akms", ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    const fields = data.errors?.map((e: { field: string; message: string }) => `${e.field}: ${e.message}`).join("; ");
    if (response.status === 401 && !path.startsWith("/auth")) window.dispatchEvent(new Event("akms:signed-out"));
    throw new ApiError(response.status, fields || t(data.detail || response.statusText));
  }
  return (response.status === 204 ? undefined : await response.json()) as T;
}
