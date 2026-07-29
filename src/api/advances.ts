import { apiFetch, authHeaders, API_ORIGIN } from './http';

// Un mouvement du portefeuille : montant SIGNÉ (>0 avance accordée, <0 prélèvement).
// `statement_id` non-null = prélèvement né du paiement de ce relevé.
export type Advance = {
  id:              number;
  crmuser_id:      number;
  commercial_name: string;
  label:           string;
  amount:          number;
  statement_id:    number | null;
  created_at:      string;
};

export type AdvanceBalance = { crmuser_id: number; commercial_name: string; balance: number };
export type AdvancesResponse = { balances: AdvanceBalance[]; entries: Advance[] };

export async function getAdvances(): Promise<AdvancesResponse> {
  const res = await apiFetch(`${API_ORIGIN}/api/advances`, { headers: authHeaders() });
  if (!res.ok) throw new Error('Erreur chargement des avances');
  return res.json();
}

export async function createAdvance(input: {
  crmuser_id: number; commercial_name: string; label: string; amount: number;
}): Promise<Advance> {
  const res = await apiFetch(`${API_ORIGIN}/api/advances`, {
    method:  'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body:    JSON.stringify(input),
  });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "Erreur création de l'avance");
  return res.json();
}

export async function deleteAdvance(id: number): Promise<void> {
  const res = await apiFetch(`${API_ORIGIN}/api/advances/${id}`, { method: 'DELETE', headers: authHeaders() });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? 'Erreur suppression');
}
