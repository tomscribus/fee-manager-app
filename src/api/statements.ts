export type StatementStatus = 'generated' | 'validated' | 'contested' | 'accepted' | 'paid';

export type FeeItem = {
  id: number;
  statementId: number;
  type: 'rule_commission' | 'manual';
  label: string;
  dealProjectId: number | null;
  dealName: string | null;
  amount: number;
  computedAmount: number | null;     // montant moteur d'origine (avant ajustement admin)
  totalTtc: number | null;           // TTC du DEVIS (valeur de la vente), informatif
  adjustmentComment: string | null;  // justification de l'ajustement admin
  rulesDetail: {
    ruleId: number;
    ruleName: string;
    commission: number;
    op?: 'multiply' | 'add' | 'subtract';
    value?: number;
    terms?: { role: 'base' | 'multiplier' | 'addition'; kind: 'fixed' | 'field' | 'range'; field?: string; value: number }[];
  }[] | null;
  quoteRef: string | null;
  quoteDate: string | null;
  installDate: string | null;
  contactId: number | null;
  contactName: string | null;
  categories: string[] | null;
  reviewed: boolean;                 // coche « lu/vérifié » (aide à la revue admin)
  createdAt: string;
};

export type Statement = {
  id: number;
  commercialId: number;
  commercialName: string;
  status: StatementStatus;
  disputeComment: string | null;
  invoicePath: string | null;
  // Statut TVA EFFECTIF du payé (figé au dépôt facture, sinon live billing). Pilote
  // l'affichage TTC vs HT (un non-assujetti 293B est payé en HT). Défaut = assujetti.
  vatEligible?: boolean;
  total: number;
  createdAt: string;
  items: FeeItem[];
  itemCount?: number;
  categories?: string[];
  // Période réelle (du plus ancien au plus récent des dates de pose) — fournie par la
  // liste ; sur le détail/PDF on la recalcule depuis items[].installDate.
  minInstallDate?: string | null;
  maxInstallDate?: string | null;
};

import { apiFetch, authHeaders, API_ORIGIN } from './http';
import type { EstimateLineItem } from './commercial';

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await apiFetch(`${API_ORIGIN}/api/statements${path}`, {
    ...init,
    headers: { ...authHeaders(), ...(init?.headers as Record<string, string> ?? {}) },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(`HTTP ${res.status} — ${(err as { error: string }).error ?? res.statusText}`);
  }
  if (res.status === 204) return undefined as T;
  return res.json();
}

export const statementsApi = {
  list: (): Promise<Statement[]> =>
    req(''),

  get: (id: number): Promise<Statement> =>
    req(`/${id}`),

  // crmuser_ids qui ont des devis installés (candidats à un relevé) — pour ne
  // générer que pour eux au lieu des ~581.
  candidates: (): Promise<number[]> =>
    req<{ data: number[] }>('/candidates').then(r => r.data),

  // Génération par lot CÔTÉ SERVEUR (le worker borne le débit CRM) → fiable & rapide.
  generateAllBatch: (people: { crmuser_id: number; name: string; id_affiliate?: number }[]): Promise<{ created: number; skipped: number; failed: number; failures: { crmuserId: number; name: string; error: string }[] }> =>
    req('/generate-all', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ people }),
    }),

  // Résout les noms de contacts en live depuis le CRM (par contact_id).
  enrich: (id: number): Promise<{ contactId: number | null; contactName: string }[]> =>
    req(`/${id}/enrich`),

  // Récupère la facture déposée (fichier) → object URL à ouvrir dans un onglet.
  invoiceUrl: async (id: number): Promise<string> => {
    const res = await apiFetch(`${API_ORIGIN}/api/statements/${id}/invoice`, { headers: authHeaders() });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return URL.createObjectURL(await res.blob());
  },

  // Lignes des devis (postes produits) par project_id, depuis le CRM.
  estimateItems: (id: number): Promise<Record<string, EstimateLineItem[]>> =>
    req(`/${id}/estimate-items`),

  // Admin génère (ou régénère) le relevé d'une personne. Feed unifié : le CRM
  // résout la population (interne / propriétaire d'agence / membre) via le crmuser_id.
  generate: (crmuserId: number, name: string, idAffiliate = 0): Promise<Statement | null> =>
    req('/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ crmuser_id: crmuserId, name, id_affiliate: idAffiliate }),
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

  // Admin ajuste le montant d'une ligne (relevé à valider uniquement) avec justification.
  editFeeItem: (statementId: number, itemId: number, amount: number, comment: string): Promise<FeeItem> =>
    req(`/${statementId}/fee-items/${itemId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount, comment }),
    }),

  // Coche « lu/vérifié » sur une ligne (aide à la revue admin).
  setItemReviewed: (statementId: number, itemId: number, reviewed: boolean): Promise<FeeItem> =>
    req(`/${statementId}/fee-items/${itemId}/reviewed`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reviewed }),
    }),

  delete: (id: number): Promise<void> =>
    req(`/${id}`, { method: 'DELETE' }),
};
