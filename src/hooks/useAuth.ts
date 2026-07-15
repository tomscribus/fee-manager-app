import { useState, useEffect } from 'react';
import { DEV_IDENTITIES, DEV_AUTH_ENABLED } from '../dev-identities';
import { apiFetch, authHeaders, API_ORIGIN } from '../api/http';

export type Scope = 'all' | 'managed' | 'affiliate' | 'internal';
export type Identity = {
  id: number; name: string; role: string; canPay: boolean; scope: Scope;
  managedCrmusers?: number[];   // scope 'managed' : crmusers gérés (info, le back fait déjà le filtrage)
  canImpersonate: boolean;   // vrai admin + DEV_IMPERSONATION (ou local) → bannière d'impersonation
};

const TOKEN_KEY       = 'commercial_token';
const IMPERSONATE_KEY = 'impersonate_token';

export function useAuth() {
  const [token, setToken] = useState<string>(() => {
    const stored = localStorage.getItem(TOKEN_KEY);
    if (DEV_AUTH_ENABLED) {
      // LOCAL uniquement : base = un token .dev admin (permet d'impersonner). Un token
      // périmé qui ne serait pas .dev est ignoré.
      if (stored && stored.endsWith('.dev')) return stored;
      const admin = DEV_IDENTITIES[0].token;
      localStorage.setItem(TOKEN_KEY, admin);
      return admin;
    }
    return stored ?? '';   // SSO : access token minté par le flow OAuth (ensureAuth)
  });

  const [impersonate, setImpersonateState] = useState<string | null>(() => localStorage.getItem(IMPERSONATE_KEY));
  const [identity, setIdentity] = useState<Identity | null>(null);

  // Identité EFFECTIVE résolue par le backend : /api/me applique l'impersonation (header
  // X-Impersonate, posé par authHeaders) et renvoie `canImpersonate`. Vaut pour dev ET SSO.
  useEffect(() => {
    if (!token) { setIdentity(null); return; }
    let alive = true;
    apiFetch(`${API_ORIGIN}/api/me`, { headers: authHeaders() })
      .then(r => (r.ok ? r.json() : null))
      .then((d: (Identity & { id: number }) | null) => {
        if (!alive) return;
        setIdentity(d && d.id ? {
          id: d.id, name: d.name, role: d.role,
          canPay: !!d.canPay, scope: d.scope ?? 'all',
          managedCrmusers: Array.isArray(d.managedCrmusers) ? d.managedCrmusers : undefined,
          canImpersonate: !!d.canImpersonate,
        } : null);
      })
      .catch(() => { if (alive) setIdentity(null); });
    return () => { alive = false; };
  }, [token, impersonate]);

  function login(t: string) {
    localStorage.setItem(TOKEN_KEY, t);
    setToken(t);
  }

  function logout() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(IMPERSONATE_KEY);
    setImpersonateState(null);
    setToken('');
  }

  // Incarne une autre identité (token .dev) ou revient à soi (null). N'a d'effet réel que
  // si le backend l'autorise (vrai admin + DEV_IMPERSONATION) — sinon le header est ignoré.
  function impersonateAs(t: string | null) {
    if (t) localStorage.setItem(IMPERSONATE_KEY, t);
    else localStorage.removeItem(IMPERSONATE_KEY);
    setImpersonateState(t);
  }

  return { token, identity, login, logout, impersonateAs, impersonating: impersonate };
}
