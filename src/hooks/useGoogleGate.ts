import { useState, useCallback } from 'react';

// Frontend-only access gate: a valid Google sign-in from an allowed domain is
// required to load the app. This is NOT API security (the Worker still trusts
// the role token) — it only keeps the page from being open to the public until
// the real centralized auth is wired in. The gate is active only when a Client
// ID is configured, so builds without it keep working unchanged.
const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;
const EMAIL_KEY = 'google_email';

// Explicit allowlist, set at build time (comma-separated), e.g.
// VITE_ALLOWED_EMAILS="thomas.schreiber@groupeverlaine.fr,dylan.attia@groupeverlaine.fr"
const ALLOWED_EMAILS = new Set(
  (import.meta.env.VITE_ALLOWED_EMAILS as string | undefined ?? '')
    .split(',')
    .map(e => e.trim().toLowerCase())
    .filter(Boolean),
);

function decodeJwt(jwt: string): Record<string, unknown> | null {
  try {
    const [, payload] = jwt.split('.');
    if (!payload) return null;
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(decodeURIComponent(escape(atob(base64)))) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function useGoogleGate() {
  const gateEnabled = Boolean(CLIENT_ID);
  const [email, setEmail] = useState<string | null>(() => localStorage.getItem(EMAIL_KEY));
  const [error, setError] = useState<string>('');

  const signIn = useCallback((credential: string) => {
    const claims = decodeJwt(credential);
    const em     = typeof claims?.email === 'string' ? claims.email.toLowerCase() : '';
    if (!claims || claims.email_verified !== true || !ALLOWED_EMAILS.has(em)) {
      setError(`Accès non autorisé pour ${em || 'ce compte'}.`);
      return;
    }
    localStorage.setItem(EMAIL_KEY, em);
    setEmail(em);
    setError('');
  }, []);

  const signOut = useCallback(() => {
    localStorage.removeItem(EMAIL_KEY);
    setEmail(null);
  }, []);

  return { gateEnabled, passed: !gateEnabled || Boolean(email), email, error, signIn, signOut };
}
