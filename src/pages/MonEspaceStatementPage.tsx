import { useRef, useMemo, useState, useEffect } from 'react';
import { useParams, useNavigate, Navigate } from 'react-router-dom';
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import { commercialApi, type EnrichedItem, type EstimateLineItem, type OcrResult, InvoiceValidationError } from '../api/commercial';
import type { Statement, StatementStatus } from '../api/statements';


const STATUS_LABELS: Record<StatementStatus, string> = {
  draft:     'Brouillon',
  submitted: 'Soumis',
  validated: 'Validé',
  paid:      'Payé',
};

const STATUS_COLORS: Record<StatementStatus, string> = {
  draft:     'bg-gray-100 text-gray-600',
  submitted: 'bg-blue-50 text-blue-600',
  validated: 'bg-amber-50 text-amber-700',
  paid:      'bg-green-50 text-green-700',
};

function fmt(n: number) {
  return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(n);
}

function fmtDate(s: string) {
  return new Date(s).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function MonEspaceStatementPage({ token }: { token: string }) {
  const { id }      = useParams<{ id: string }>();
  const navigate    = useNavigate();
  const queryClient = useQueryClient();
  const fileRef     = useRef<HTMLInputElement>(null);

  const isCurrent   = id === 'current' || isNaN(Number(id));
  const statementId = isCurrent ? 0 : Number(id);

  const { data: statement, isLoading } = useQuery<Statement>({
    queryKey:  isCurrent ? ['commercial-current', token] : ['commercial-statement', statementId],
    queryFn:   isCurrent ? () => commercialApi.current(token) : () => commercialApi.statement(token, statementId),
    enabled:   isCurrent || !isNaN(statementId),
    retry:     false,
    staleTime: isCurrent ? 0 : Infinity,
  });

  const { data: enriched = [], isLoading: enrichLoading } = useQuery<EnrichedItem[]>({
    queryKey:  isCurrent ? ['commercial-current-enrich', token] : ['commercial-statement-enrich', statementId],
    queryFn:   isCurrent ? () => commercialApi.enrichCurrent(token) : () => commercialApi.enrichStatement(token, statementId),
    enabled:   !!statement && statement.items.length > 0,
    retry:     false,
    staleTime: isCurrent ? 0 : Infinity,
  });

  // estimate line items — single batch request
  const { data: estimateItemsMap = new Map<number, EstimateLineItem[]>() } = useQuery({
    queryKey:  isCurrent ? ['commercial-current-estimate-items', token] : ['commercial-statement-estimate-items', statementId, token],
    queryFn:   async () => {
      const raw = isCurrent
        ? await commercialApi.estimateItemsBatch(token)
        : await commercialApi.estimateItemsBatchById(token, statementId);
      return new Map(Object.entries(raw).map(([k, v]) => [Number(k), v as EstimateLineItem[]]));
    },
    enabled:   !!statement && statement.items.length > 0,
    staleTime: Infinity,
  });

  // rows = merge statement items + enriched data (by index)
  const rows = useMemo(() => {
    if (!statement) return [];
    return statement.items.map((item, i) => ({
      item,
      enriched:      enriched[i] ?? null,
      estimateItems: item.dealProjectId ? (estimateItemsMap.get(item.dealProjectId) ?? null) : null,
    }));
  }, [statement, enriched, estimateItemsMap]);

  const [ocrResult, setOcrResult] = useState<OcrResult | null>(null);

  // selection: Set of item.id (negative for live draft items, real for stored snapshots)
  const [selected, setSelected] = useState<Set<number>>(new Set());

  // init selection when rows load
  useEffect(() => {
    if (rows.length > 0) setSelected(new Set(rows.map(r => r.item.id)));
  }, [rows.length]);

  const allSelected    = rows.length > 0 && rows.every(r => selected.has(r.item.id));
  const someSelected   = rows.some(r => selected.has(r.item.id));

  function toggleAll() {
    if (allSelected) setSelected(new Set());
    else setSelected(new Set(rows.map(r => r.item.id)));
  }

  function toggleItem(itemId: number) {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(itemId)) next.delete(itemId);
      else next.add(itemId);
      return next;
    });
  }

  const selectedTotal = rows
    .filter(r => selected.has(r.item.id))
    .reduce((s, r) => s + r.item.amount, 0);

  const invoiceMutation = useMutation({
    mutationFn: (file: File) => commercialApi.uploadInvoice(token, statement!.id, file),
    onSuccess: (data) => {
      setOcrResult(data.ocr);
      queryClient.invalidateQueries({ queryKey: isCurrent ? ['commercial-current', token] : ['commercial-statement', statementId] });
    },
    onError: (err) => {
      if (err instanceof InvoiceValidationError) setOcrResult(err.ocr);
    },
  });

  const validateMutation = useMutation({
    mutationFn: () => commercialApi.submit(token, statement!.id),
    onSuccess:  () => {
      queryClient.invalidateQueries({ queryKey: ['commercial-current', token] });
      navigate('/statements', { replace: true });
    },
  });

  const isDraft     = statement?.status === 'draft';
  const isValidated = statement?.status === 'validated';

  if (!token) return <Navigate to="/statements" replace />;

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white border-b border-gray-200 px-6 py-4 flex items-center gap-3">
        <button onClick={() => navigate('/statements')} className="text-sm text-gray-400 hover:text-gray-600 transition-colors">
          ←
        </button>
        <span className="text-sm font-bold text-gray-800">Mon espace</span>
      </header>

      <div className="max-w-6xl mx-auto p-8">
        {isLoading && (
          <div className="bg-white rounded-2xl border border-gray-100 p-16 text-center text-gray-300 text-sm">
            Calcul en cours…
          </div>
        )}

        {!isLoading && !statement && (
          <div className="bg-white rounded-2xl border border-gray-100 p-16 text-center text-gray-400 text-sm">
            Statement introuvable.
          </div>
        )}

        {!isLoading && statement && (
          <div className="space-y-6">

            {/* Header */}
            <div className="flex items-start justify-between">
              <div>
                <h1 className="text-2xl font-bold text-gray-900">Statement</h1>
                <p className="text-sm text-gray-400 mt-0.5">Créé le {fmtDate(statement.createdAt)}</p>
              </div>
              <div className="flex items-center gap-3">
                <span className={`text-sm font-medium px-3 py-1 rounded-full ${STATUS_COLORS[statement.status]}`}>
                  {STATUS_LABELS[statement.status]}
                </span>
              </div>
            </div>

            {isDraft && (
              <div className="bg-blue-50 border border-blue-100 rounded-xl px-4 py-3 text-sm text-blue-700">
                Ce statement est calculé en temps réel. Validez-le pour figer les montants.
              </div>
            )}

            {/* Stats */}
            <div className="grid grid-cols-2 gap-4">
              <div className="bg-white rounded-xl ring-1 ring-gray-100 p-5">
                <p className="text-xs font-medium text-gray-400 uppercase tracking-wide mb-1">Lignes sélectionnées</p>
                <p className="text-3xl font-bold text-gray-900">{selected.size} / {rows.length}</p>
              </div>
              <div className="bg-white rounded-xl ring-1 ring-blue-100 p-5">
                <p className="text-xs font-medium text-blue-400 uppercase tracking-wide mb-1">Total sélection HT</p>
                <p className="text-3xl font-bold text-blue-600">{fmt(selectedTotal)}</p>
              </div>
            </div>

            {/* Table */}
            <div className="bg-white rounded-2xl shadow-sm ring-1 ring-gray-100 overflow-hidden">
              {statement.items.length === 0 ? (
                <div className="px-5 py-10 text-center text-gray-400 text-sm">Aucune commission calculée.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm border-collapse">
                    <thead>
                      <tr className="bg-[#1a3050] text-white">
                        <th className="px-4 py-3 w-10">
                          <input
                            type="checkbox"
                            checked={allSelected}
                            ref={el => { if (el) el.indeterminate = !allSelected && someSelected; }}
                            onChange={toggleAll}
                            className="w-4 h-4 accent-blue-400 cursor-pointer"
                          />
                        </th>
                        <th className="px-3 py-3 text-left text-xs font-semibold w-10">N°</th>
                        <th className="px-3 py-3 text-left text-xs font-semibold w-24">ID client</th>
                        <th className="px-3 py-3 text-left text-xs font-semibold w-36">Nom client</th>
                        <th className="px-3 py-3 text-left text-xs font-semibold">Désignation</th>
                        <th className="px-3 py-3 text-left text-xs font-semibold w-56">Détail</th>
                        <th className="px-3 py-3 text-left text-xs font-semibold w-28">Réf. vente</th>
                        <th className="px-3 py-3 text-left text-xs font-semibold w-28">Date devis</th>
                        <th className="px-3 py-3 text-left text-xs font-semibold w-48">Règles</th>
                        <th className="px-3 py-3 text-right text-xs font-semibold w-32">Commission HT</th>
                        <th className="px-3 py-3 text-right text-xs font-semibold w-32">Commission TTC</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((row, i) => {
                        const { item, enriched: e } = row;
                        const isSelected = selected.has(item.id);
                        return (
                          <tr
                            key={item.id}
                            onClick={() => isDraft && toggleItem(item.id)}
                            className={`border-b border-gray-50 transition-colors ${
                              isDraft ? 'cursor-pointer' : 'cursor-default'
                            } ${isSelected ? 'bg-white hover:bg-gray-50' : 'bg-gray-50/60 opacity-50 hover:opacity-70'}`}
                          >
                            <td className="px-4 py-3.5 text-center" onClick={ev => ev.stopPropagation()}>
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => isDraft && toggleItem(item.id)}
                                disabled={!isDraft}
                                className="w-4 h-4 accent-blue-500 cursor-pointer disabled:cursor-default"
                              />
                            </td>
                            <td className="px-3 py-3.5 text-gray-400 tabular-nums">{i + 1}</td>
                            <td className="px-3 py-3.5">
                              {enrichLoading ? (
                                <span className="inline-block w-12 h-4 bg-gray-100 rounded animate-pulse" />
                              ) : e?.contactId ? (
                                <span className="inline-flex items-center px-2 py-0.5 rounded bg-blue-50 text-blue-700 text-xs font-bold tabular-nums">
                                  {String(e.contactId).padStart(5, '0')}
                                </span>
                              ) : '—'}
                            </td>
                            <td className="px-3 py-3.5 font-semibold text-gray-800">
                              {enrichLoading ? (
                                <span className="inline-block w-24 h-4 bg-gray-100 rounded animate-pulse" />
                              ) : (e?.contactName || '—')}
                            </td>
                            <td className="px-3 py-3.5 text-gray-600">{item.label}</td>
                            <td className="px-3 py-2">
                              {!row.estimateItems ? (
                                <div className="space-y-1">
                                  <span className="block w-32 h-3 bg-gray-100 rounded animate-pulse" />
                                  <span className="block w-24 h-3 bg-gray-100 rounded animate-pulse" />
                                </div>
                              ) : row.estimateItems.length === 0 ? '—' : (
                                <div className="space-y-0.5">
                                  {row.estimateItems.map(li => (
                                    <div key={li.id} className="flex items-baseline justify-between gap-2 text-xs">
                                      <span className="text-gray-500 truncate max-w-[160px]" title={li.material_name || li.operation_type_name}>
                                        {li.material_name || li.operation_type_name || '—'}
                                      </span>
                                      <span className="tabular-nums text-gray-400 shrink-0">{fmt(li.total_ht)}</span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-3.5 text-gray-500 font-mono text-xs">
                              {enrichLoading ? (
                                <span className="inline-block w-16 h-4 bg-gray-100 rounded animate-pulse" />
                              ) : (e?.quoteRef || '—')}
                            </td>
                            <td className="px-3 py-3.5 text-gray-500 text-xs tabular-nums">
                              {enrichLoading ? (
                                <span className="inline-block w-16 h-4 bg-gray-100 rounded animate-pulse" />
                              ) : e?.quoteDate ? fmtDate(e.quoteDate) : '—'}
                            </td>
                            <td className="px-3 py-2">
                              {item.rulesDetail && item.rulesDetail.length > 0 ? (
                                <div className="space-y-0.5">
                                  {item.rulesDetail.map(r => (
                                    <div key={r.ruleId} className="flex items-baseline justify-between gap-2 text-xs">
                                      <span className="text-gray-500 truncate max-w-[120px]" title={r.ruleName}>{r.ruleName}</span>
                                      <span className="tabular-nums text-gray-400 shrink-0">
                                        {r.op === 'multiply' ? (
                                          <>× {(r.value ?? 1).toLocaleString('fr-FR')} <span className="text-gray-300">({r.commission >= 0 ? '+' : ''}{fmt(r.commission)})</span></>
                                        ) : r.op === 'add' ? (
                                          `+ ${fmt(r.value ?? r.commission)}`
                                        ) : r.op === 'subtract' ? (
                                          `− ${fmt(r.value ?? Math.abs(r.commission))}`
                                        ) : (
                                          fmt(r.commission)
                                        )}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              ) : '—'}
                            </td>
                            <td className="px-3 py-3.5 text-right tabular-nums font-semibold text-gray-800">
                              {fmt(item.amount)}
                            </td>
                            <td className="px-3 py-3.5 text-right tabular-nums font-semibold text-gray-700">
                              {fmt(item.amount * 1.2)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr className="bg-gray-50 border-t border-gray-200">
                        <td colSpan={9} className="px-4 py-3.5 text-xs font-semibold text-gray-500 uppercase tracking-wide">
                          Total HT
                        </td>
                        <td className="px-3 py-3.5 text-right tabular-nums font-bold text-blue-600">{fmt(selectedTotal)}</td>
                        <td className="px-3 py-3.5 text-right tabular-nums font-bold text-gray-700">{fmt(selectedTotal * 1.2)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
            </div>

            {/* Invoice upload — available once admin has validated */}
            {isValidated && (
              <div className="bg-white rounded-2xl shadow-sm ring-1 ring-gray-100 p-5 space-y-4">
                <h2 className="text-sm font-semibold text-gray-700">Uploader votre facture</h2>

                {statement.invoicePath ? (
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-gray-600 font-medium">{statement.invoicePath.split('/').pop()}</span>
                    <button onClick={() => fileRef.current?.click()} className="text-xs text-blue-500 hover:text-blue-700 transition-colors">
                      Remplacer
                    </button>
                  </div>
                ) : (
                  <div
                    onClick={() => fileRef.current?.click()}
                    className="border-2 border-dashed border-gray-200 rounded-xl p-8 text-center cursor-pointer hover:border-blue-300 hover:bg-blue-50/30 transition-colors"
                  >
                    <p className="text-sm text-gray-400">
                      {invoiceMutation.isPending ? 'Analyse en cours…' : 'Cliquer pour uploader votre facture (PDF)'}
                    </p>
                    <p className="text-xs text-gray-300 mt-1">Le montant HT doit correspondre à {fmt(statement.total)}</p>
                  </div>
                )}

                <input
                  ref={fileRef}
                  type="file"
                  accept=".pdf,.PDF"
                  className="hidden"
                  onChange={e => { const f = e.target.files?.[0]; if (f) invoiceMutation.mutate(f); e.target.value = ''; }}
                />

                {invoiceMutation.isError && (
                  <p className="text-sm text-red-600">{(invoiceMutation.error as Error).message}</p>
                )}

                {ocrResult && (
                  <div className={`rounded-xl border p-4 ${ocrResult.match ? 'bg-green-50 border-green-200' : 'bg-red-50 border-red-200'}`}>
                    <div className="flex items-center gap-2 mb-2">
                      <span className={`text-lg ${ocrResult.match ? 'text-green-600' : 'text-red-500'}`}>
                        {ocrResult.match ? '✓' : '✗'}
                      </span>
                      <span className={`text-sm font-semibold ${ocrResult.match ? 'text-green-700' : 'text-red-700'}`}>
                        {ocrResult.match ? 'Facture conforme' : 'Écarts détectés'}
                      </span>
                    </div>
                    {!ocrResult.success && (
                      <p className="text-xs text-red-600">{ocrResult.discrepancies[0]}</p>
                    )}
                    {ocrResult.success && (
                      <div className="text-xs text-gray-600 space-y-0.5">
                        {ocrResult.invoiceTotals.totalHt !== null && (
                          <p>Total HT lu : <span className="font-medium tabular-nums">{fmt(ocrResult.invoiceTotals.totalHt)}</span></p>
                        )}
                        {ocrResult.invoiceTotals.totalTtc !== null && (
                          <p>Total TTC lu : <span className="font-medium tabular-nums">{fmt(ocrResult.invoiceTotals.totalTtc)}</span></p>
                        )}
                        {ocrResult.discrepancies.length > 0 && (
                          <ul className="mt-2 space-y-0.5 text-red-600">
                            {ocrResult.discrepancies.map((d, i) => <li key={i}>• {d}</li>)}
                          </ul>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Validate action */}
            {isDraft && (
              <div className="flex items-center justify-between">
                <div className="text-xs text-gray-400">
                  Une fois validé, les montants seront figés.
                </div>
                <button
                  onClick={() => validateMutation.mutate()}
                  disabled={validateMutation.isPending}
                  className="text-sm font-medium px-5 py-2.5 rounded-xl transition-colors disabled:opacity-40 bg-blue-600 hover:bg-blue-700 text-white"
                >
                  {validateMutation.isPending ? '…' : 'Valider mon statement'}
                </button>
              </div>
            )}

            {validateMutation.isError && (
              <div className="bg-red-50 rounded-xl border border-red-100 p-3 text-sm text-red-600">
                {(validateMutation.error as Error).message}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
