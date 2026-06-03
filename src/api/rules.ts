import type { CreateRulePayload } from './types';

export async function getRules() {
  const res = await fetch('/api/rules');
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

export async function createRule(payload: CreateRulePayload) {
  const res = await fetch('/api/rules', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

export async function updateRule(id: number, payload: Partial<CreateRulePayload>) {
  const res = await fetch(`/api/rules/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

export async function deleteRule(id: number): Promise<void> {
  const res = await fetch(`/api/rules/${id}`, { method: 'DELETE' });
  if (!res.ok) throw new Error(await res.text());
}
