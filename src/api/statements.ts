export type StatementStatus = 'draft' | 'submitted' | 'validated' | 'paid';

export type FeeItem = {
  id: number;
  statementId: number;
  type: 'rule_commission' | 'manual';
  label: string;
  dealProjectId: number | null;
  dealName: string | null;
  amount: number;
  rulesDetail: {
    ruleId: number;
    ruleName: string;
    commission: number;
    op?: 'multiply' | 'add' | 'subtract';
    value?: number;
  }[] | null;
  quoteRef: string | null;
  contactId: number | null;
  contactName: string | null;
  categories: string[] | null;
  createdAt: string;
};

export type Statement = {
  id: number;
  commercialId: number;
  commercialName: string;
  status: StatementStatus;
  invoicePath: string | null;
  total: number;
  createdAt: string;
  items: FeeItem[];
  itemCount?: number;
  categories?: string[];
};

import { authHeaders, API_ORIGIN } from './http';

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_ORIGIN}/api/statements${path}`, {
    ...init,
    headers: { ...authHeaders(), ...(init?.headers as Record<string, string> ?? {}) },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error((err as { error: string }).error ?? res.statusText);
  }
  if (res.status === 204) return undefined as T;
  return res.json();
}

export const statementsApi = {
  list: (): Promise<Statement[]> =>
    req(''),

  get: (id: number): Promise<Statement> =>
    req(`/${id}`),

  create: (commercialId: number, commercialName: string): Promise<Statement> =>
    req('', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ commercial_id: commercialId, commercial_name: commercialName }),
    }),

  updateStatus: (id: number, status: StatementStatus): Promise<Statement> =>
    req(`/${id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    }),

  addFeeItem: (id: number, label: string, amount: number): Promise<FeeItem> =>
    req(`/${id}/fee-items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ label, amount }),
    }),

  deleteFeeItem: (statementId: number, itemId: number): Promise<void> =>
    req(`/${statementId}/fee-items/${itemId}`, { method: 'DELETE' }),

  delete: (id: number): Promise<void> =>
    req(`/${id}`, { method: 'DELETE' }),

  downloadPdf: async (id: number): Promise<void> => {
    const res = await fetch(`${API_ORIGIN}/api/statements/${id}/pdf`, { headers: authHeaders() });
    if (!res.ok) throw new Error('Impossible de télécharger le PDF');
    const blob = await res.blob();
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href     = url;
    a.download = `appel-facture-${String(id).padStart(4, '0')}.pdf`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  },
};
