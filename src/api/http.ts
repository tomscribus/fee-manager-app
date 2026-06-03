export const API_ORIGIN = (import.meta.env.VITE_API_URL as string | undefined) ?? '';

export function authHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const token = localStorage.getItem('commercial_token') ?? '';
  return { Authorization: `Bearer ${token}`, ...extra };
}
