// SSO Verlaine — OAuth 2.0 Authorization Code + PKCE contre id.groupeverlaine.com
// (app « Fees »). Modèle identique aux autres apps Verlaine : refresh token en
// localStorage, access token (aud=fees.groupeverlaine.com) minté via /token et
// envoyé en `Authorization: Bearer`. Actif uniquement hors mode dev banner.

import { DEV_AUTH_ENABLED } from '../dev-identities';

export const SSO_MODE = !DEV_AUTH_ENABLED;

const IDP          = 'https://id.groupeverlaine.com';
const CLIENT_ID    = 'fees.groupeverlaine.com';
// redirect_uri ENREGISTRÉ pour l'app Fees (fixe, pas window.location.origin :
// l'IdP le valide, et un accès via un autre domaine casserait sinon l'OAuth).
const REDIRECT_URI = 'https://fees.groupeverlaine.com/auth/callback';

const TOKEN_KEY    = 'commercial_token';      // access token (réutilise la clé existante → authHeaders inchangé)
const REFRESH_KEY  = 'fees.refresh';
const VERIFIER_KEY = 'fees.pkce_verifier';
const STATE_KEY    = 'fees.oauth_state';

// ── PKCE (Web Crypto) ─────────────────────────────────────────────────────────
function base64url(buf: ArrayBuffer | Uint8Array): string {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = '';
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function randomString(bytes = 40): string {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return base64url(a);
}
async function challengeOf(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return base64url(digest);
}

async function tokenRequest(body: Record<string, string>): Promise<{ access_token?: string; refresh_token?: string } | null> {
  try {
    const res = await fetch(`${IDP}/token`, {
      method:  'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body:    new URLSearchParams(body).toString(),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

function store(tok: { access_token?: string; refresh_token?: string }): boolean {
  if (!tok.access_token) return false;
  localStorage.setItem(TOKEN_KEY, tok.access_token);
  if (tok.refresh_token) localStorage.setItem(REFRESH_KEY, tok.refresh_token);
  return true;
}

async function exchangeCode(code: string): Promise<boolean> {
  const verifier = sessionStorage.getItem(VERIFIER_KEY) ?? '';
  const tok = await tokenRequest({
    grant_type:    'authorization_code',
    code,
    code_verifier: verifier,
    redirect_uri:  REDIRECT_URI,
    client_id:     CLIENT_ID,
  });
  sessionStorage.removeItem(VERIFIER_KEY);
  sessionStorage.removeItem(STATE_KEY);
  return tok ? store(tok) : false;
}

// Re-mint un access token depuis le refresh token. Exporté pour le retry-on-401.
export async function refreshAccessToken(): Promise<boolean> {
  const rt = localStorage.getItem(REFRESH_KEY);
  if (!rt) return false;
  const tok = await tokenRequest({ grant_type: 'refresh_token', refresh_token: rt });
  if (!tok?.access_token) { localStorage.removeItem(REFRESH_KEY); return false; }
  return store(tok);
}

async function redirectToLogin(): Promise<never> {
  const verifier = randomString();
  const state    = randomString(16);
  sessionStorage.setItem(VERIFIER_KEY, verifier);
  sessionStorage.setItem(STATE_KEY, state);
  const challenge = await challengeOf(verifier);
  const url = `${IDP}/authorize?client_id=${encodeURIComponent(CLIENT_ID)}`
    + `&redirect_uri=${encodeURIComponent(REDIRECT_URI)}`
    + `&response_type=code&state=${state}`
    + `&code_challenge_method=S256&code_challenge=${challenge}`;
  window.location.assign(url);
  return new Promise<never>(() => {}); // bloque le rendu (navigation en cours)
}

// Garantit un access token au démarrage, sinon redirige vers le login IdP.
export async function ensureAuth(): Promise<void> {
  const url = new URL(window.location.href);

  // 1) Retour du callback OAuth.
  if (url.pathname === '/auth/callback') {
    const code  = url.searchParams.get('code');
    const state = url.searchParams.get('state');
    const ok    = !!code && state !== null && state === sessionStorage.getItem(STATE_KEY)
      ? await exchangeCode(code)
      : false;
    window.history.replaceState({}, '', '/'); // nettoie code/state de l'URL
    if (ok) return;
    return redirectToLogin();
  }

  // 2) Refresh token existant → re-mint un access token frais.
  if (await refreshAccessToken()) return;

  // 3) Aucune session → login.
  return redirectToLogin();
}

export function ssoLogout(): void {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(REFRESH_KEY);
  localStorage.removeItem('impersonate_token');   // ne pas garder une impersonation après logout
  redirectToLogin();
}
