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

// Impersonne n'importe quel crmuser par son id. Le rôle ne sert qu'à séparer
// admin / non-admin ; la consultation se fait par crmuser_id (la clé du relevé),
// peu importe interne ou affilié — le CRM résout la population à la génération.
export function devTokenFor(crmuserId: number, name?: string): string {
  return makeDevJwt({ role: 'commercial', crmuser_id: crmuserId, name: name ?? `crmuser ${crmuserId}` });
}

export const DEV_IDENTITIES: DevIdentity[] = [
  {
    // canPay → l'admin de dev a aussi le rôle DAF (accès Paiements) en local/démo.
    label: 'Admin',
    token: makeDevJwt({ id: 1, name: 'Admin Test', role: 'admin', canPay: true, scope: 'all' }),
  },
  {
    // Manager affilié : ne voit/génère/valide que les relevés affiliés.
    label: 'Manager affilié',
    token: makeDevJwt({ id: 1, name: 'Manager Affilié', role: 'admin', scope: 'affiliate' }),
  },
  {
    // Manager interne : ne voit/génère/valide que les relevés internes.
    label: 'Manager interne',
    token: makeDevJwt({ id: 1, name: 'Manager Interne', role: 'admin', scope: 'internal' }),
  },
];
