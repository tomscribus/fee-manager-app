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
    // Fee controller (comme l'IdP) : 2e contrôle + revue facture (fees.control) + impersonation.
    // Ownership global (voit tous les relevés) mais PAS d'actions manager/commercial ni paiement ;
    // peut IMPERSONNER un manager (fees.impersonate) → la bannière liste les managers.
    // `fees.config` = accès Règles / Groupes de règles / Sources de données.
    label: 'Fee controller',
    token: makeDevJwt({ id: 1, name: 'Fee controller', permissions: ['fees.control', 'fees.audit', 'fees.impersonate', 'fees.purge', 'fees.config'] }),
  },
  {
    // Fee payer (comme l'IdP) : export SEPA + mark-paid (fees.payments) + impersonation.
    // Ownership global ; PAS de 2e contrôle ni action commerciale ; peut impersonner un manager.
    // `fees.config` = accès Règles / Groupes de règles / Sources de données.
    label: 'Fee payer',
    token: makeDevJwt({ id: 1, name: 'Fee payer', permissions: ['fees.payments', 'fees.audit', 'fees.impersonate', 'fees.purge', 'fees.config'] }),
  },
  // Pas de « Manager » générique : on incarne uniquement les managers NOMMÉS (liste
  // dynamique dans DevBanner via getManagers), chacun avec son vrai périmètre.
];
