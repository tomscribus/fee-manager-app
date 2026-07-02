export const API_ORIGIN = (import.meta.env.VITE_API_URL as string | undefined) ?? '';

export function authHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const token = localStorage.getItem('commercial_token') ?? '';
  // Impersonation : un admin qui « incarne » un autre rôle envoie ce header ; le backend
  // ne l'applique QUE si le vrai token est admin + DEV_IMPERSONATION (sinon ignoré).
  const impersonate = localStorage.getItem('impersonate_token');
  return {
    Authorization: `Bearer ${token}`,
    ...(impersonate ? { 'X-Impersonate': impersonate } : {}),
    ...extra,
  };
}

// Wrapper fetch commun à toute l'app. En SSO, retry-on-401 : si l'access token a
// expiré, on le re-mint via le refresh token et on rejoue la requête une fois.
import { SSO_MODE, refreshAccessToken } from '../auth/sso';

export async function apiFetch(input: string, init: RequestInit = {}): Promise<Response> {
  let res = await fetch(input, { ...init, credentials: 'include' });
  if (res.status === 401 && SSO_MODE && await refreshAccessToken()) {
    const headers = { ...(init.headers as Record<string, string> | undefined), ...authHeaders() };
    res = await fetch(input, { ...init, headers, credentials: 'include' });
  }
  return res;
}
