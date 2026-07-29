export type StatementStatus = 'generated' | 'validated' | 'contested' | 'accepted' | 'approved' | 'paying' | 'paid';

export type FeeItem = {
  id: number;
  statementId: number;
  type: 'rule_commission' | 'manual';
  label: string;
  dealProjectId: number | null;   // id du DEVIS (id_prestation)
  crmProjectId: number | null;    // id du PROJET CRM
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
  // Type de la date d'éligibilité : 'pose' (PV/PAC), 'mairie' ou 'acompte' (ITE). Null = ancienne
  // ligne → traitée comme 'pose'. Détermine le libellé affiché à droite du nom.
  installDateKind: 'pose' | 'mairie' | 'acompte' | null;
  contactId: number | null;
  contactName: string | null;
  categories: string[] | null;
  reviewed: boolean;                 // coche « lu/vérifié » (aide à la revue admin)
  // Contestation ligne à ligne par le commercial (au refus) : montant proposé + motif.
  // Null = ligne non contestée. Affiché au manager pour cibler la correction.
  disputeAmount: number | null;
  disputeComment: string | null;
  createdAt: string;
};

export type Statement = {
  id: number;
  commercialId: number;
  commercialName: string;
  status: StatementStatus;
  disputeComment: string | null;
  // Origine du refus quand status='contested' : pilote la revalidation (commercial → validated,
  // daf → accepted). Null hors contested.
  contestedBy?: 'commercial' | 'daf' | null;
  invoicePath: string | null;
  // Facture DÉPOSÉE mais recalée par l'OCR, garée en attente de contrôle MANUEL par le DAF
  // (bypass OCR). `pendingOcr` = le diff (pourquoi ça n'a pas matché), affiché au DAF.
  pendingInvoicePath?: string | null;
  pendingOcr?: OcrResult | null;
  // Horodatage de la validation de la facture par le contrôle de gestion (dernière garde
  // avant export SEPA). Null = facture déposée mais pas encore validée → non exportable.
  invoiceReviewedAt?: string | null;
  // Statut TVA EFFECTIF du payé (figé au dépôt facture, sinon live billing). Pilote
  // l'affichage TTC vs HT (un non-assujetti 293B est payé en HT). Défaut = assujetti.
  vatEligible?: boolean;
  total: number;
  // Mois de clôture (référence) 'YYYY-MM' choisi à la génération = borne cumulative. Null pour
  // les relevés générés sans mois. Distinct de la période réelle des lignes (min/maxInstallDate).
  closingMonth?: string | null;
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
import type { EstimateLineItem, OcrResult } from './commercial';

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
  // `month` = mois de clôture 'YYYY-MM' : ne prend que les commissions dont la date ≤ fin de mois.
  generateAllBatch: (people: { crmuser_id: number; name: string; id_affiliate?: number }[], month?: string): Promise<{ created: number; existing: number; skipped: number; failed: number; failures: { crmuserId: number; name: string; error: string }[] }> =>
    req('/generate-all', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(month ? { people, month } : { people }),
    }),

  // Résout les noms de contacts en live depuis le CRM (par contact_id).
  enrich: (id: number): Promise<{ contactId: number | null; contactName: string }[]> =>
    req(`/${id}/enrich`),

  // Récupère la facture déposée (fichier) → object URL à ouvrir dans un onglet.
  // opts.pending : sert le fichier RECALÉ en attente de contrôle DAF (au lieu de l'officiel).
  invoiceUrl: async (id: number, opts?: { pending?: boolean }): Promise<string> => {
    const q = opts?.pending ? '?pending=1' : '';
    const res = await apiFetch(`${API_ORIGIN}/api/statements/${id}/invoice${q}`, { headers: authHeaders() });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return URL.createObjectURL(await res.blob());
  },

  // DAF débloque une facture recalée par l'OCR (bypass) : promeut le fichier garé en facture
  // officielle. Motif obligatoire (tracé en audit). Réservé au DAF (canPay) côté back.
  forceValidateInvoice: (id: number, reason: string): Promise<Statement> =>
    req(`/${id}/invoice/force-validate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason }),
    }),

  // Contrôle de gestion valide la facture déposée (dernière garde avant export SEPA).
  approveInvoice: (id: number): Promise<Statement> =>
    req(`/${id}/invoice/approve`, { method: 'POST' }),

  // Contrôle de gestion rejette la facture déposée : elle est effacée (le commercial re-dépose).
  rejectInvoice: (id: number, comment: string): Promise<Statement> =>
    req(`/${id}/invoice/reject`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ comment }),
    }),

  // Lignes des devis (postes produits) par project_id, depuis le CRM.
  estimateItems: (id: number): Promise<Record<string, EstimateLineItem[]>> =>
    req(`/${id}/estimate-items`),

  // Admin génère (ou régénère) le relevé d'une personne. Feed unifié : le CRM
  // résout la population (interne / propriétaire d'agence / membre) via le crmuser_id.
  generate: (crmuserId: number, name: string, idAffiliate = 0, month?: string): Promise<Statement | null> =>
    req('/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(month ? { crmuser_id: crmuserId, name, id_affiliate: idAffiliate, month } : { crmuser_id: crmuserId, name, id_affiliate: idAffiliate }),
    }),

  updateStatus: (id: number, status: StatementStatus): Promise<Statement> =>
    req(`/${id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    }),

  // Manager revalide un relevé contesté → route selon l'origine (commercial → validated,
  // daf → accepted). Remplace l'ancien updateStatus('validated') pour un contesté.
  revalidate: (id: number): Promise<Statement> =>
    req(`/${id}/revalidate`, { method: 'PATCH' }),

  // DAF, 2e contrôle : valide (accepted → approved) ou refuse (→ contested[daf]).
  approve: (id: number): Promise<Statement> =>
    req(`/${id}/approve`, { method: 'PATCH' }),
  dafRefuse: (id: number, payload: { comment?: string; lines?: { itemId: number; amount: number; comment: string }[] }): Promise<Statement> =>
    req(`/${id}/daf-refuse`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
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

  // Purge manuelle (outil pilote) : supprime le relevé + toutes ses fees, tout statut.
  // Permission dédiée fees.purge côté back.
  purge: (id: number): Promise<{ purged: boolean; feesDeleted: number }> =>
    req(`/${id}/purge`, { method: 'DELETE' }),

  // Supprime une ligne (relevé éditable) → le devis redevient « en attente ».
  deleteFeeItem: (statementId: number, itemId: number): Promise<void> =>
    req(`/${statementId}/fee-items/${itemId}`, { method: 'DELETE' }),
};
