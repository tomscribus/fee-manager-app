import { apiFetch, authHeaders, API_ORIGIN } from './http';

export type MyBilling = {
  vat_eligible: boolean;
  iban_last4:   string | null;
  has_iban:     boolean;
  updated_at:   string | null;
};

export async function getMyBilling(): Promise<MyBilling> {
  const res = await apiFetch(`${API_ORIGIN}/api/billing/me`, { headers: authHeaders() });
  if (!res.ok) throw new Error('Erreur chargement facturation');
  return res.json();
}

// `iban` absent ⇒ inchangé ; chaîne vide ⇒ effacé.
export async function updateMyBilling(input: { vat_eligible: boolean; iban?: string }): Promise<void> {
  const res = await apiFetch(`${API_ORIGIN}/api/billing/me`, {
    method:  'PUT',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body:    JSON.stringify(input),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error ?? 'Erreur enregistrement');
  }
}
