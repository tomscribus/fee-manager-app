import { useState, useEffect } from 'react';
import { DEV_IDENTITIES, DEV_AUTH_ENABLED } from '../dev-identities';
import { SSO_MODE } from '../auth/sso';
import { apiFetch, authHeaders, API_ORIGIN } from '../api/http';

export type Scope = 'all' | 'affiliate' | 'internal';
export type Identity = { id: number; name: string; role: string; canPay: boolean; scope: Scope };

const TOKEN_KEY = 'commercial_token';

function decodeJwtClaims(token: string): Record<string, unknown> | null {
  try {
    const [, payload] = token.split('.');
    if (!payload) return null;
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(base64)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function claimsToIdentity(claims: Record<string, unknown>): Identity | null {
  const id = Number(claims['crmuser_id'] ?? claims['id'] ?? 0);
  if (!id) return null;
  const roles = Array.isArray(claims['roles']) ? (claims['roles'] as unknown[]).map(String) : [];
  const scopeRaw = claims['scope'];
  const scope: Scope = scopeRaw === 'affiliate' || scopeRaw === 'internal' ? scopeRaw
    : roles.includes('manager-affilie') ? 'affiliate'
    : roles.includes('manager-interne') ? 'internal' : 'all';
  return {
    id,
    name: String(claims['name'] ?? claims['user_name'] ?? `User ${id}`),
    role: String(claims['role'] ?? 'commercial'),
    canPay: claims['canPay'] === true || roles.includes('DAF'),
    scope,
  };
}

export function useAuth() {
  const [token, setToken] = useState<string>(() => {
    const stored = localStorage.getItem(TOKEN_KEY);
    if (DEV_AUTH_ENABLED && DEV_IDENTITIES.length > 0) {
      // Mode dev/démo : on n'utilise QUE des tokens dev (suffixe .dev). Un token SSO
      // périmé en localStorage ne décode pas en identité (→ page blanche) : on l'ignore
      // et on repart sur l'identité dev par défaut.
      if (stored && stored.endsWith('.dev')) return stored;
      const devToken = DEV_IDENTITIES[0].token;
      localStorage.setItem(TOKEN_KEY, devToken);
      return devToken;
    }
    if (stored) return stored;
    return '';
  });

  // Dev : identité décodée du token (synchrone). SSO : le token Fees ne porte pas
  // crmuser_id/role en clair → on la résout via le backend (/api/me).
  const [identity, setIdentity] = useState<Identity | null>(() =>
    SSO_MODE || !token ? null : claimsToIdentity(decodeJwtClaims(token) ?? {}),
  );

  useEffect(() => {
    if (!SSO_MODE) {
      setIdentity(token ? claimsToIdentity(decodeJwtClaims(token) ?? {}) : null);
      return;
    }
    if (!token) { setIdentity(null); return; }
    let alive = true;
    apiFetch(`${API_ORIGIN}/api/me`, { headers: authHeaders() })
      .then(r => (r.ok ? r.json() : null))
      .then((d: Identity | null) => { if (alive) setIdentity(d && d.id ? { id: d.id, name: d.name, role: d.role, canPay: !!d.canPay, scope: d.scope ?? 'all' } : null); })
      .catch(() => { if (alive) setIdentity(null); });
    return () => { alive = false; };
  }, [token]);

  function login(t: string) {
    localStorage.setItem(TOKEN_KEY, t);
    setToken(t);
  }

  function logout() {
    localStorage.removeItem(TOKEN_KEY);
    setToken('');
  }

  return { token, identity, login, logout };
}
