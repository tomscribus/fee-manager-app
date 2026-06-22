export const API_ORIGIN = (import.meta.env.VITE_API_URL as string | undefined) ?? '';

export function authHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const token = localStorage.getItem('commercial_token') ?? '';
  return { Authorization: `Bearer ${token}`, ...extra };
}

// Wrapper fetch commun à toute l'app : `credentials: 'include'` pour que le cookie
// SSO `id_at` (Domain=.groupeverlaine.com) soit envoyé en cross-origin. À coupler
// avec le CORS `credentials: true` + origine explicite côté Worker.
export function apiFetch(input: string, init: RequestInit = {}): Promise<Response> {
  return fetch(input, { ...init, credentials: 'include' });
}
