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
};

export type PendingResponse = {
  company: { name: string; configured: boolean };
  data:    PendingPayment[];
};

export async function getPending(): Promise<PendingResponse> {
  const res = await apiFetch(`${API_ORIGIN}/api/payments/pending`, { headers: authHeaders() });
  if (!res.ok) throw new Error('Erreur chargement des paiements');
  return res.json();
}

export async function downloadSepa(statementIds: number[]): Promise<void> {
  const res = await apiFetch(`${API_ORIGIN}/api/payments/sepa`, {
    method:  'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body:    JSON.stringify({ statementIds }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    const detail = err.payees ? ` : ${err.payees.join(', ')}` : '';
    throw new Error((err.error ?? 'Erreur génération SEPA') + detail);
  }
  const blob = await res.blob();
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href = url;
  a.download = `virements-commissions-${Date.now()}.xml`;
  a.click();
  URL.revokeObjectURL(url);
}

export async function markPaid(statementIds: number[]): Promise<number> {
  const res = await apiFetch(`${API_ORIGIN}/api/payments/mark-paid`, {
    method:  'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body:    JSON.stringify({ statementIds }),
  });
  if (!res.ok) {
    // Remonte le message serveur (ex. échec CRM fee_status → « réessayez Payer »),
    // pas un générique. La sélection reste en place côté page → re-cliquer retente.
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error ?? 'Erreur lors du marquage payé');
  }
  return (await res.json()).paid ?? 0;
}
