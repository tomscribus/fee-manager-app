import type { Statement } from './statements';
import { apiFetch, API_ORIGIN } from './http';

export type RulesDetailEntry = { ruleId: number; ruleName: string; commission: number };

export type OcrResult = {
  success:        boolean;
  match:          boolean;
  invoiceTotals:  { totalHt: number | null; tva: number | null; totalTtc: number | null };
  statementTotal: number;
  discrepancies:  string[];
};

export type InvoiceUploadResponse = Statement & { ocr: OcrResult };

const BASE = `${API_ORIGIN}/api/statements`;

export type EnrichedItem = {
  index:       number;
  contactId:   number | null;
  contactName: string;
  label:       string;
  quoteRef:    string;
  quoteDate:   string | null;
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
  role:   string;
  email?: string;
};

export class InvoiceValidationError extends Error {
  constructor(public readonly ocr: OcrResult) {
    super('Facture non conforme');
  }
}

async function req<T>(path: string, token: string, method = 'GET', body?: BodyInit): Promise<T> {
  // Propager l'impersonation : quand un admin incarne un commercial, ses appels doivent
  // porter X-Impersonate (sinon le backend voit l'admin, pas le commercial).
  const impersonate = localStorage.getItem('impersonate_token');
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    ...(impersonate ? { 'X-Impersonate': impersonate } : {}),
  };
  // A string body is JSON (FormData sets its own multipart Content-Type).
  if (typeof body === 'string') headers['Content-Type'] = 'application/json';
  const res = await apiFetch(`${BASE}${path}`, { method, headers, body });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    if (res.status === 422 && (err as { ocr?: OcrResult }).ocr) {
      throw new InvoiceValidationError((err as { ocr: OcrResult }).ocr);
    }
    throw new Error((err as { error: string }).error ?? res.statusText);
  }
  return res.json();
}

// Prévisionnel (lecture seule) : commissions qui deviendraient éligibles d'ici la fin du mois
// courant, hors déjà validé/payé. Montants NON validés → estimation sous réserve.
export type PreviewItem = {
  label: string;
  amount: number;
  dealProjectId?: number | null;
  crmProjectId?: number | null;
  dealName?: string | null;
  quoteRef?: string | null;
  installDate?: string | null;
  installDateKind?: 'pose' | 'mairie' | 'acompte' | null;
  categories?: string[] | null;
};
// Cumulatif « à ce jour » : le front groupe items par mois de commissionnement (installDate).
export type PreviewResponse = { total: number; items: PreviewItem[] };

export const commercialApi = {
  me:               (token: string): Promise<CommercialMe>         => req('/me', token),
  current:          (token: string): Promise<Statement | null>     => req('/current', token),
  preview:          (token: string): Promise<PreviewResponse>      => req('/preview', token),
  enrichCurrent:    (token: string): Promise<EnrichedItem[]>       => req('/current/enrich', token),
  enrichStatement:  (token: string, id: number): Promise<EnrichedItem[]> => req(`/${id}/enrich`, token),
  estimateItemsBatch:   (token: string): Promise<Record<string, EstimateLineItem[]>> => req('/current/estimate-items', token),
  estimateItemsBatchById: (token: string, id: number): Promise<Record<string, EstimateLineItem[]>> => req(`/${id}/estimate-items`, token),
  statements:       (token: string): Promise<Statement[]>          => req('', token),
  statement:        (token: string, id: number): Promise<Statement> => req(`/${id}`, token),
  accept:           (token: string, id: number): Promise<Statement> => req(`/${id}/accept`, token, 'PATCH'),
  refuse:           (token: string, id: number, payload: { comment?: string; lines?: { itemId: number; amount: number; comment: string }[] }): Promise<Statement> => req(`/${id}/refuse`, token, 'PATCH', JSON.stringify(payload)),
  uploadInvoice:    (token: string, id: number, file: File): Promise<InvoiceUploadResponse> => {
    const form = new FormData();
    form.append('file', file);
    return req(`/${id}/invoice`, token, 'POST', form);
  },
};
