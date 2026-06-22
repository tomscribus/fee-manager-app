import type { CreateRulePayload } from './types';
import { apiFetch, authHeaders, API_ORIGIN } from './http';

export async function getRules() {
  const res = await apiFetch(`${API_ORIGIN}/api/rules`, { headers: authHeaders() });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

export async function createRule(payload: CreateRulePayload) {
  const res = await apiFetch(`${API_ORIGIN}/api/rules`, {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

export async function updateRule(id: number, payload: Partial<CreateRulePayload>) {
  const res = await apiFetch(`${API_ORIGIN}/api/rules/${id}`, {
    method: 'PUT',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

export async function deleteRule(id: number): Promise<void> {
  const res = await apiFetch(`${API_ORIGIN}/api/rules/${id}`, { method: 'DELETE', headers: authHeaders() });
  if (!res.ok) throw new Error(await res.text());
}

export async function getArchivedRules() {
  const res = await apiFetch(`${API_ORIGIN}/api/rules/archived`, { headers: authHeaders() });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

export async function archiveRule(id: number): Promise<void> {
  const res = await apiFetch(`${API_ORIGIN}/api/rules/${id}/archive`, { method: 'PATCH', headers: authHeaders() });
  if (!res.ok) throw new Error(await res.text());
}

export async function restoreRule(id: number): Promise<void> {
  const res = await apiFetch(`${API_ORIGIN}/api/rules/${id}/restore`, { method: 'PATCH', headers: authHeaders() });
  if (!res.ok) throw new Error(await res.text());
}

// Snapshot immuable d'une version de règle (audit : « règle exacte appliquée »).
export type RuleVersion = { id: number; ruleId: number; version: number; snapshot: unknown; createdAt: string };
export async function getRuleVersion(versionId: number): Promise<RuleVersion> {
  const res = await apiFetch(`${API_ORIGIN}/api/rules/versions/${versionId}`, { headers: authHeaders() });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

// Analyse statique des règles (chevauchements). Voir backend src/domain/rule-lint.ts.
export type LintWarning = {
  ruleSetId: number;
  kind: 'modifier_overlap' | 'producing_ambiguous';
  ruleA: { id: number; name: string };
  ruleB: { id: number; name: string };
  fields: string[];
  detail: string;
};

export async function lintRules(): Promise<LintWarning[]> {
  const res = await apiFetch(`${API_ORIGIN}/api/rules/lint`, { headers: authHeaders() });
  if (!res.ok) throw new Error(await res.text());
  return (await res.json() as { warnings: LintWarning[] }).warnings;
}

// Lint d'un état HYPOTHÉTIQUE de règles (pour avertir avant d'appliquer une modif).
export async function lintRulesWhatIf(rules: unknown[]): Promise<LintWarning[]> {
  const res = await apiFetch(`${API_ORIGIN}/api/rules/lint`, {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ rules }),
  });
  if (!res.ok) throw new Error(await res.text());
  return (await res.json() as { warnings: LintWarning[] }).warnings;
}
