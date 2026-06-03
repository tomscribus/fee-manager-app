import type { CreateRulePayload } from './types';
import { authHeaders, API_ORIGIN } from './http';

export async function getRules() {
  const res = await fetch(`${API_ORIGIN}/api/rules`, { headers: authHeaders() });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

export async function createRule(payload: CreateRulePayload) {
  const res = await fetch(`${API_ORIGIN}/api/rules`, {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

export async function updateRule(id: number, payload: Partial<CreateRulePayload>) {
  const res = await fetch(`${API_ORIGIN}/api/rules/${id}`, {
    method: 'PUT',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

export async function deleteRule(id: number): Promise<void> {
  const res = await fetch(`${API_ORIGIN}/api/rules/${id}`, { method: 'DELETE', headers: authHeaders() });
  if (!res.ok) throw new Error(await res.text());
}
