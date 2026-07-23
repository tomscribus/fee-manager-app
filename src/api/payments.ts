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
};

// Relevé « envoyé à la banque » (paying) : porte le lot SEPA.
export type SendingPayment = PendingPayment & {
  sepa_batch_id: string;
  sepa_at:       string;
};

export type PendingResponse = {
  company:  { name: string; configured: boolean };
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
export async function downloadSepa(statementIds: number[]): Promise<void> {
  const res = await apiFetch(`${API_ORIGIN}/api/payments/sepa`, {
    method:  'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body:    JSON.stringify({ statementIds }),
  });
  await downloadXml(res, 'Erreur génération SEPA');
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
