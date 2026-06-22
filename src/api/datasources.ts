import { apiFetch, authHeaders, API_ORIGIN } from './http';

const BASE = `${API_ORIGIN}/api/data-sources`;

export type DataSourceProperty = {
  name:   string;
  label:  string;
  type:   'string' | 'number' | 'boolean';
  values?: string[];
};

export type RoleFilter = {
  role:     string;
  urlParam: string;
  jwtClaim: string;
};

export type DataSource = {
  id:          number;
  name:        string;
  url:         string;
  method:      'GET' | 'POST';
  headers:     Record<string, string>;
  properties:  DataSourceProperty[];
  roleFilters: RoleFilter[];
  createdAt:   string;
  updatedAt:   string;
};

export type CreateDataSourcePayload = {
  name:        string;
  url:         string;
  method:      'GET' | 'POST';
  headers:     Record<string, string>;
  properties:  DataSourceProperty[];
  roleFilters: RoleFilter[];
};

export async function getDataSources(): Promise<DataSource[]> {
  const res = await apiFetch(BASE, { headers: authHeaders() });
  if (!res.ok) throw new Error('Failed to load data sources');
  return res.json();
}

export async function createDataSource(payload: CreateDataSourcePayload): Promise<DataSource> {
  const res = await apiFetch(BASE, {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error('Failed to create data source');
  return res.json();
}

export async function updateDataSource(id: number, payload: Partial<CreateDataSourcePayload>): Promise<DataSource> {
  const res = await apiFetch(`${BASE}/${id}`, {
    method: 'PUT',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error('Failed to update data source');
  return res.json();
}

export async function deleteDataSource(id: number): Promise<void> {
  const res = await apiFetch(`${BASE}/${id}`, { method: 'DELETE', headers: authHeaders() });
  if (!res.ok) throw new Error('Failed to delete data source');
}

export async function fetchFieldValues(dsId: number, fieldName: string): Promise<string[]> {
  const res = await apiFetch(`${BASE}/${dsId}/fields/${encodeURIComponent(fieldName)}/values`, { headers: authHeaders() });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error ?? 'Failed to fetch values');
  return json.values as string[];
}

export async function introspectDataSource(params: {
  url: string;
  method: 'GET' | 'POST';
  headers: Record<string, string>;
  datasourceId?: number;
}): Promise<DataSourceProperty[]> {
  const res = await apiFetch(`${BASE}/introspect`, {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(params),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error ?? 'Introspection failed');
  return json.properties;
}
