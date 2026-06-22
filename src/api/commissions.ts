import { apiFetch, authHeaders, API_ORIGIN } from './http';
import type { FeeItem, StatementStatus } from './statements';

// Une ligne du grand livre = un fee item persisté + l'état de son relevé + le propriétaire.
export type LedgerRow = FeeItem & {
  statementStatus: StatementStatus;
  commercialId:    number;
  commercialName:  string;
};

// Une commission « en attente » (live), pas encore sur un relevé.
export type PendingItem = {
  type:           string;
  label:          string;
  dealProjectId?: number;
  dealName?:      string;
  amount:         number;
  computedAmount?: number;
  quoteRef?:      string;
  quoteDate?:     string;
  contactId?:     number;
  categories?:    string[];
};

async function req<T>(path: string): Promise<T> {
  const res = await apiFetch(`${API_ORIGIN}/api/commissions${path}`, { headers: authHeaders() });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error((err as { error?: string }).error ?? res.statusText);
  }
  return res.json();
}

export const commissionsApi = {
  // Persisté (sur relevés), filtrable par user et plage de dates.
  ledger: (filters: { commercialId?: number; from?: string; to?: string }): Promise<LedgerRow[]> => {
    const p = new URLSearchParams();
    if (filters.commercialId != null) p.set('commercial_id', String(filters.commercialId));
    if (filters.from) p.set('from', filters.from);
    if (filters.to)   p.set('to', filters.to);
    const qs = p.toString();
    return req(qs ? `?${qs}` : '');
  },

  // Live (pending) d'une personne — calculé au drill-down uniquement.
  live: (crmuserId: number): Promise<PendingItem[]> =>
    req(`/live?crmuser_id=${crmuserId}`),
};
