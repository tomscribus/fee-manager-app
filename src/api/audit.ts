import { apiFetch, authHeaders, API_ORIGIN } from './http';

export type AuditEntry = {
  id:         number;
  actorId:    number;
  actorName:  string;
  actorRole:  string;
  method:     string;
  path:       string;
  entityType: string | null;
  entityId:   number | null;
  status:     number;
  payload:    unknown;
  createdAt:  string;
};

export async function getAudit(): Promise<AuditEntry[]> {
  const res = await apiFetch(`${API_ORIGIN}/api/audit`, { headers: authHeaders() });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}
