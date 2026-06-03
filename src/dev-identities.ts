function makeDevJwt(claims: Record<string, unknown>): string {
  const header  = btoa(JSON.stringify({ alg: 'none', typ: 'JWT' })).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  const payload = btoa(JSON.stringify(claims)).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  return `${header}.${payload}.dev`;
}

// Dev auth (DevBanner + auto-login) is on in `vite dev`, and can be enabled
// on a deployed build by setting VITE_ENABLE_DEV_AUTH=true (demo/staging only —
// the fake JWT is unsigned and lets anyone pick any role).
export const DEV_AUTH_ENABLED =
  import.meta.env.DEV || import.meta.env.VITE_ENABLE_DEV_AUTH === 'true';

export interface DevIdentity {
  label: string;
  token: string;
}

// Builds a dev token on the fly from a typed id, so any commercial/affilié can
// be impersonated without a hard-coded entry. For an affilié the id is the
// id_affiliate (used for the CRM feed); we reuse it as crmuser_id so the
// identity has a non-zero id (statements are keyed on it).
export function devTokenFor(role: 'commercial' | 'affilié', id: number, name?: string): string {
  return role === 'affilié'
    ? makeDevJwt({ role: 'affilié', crmuser_id: id, id_affiliate: id, name: name ?? `Affilié ${id}` })
    : makeDevJwt({ role: 'commercial', crmuser_id: id, name: name ?? `Commercial ${id}` });
}

export const DEV_IDENTITIES: DevIdentity[] = [
  {
    label: 'Admin',
    token: makeDevJwt({ id: 1, name: 'Admin Test', role: 'admin' }),
  },
  {
    label: 'Caroline (commercial)',
    token: makeDevJwt({ crmuser_id: 584, name: 'Caroline Martin', role: 'commercial' }),
  },
  {
    label: 'Agence Bourgoin-Jallieu (affilié)',
    token: makeDevJwt({ role: 'affilié', crmuser_id: 515, id_affiliate: 2744, name: 'Agence Bourgoin-Jallieu' }),
  },
];
