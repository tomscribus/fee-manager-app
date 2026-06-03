const BASE = '/api/data-sources';

export type DataSourceProperty = {
  name:   string;
  label:  string;
  type:   'string' | 'number' | 'boolean';
  values?: string[];
};

export type DataSource = {
  id: number;
  name: string;
  url: string;
  method: 'GET' | 'POST';
  headers: Record<string, string>;
  properties: DataSourceProperty[];
  isRoot: boolean;
  isGlobal: boolean;
  parentDsId: number | null;
  createdAt: string;
  updatedAt: string;
};

export type CreateDataSourcePayload = {
  name: string;
  url: string;
  method: 'GET' | 'POST';
  headers: Record<string, string>;
  properties: DataSourceProperty[];
  isRoot?: boolean;
  isGlobal?: boolean;
  parentDsId?: number | null;
};

export async function getDataSources(): Promise<DataSource[]> {
  const res = await fetch(BASE);
  if (!res.ok) throw new Error('Failed to load data sources');
  return res.json();
}

export async function createDataSource(payload: CreateDataSourcePayload): Promise<DataSource> {
  const res = await fetch(BASE, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error('Failed to create data source');
  return res.json();
}

export async function updateDataSource(id: number, payload: Partial<CreateDataSourcePayload>): Promise<DataSource> {
  const res = await fetch(`${BASE}/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error('Failed to update data source');
  return res.json();
}

export async function deleteDataSource(id: number): Promise<void> {
  const res = await fetch(`${BASE}/${id}`, { method: 'DELETE' });
  if (!res.ok) throw new Error('Failed to delete data source');
}

export async function fetchFieldValues(dsId: number, fieldName: string): Promise<string[]> {
  const res = await fetch(`${BASE}/${dsId}/fields/${encodeURIComponent(fieldName)}/values`);
  const json = await res.json();
  if (!res.ok) throw new Error(json.error ?? 'Failed to fetch values');
  return json.values as string[];
}

export async function introspectDataSource(params: {
  url: string;
  method: 'GET' | 'POST';
  headers: Record<string, string>;
}): Promise<DataSourceProperty[]> {
  const res = await fetch(`${BASE}/introspect`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error ?? 'Introspection failed');
  return json.properties;
}
