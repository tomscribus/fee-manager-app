import { apiFetch, authHeaders, API_ORIGIN } from './http';

export type Payee = {
  id:           number;
  user_name:    string;
  id_profil:    number;
  id_affiliate: number;
  type:         'interne' | 'affilié';
  vat_eligible: boolean;
  iban_last4:   string | null;
  has_iban:     boolean;
};

export async function getPayees(): Promise<Payee[]> {
  const res = await apiFetch(`${API_ORIGIN}/api/payees`, { headers: authHeaders() });
  if (!res.ok) throw new Error('Erreur chargement des payés');
  const json = await res.json();
  return json.data ?? [];
}

// `iban` absent ⇒ inchangé ; chaîne vide ⇒ effacé ; sinon validé/enregistré.
export async function updatePayee(
  crmuserId: number,
  input: { vat_eligible: boolean; iban?: string },
): Promise<void> {
  const res = await apiFetch(`${API_ORIGIN}/api/payees/${crmuserId}`, {
    method:  'PUT',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body:    JSON.stringify(input),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error ?? 'Erreur enregistrement');
  }
}
