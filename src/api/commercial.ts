import type { Statement } from './statements';

const BASE = '/api/commercial';

export type EnrichedItem = {
  index:       number;
  contactId:   number | null;
  contactName: string;
  label:       string;
  quoteRef:    string;
  amountHt:    number;
};

export type EstimateLineItem = {
  id:                   number;
  material_name:        string;
  operation_type_name:  string;
  operation_category:   string | null;
  total_ht:             number;
  total_ttc:            number;
  power_kwc:            number;
};

export type CommercialMe = {
  id:     number;
  name:   string;
  email?: string;
};

async function req<T>(path: string, token: string, method = 'GET', body?: BodyInit, contentType?: string): Promise<T> {
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
  if (contentType) headers['Content-Type'] = contentType;
  const res = await fetch(`${BASE}${path}`, { method, headers, body });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error((err as { error: string }).error ?? res.statusText);
  }
  return res.json();
}

export const commercialApi = {
  me:          (token: string): Promise<CommercialMe>    => req('/me', token),
  current:     (token: string): Promise<Statement>       => req('/current', token),
  enrichCurrent:    (token: string): Promise<EnrichedItem[]>            => req('/current/enrich', token),
  enrichStatement:  (token: string, id: number): Promise<EnrichedItem[]> => req(`/statements/${id}/enrich`, token),
  estimateItems:    (token: string, estimateId: number): Promise<EstimateLineItem[]> => req(`/estimates/${estimateId}/items`, token),
  statements:  (token: string): Promise<Statement[]>    => req('/statements', token),
  statement:   (token: string, id: number): Promise<Statement> => req(`/statements/${id}`, token),
  validate:    (token: string, id: number): Promise<Statement> => req(`/statements/${id}/validate`, token, 'PATCH'),
  uploadInvoice: (token: string, id: number, file: File): Promise<Statement> => {
    const form = new FormData();
    form.append('file', file);
    return req(`/statements/${id}/invoice`, token, 'POST', form);
  },
};
