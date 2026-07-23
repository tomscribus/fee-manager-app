import { useState, useEffect } from 'react';
import { DEV_IDENTITIES, DEV_AUTH_ENABLED } from '../dev-identities';
import { apiFetch, authHeaders, API_ORIGIN } from '../api/http';

export type Identity = {
  id: number; name: string;
  perms: string[];              // permissions Fees ('*' = super-admin) — axe autorisation
  managedCrmusers?: number[];   // ownership (le back fait déjà le filtrage)
  canImpersonate: boolean;      // fees.impersonate + DEV_IMPERSONATION (ou local) → bannière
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
  // Token valide (IdP) mais compte NON autorisé sur fee-manager (pas de compte CRM ni
  // permission) → 401/403 sur /api/me → on affiche « accès refusé », pas une page blanche.
  const [denied, setDenied] = useState(false);

  // Identité EFFECTIVE résolue par le backend : /api/me applique l'impersonation (header
  // X-Impersonate, posé par authHeaders) et renvoie `canImpersonate`. Vaut pour dev ET SSO.
  useEffect(() => {
    if (!token) { setIdentity(null); setDenied(false); return; }
    let alive = true;
    apiFetch(`${API_ORIGIN}/api/me`, { headers: authHeaders() })
      .then(async r => {
        if (!alive) return;
        if (r.ok) {
          const d = await r.json() as (Identity & { id: number }) | null;
          setDenied(false);
          setIdentity(d && d.id ? {
            id: d.id, name: d.name,
            perms: Array.isArray(d.perms) ? d.perms : [],
            managedCrmusers: Array.isArray(d.managedCrmusers) ? d.managedCrmusers : undefined,
            canImpersonate: !!d.canImpersonate,
          } : null);
        } else {
          // Token valide (IdP) mais refusé par fee-manager (pas de compte CRM / permission).
          setIdentity(null);
          setDenied(r.status === 401 || r.status === 403);
        }
      })
      .catch(() => { if (alive) { setIdentity(null); setDenied(false); } });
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

  return { token, identity, denied, login, logout, impersonateAs, impersonating: impersonate };
}
