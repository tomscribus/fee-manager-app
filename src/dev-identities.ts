function makeDevJwt(claims: Record<string, unknown>): string {
  const header  = btoa(JSON.stringify({ alg: 'none', typ: 'JWT' })).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  const payload = btoa(JSON.stringify(claims)).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  return `${header}.${payload}.dev`;
}

// Auto-login dev (base = token .dev admin) UNIQUEMENT en `vite dev` (localhost).
// En prod, le SSO réel est obligatoire ; la bannière d'impersonation n'apparaît que si
// le backend l'autorise (vrai admin + DEV_IMPERSONATION) via identity.canImpersonate.
export const DEV_AUTH_ENABLED = import.meta.env.DEV;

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

// Incarne un MANAGER donné avec SON périmètre (scope 'managed' + ses crmusers gérés) →
// l'admin superviseur voit exactement la vue de ce manager. claimsToIdentity lit ces claims.
export function managerToken(m: { id_crmuser: number; user_name?: string; managed_crmusers: number[] }): string {
  return makeDevJwt({
    crmuser_id: m.id_crmuser, name: m.user_name ?? `Manager ${m.id_crmuser}`,
    permissions: ['fees.statements.manage'], managed_crmusers: m.managed_crmusers,
  });
}

export const DEV_IDENTITIES: DevIdentity[] = [
  {
    // Super-admin dev ('*' = toutes les permissions). Base de l'auto-login + « Moi ».
    label: 'Admin',
    token: makeDevJwt({ id: 1, name: 'Admin Test', permissions: ['*'] }),
  },
  {
    // DAF : gestion + 2e contrôle + paiements + audit (pas de config). Ownership global.
    label: 'Contrôle gestion',
    token: makeDevJwt({ id: 1, name: 'Contrôleur de gestion', permissions: ['fees.statements.manage', 'fees.control', 'fees.payments', 'fees.audit'] }),
  },
  // Pas de « Manager » générique : on incarne uniquement les managers NOMMÉS (liste
  // dynamique dans DevBanner via getManagers), chacun avec son vrai périmètre.
];
