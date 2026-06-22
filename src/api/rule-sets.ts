import type { RuleSet, CreateRuleSetPayload } from './types';
import { apiFetch, authHeaders, API_ORIGIN } from './http';

export async function getRuleSets(): Promise<RuleSet[]> {
  const res = await apiFetch(`${API_ORIGIN}/api/rule-sets`, { headers: authHeaders() });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

export async function createRuleSet(payload: CreateRuleSetPayload): Promise<RuleSet> {
  const res = await apiFetch(`${API_ORIGIN}/api/rule-sets`, {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

export async function updateRuleSet(id: number, payload: Partial<CreateRuleSetPayload>): Promise<RuleSet> {
  const res = await apiFetch(`${API_ORIGIN}/api/rule-sets/${id}`, {
    method: 'PUT',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

export async function deleteRuleSet(id: number): Promise<void> {
  const res = await apiFetch(`${API_ORIGIN}/api/rule-sets/${id}`, { method: 'DELETE', headers: authHeaders() });
  if (!res.ok) throw new Error(await res.text());
}
