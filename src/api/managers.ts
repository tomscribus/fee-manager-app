import { apiFetch, authHeaders, API_ORIGIN } from './http';

export type Manager = { id_crmuser: number; user_name: string; managed_crmusers: number[] };

// Liste des managers + leur périmètre (crmusers gérés) — pour l'impersonation superviseur.
// Tolère les deux formats CRM : `managed_crmusers: number[]` OU `managed: "1,2,3"` (GROUP_CONCAT).
export async function getManagers(): Promise<Manager[]> {
  const res = await apiFetch(`${API_ORIGIN}/api/managers`, { headers: authHeaders() });
  if (!res.ok) throw new Error('Erreur chargement managers');
  const j = await res.json();
  const rows = (j.data ?? j ?? []) as Array<Record<string, unknown>>;
  return rows.map(m => ({
    id_crmuser: Number(m.id_crmuser),
    user_name:  String(m.user_name ?? `Manager ${m.id_crmuser}`),
    managed_crmusers: Array.isArray(m.managed_crmusers)
      ? (m.managed_crmusers as unknown[]).map(Number)
      : String(m.managed ?? m.managed_crmusers ?? '').split(',').map(s => Number(s.trim())).filter(n => n > 0),
  }));
}
