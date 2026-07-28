// Permissions Fees (miroir du back). Autorisation 100% permissions : plus de « rôle ».
export const PERM = {
  STATEMENTS:  'fees.statements.manage',
  CONTROL:     'fees.control',
  PAYMENTS:    'fees.payments',
  CONFIG:      'fees.config',
  AUDIT:       'fees.audit',
  IMPERSONATE: 'fees.impersonate',
  PURGE:       'fees.purge',   // purge manuelle d'un relevé + ses fees (outil pilote)
} as const;

// A la permission `perm` ? ('*' = super-admin.)
export function can(perms: string[] | undefined, perm: string): boolean {
  return !!perms && (perms.includes('*') || perms.includes(perm));
}

// Back-office = au moins une permission `fees.*` (ou '*'). Sinon = payé (espace perso).
export function isBackOffice(perms: string[] | undefined): boolean {
  return !!perms && perms.some(p => p === '*' || p.startsWith('fees.'));
}
