import { apiFetch, authHeaders, API_ORIGIN } from './http';

export type PendingPayment = {
  id:              number;
  commercial_id:   number;
  commercial_name: string;
  total_ht:        number;
  vat_eligible:    boolean;
  amount:          number;
  iban_last4:      string | null;
  has_iban:        boolean;
  has_invoice:     boolean;   // facture définitive déposée (obligatoire avant export SEPA)
  invoice_reviewed: boolean;  // facture validée par le contrôle de gestion → exportable
  advance_balance: number;    // solde d'avance du bénéficiaire (prélevable sur ce virement)
};

// Relevé « envoyé à la banque » (paying) : porte le lot SEPA.
export type SendingPayment = PendingPayment & {
  sepa_batch_id:    string;
  sepa_at:          string;
  sepa_payer:       CompanyKey | null;   // entité qui a payé ce lot (null = export antérieur)
  advance_deducted: number;   // prélèvement d'avance appliqué à ce virement
};

// Entité payeuse (compte débiteur de l'entreprise). L'IBAN n'est JAMAIS renvoyé en clair par
// l'API : seuls les 4 derniers chiffres. `source: 'secret'` = pas encore saisie dans l'écran,
// le SEPA retombe sur les secrets Cloudflare COMPANY_*.
export type CompanyKey = 'internal' | 'affiliate';
export type CompanyEntity = {
  key:        CompanyKey;
  name:       string | null;
  configured: boolean;
  iban_last4: string | null;
  bic:        string | null;
  source:     'db' | 'secret';
  updated_at: string | null;
  updated_by: string | null;
};

export type PendingResponse = {
  companies: CompanyEntity[];
  toExport: PendingPayment[];   // accepted — à exporter
  sending:  SendingPayment[];   // paying — fichier envoyé, en attente de confirmation
};

export async function getPending(): Promise<PendingResponse> {
  const res = await apiFetch(`${API_ORIGIN}/api/payments/pending`, { headers: authHeaders() });
  if (!res.ok) throw new Error('Erreur chargement des paiements');
  return res.json();
}

// Télécharge un blob XML depuis une réponse et déclenche le download navigateur.
async function downloadXml(res: Response, fallbackError: string): Promise<void> {
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    const detail = err.payees ? ` : ${err.payees.join(', ')}` : '';
    throw new Error((err.error ?? fallbackError) + detail);
  }
  // Nom du fichier depuis Content-Disposition (contient le MsgId du lot), sinon fallback.
  const cd   = res.headers.get('Content-Disposition') || '';
  const name = /filename="([^"]+)"/.exec(cd)?.[1] ?? `virements-${Date.now()}.xml`;
  const blob = await res.blob();
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href = url; a.download = name; a.click();
  URL.revokeObjectURL(url);
}

// Export : génère le SEPA ET bascule les relevés en « envoyé à la banque » (paying).
// `deductions` = prélèvements d'avance décidés par le DAF (le virement part diminué d'autant).
// Si TOUT est absorbé par les avances, le serveur répond en JSON (aucun fichier à émettre).
export async function downloadSepa(
  statementIds: number[],
  deductions?: { statementId: number; amount: number }[],
  payer?: CompanyKey,
): Promise<{ noTransfer?: boolean; message?: string }> {
  const res = await apiFetch(`${API_ORIGIN}/api/payments/sepa`, {
    method:  'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body:    JSON.stringify({
      statementIds,
      ...(deductions?.length ? { deductions } : {}),
      ...(payer ? { payer } : {}),
    }),
  });
  if (res.ok && (res.headers.get('Content-Type') || '').includes('application/json')) {
    return await res.json();   // tout absorbé : pas de fichier
  }
  await downloadXml(res, 'Erreur génération SEPA');
  return {};
}

// Re-télécharge un lot déjà envoyé (même MsgId → la banque dédupe).
export async function redownloadSepa(batchId: string): Promise<void> {
  const res = await apiFetch(`${API_ORIGIN}/api/payments/sepa/redownload`, {
    method:  'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body:    JSON.stringify({ batchId }),
  });
  await downloadXml(res, 'Erreur re-téléchargement du lot');
}

// Confirme le virement : paying → paid.
export async function markPaid(statementIds: number[]): Promise<number> {
  const res = await apiFetch(`${API_ORIGIN}/api/payments/mark-paid`, {
    method:  'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body:    JSON.stringify({ statementIds }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error ?? 'Erreur lors du marquage payé');
  }
  return (await res.json()).paid ?? 0;
}

// Annule l'envoi d'un lot rejeté : paying → accepted.
export async function revertPaying(statementIds: number[]): Promise<number> {
  const res = await apiFetch(`${API_ORIGIN}/api/payments/revert`, {
    method:  'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body:    JSON.stringify({ statementIds }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error ?? "Erreur lors de l'annulation d'envoi");
  }
  return (await res.json()).reverted ?? 0;
}

// Configure une entité payeuse. L'IBAN doit être saisi EN ENTIER (l'API ne le relit jamais).
// ⚠️ Modifier ce compte redirige les virements de commissions → réservé à `fees.payments`,
// validé côté serveur (clé mod-97) et journalisé.
export async function putCompany(
  key: CompanyKey,
  v: { name: string; iban: string; bic: string },
): Promise<{ iban_last4: string; previous_last4: string | null }> {
  const res = await apiFetch(`${API_ORIGIN}/api/payments/company/${key}`, {
    method:  'PUT',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body:    JSON.stringify(v),
  });
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? 'Erreur enregistrement du compte');
  return await res.json();
}
