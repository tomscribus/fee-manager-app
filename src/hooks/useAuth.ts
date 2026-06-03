import { useState, useMemo } from 'react';
import { DEV_IDENTITIES, DEV_AUTH_ENABLED } from '../dev-identities';

export type Identity = { id: number; name: string; role: string };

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
  return {
    id,
    name: String(claims['name'] ?? claims['user_name'] ?? `User ${id}`),
    role: String(claims['role'] ?? 'commercial'),
  };
}

export function useAuth() {
  const [token, setToken] = useState<string>(() => {
    const stored = localStorage.getItem(TOKEN_KEY);
    if (stored) return stored;
    if (DEV_AUTH_ENABLED && DEV_IDENTITIES.length > 0) {
      const devToken = DEV_IDENTITIES[0].token;
      localStorage.setItem(TOKEN_KEY, devToken);
      return devToken;
    }
    return '';
  });

  const identity = useMemo<Identity | null>(() => {
    if (!token) return null;
    const claims = decodeJwtClaims(token);
    return claims ? claimsToIdentity(claims) : null;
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
