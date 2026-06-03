import { useRef, useMemo, useState, useEffect } from 'react';
import { useParams, useNavigate, Navigate } from 'react-router-dom';
import { useQuery, useQueries, useQueryClient, useMutation } from '@tanstack/react-query';
import { commercialApi, type EnrichedItem, type EstimateLineItem } from '../api/commercial';
import type { Statement, StatementStatus } from '../api/statements';

const TOKEN_KEY = 'commercial_token';
const DEV_MODE  = import.meta.env.VITE_DEV_COMMERCIAL === 'true';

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

export function MonEspaceStatementPage() {
  const { id }      = useParams<{ id: string }>();
  const navigate    = useNavigate();
  const queryClient = useQueryClient();
  const fileRef     = useRef<HTMLInputElement>(null);
  const token = DEV_MODE ? 'dev' : (localStorage.getItem(TOKEN_KEY) ?? '');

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

  // estimate line items — one query per row, in parallel
  const estimateIds = statement?.items.map(i => i.dealProjectId).filter((id): id is number => id != null) ?? [];
  const itemQueries = useQueries({
    queries: estimateIds.map(eid => ({
      queryKey:  ['commercial-estimate-items', eid, token],
      queryFn:   () => commercialApi.estimateItems(token, eid),
      enabled:   !!statement,
      staleTime: Infinity,
    })),
  });
  const estimateItemsMap = useMemo(() => {
    const map = new Map<number, EstimateLineItem[]>();
    estimateIds.forEach((eid, i) => {
      const data = itemQueries[i]?.data;
      if (data) map.set(eid, data);
    });
    return map;
  }, [estimateIds.join(','), itemQueries.map(q => q.data).join(',')]);

  // rows = merge statement items + enriched data (by index)
  const rows = useMemo(() => {
    if (!statement) return [];
    return statement.items.map((item, i) => ({
      item,
      enriched:      enriched[i] ?? null,
      estimateItems: item.dealProjectId ? (estimateItemsMap.get(item.dealProjectId) ?? null) : null,
    }));
  }, [statement, enriched, estimateItemsMap]);

  // selection: Set of item.id (negative for draft, real for validated)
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
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: isCurrent ? ['commercial-current', token] : ['commercial-statement', statementId] });
    },
  });

  const validateMutation = useMutation({
    mutationFn: () => commercialApi.validate(token, statement!.id),
    onSuccess:  () => {
      queryClient.invalidateQueries({ queryKey: ['commercial-current', token] });
      navigate('/mon-espace', { replace: true });
    },
  });

  const isDraft = statement?.status === 'draft';

  if (!token) return <Navigate to="/mon-espace" replace />;

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white border-b border-gray-200 px-6 py-4 flex items-center gap-3">
        <button onClick={() => navigate('/mon-espace')} className="text-sm text-gray-400 hover:text-gray-600 transition-colors">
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
                {!isCurrent && (
                  <a
                    href={`/api/commercial/statements/${statement.id}/pdf`}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-1.5 text-sm font-medium px-3 py-1.5 rounded-lg border border-gray-200 text-gray-600 hover:border-blue-300 hover:text-blue-600 transition-colors"
                  >
                    <svg className="w-4 h-4" viewBox="0 0 20 20" fill="currentColor">
                      <path fillRule="evenodd" d="M3 17a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zm3.293-7.707a1 1 0 011.414 0L9 10.586V3a1 1 0 112 0v7.586l1.293-1.293a1 1 0 111.414 1.414l-3 3a1 1 0 01-1.414 0l-3-3a1 1 0 010-1.414z" clipRule="evenodd" />
                    </svg>
                    Note de commission
                  </a>
                )}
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
                            onClick={() => toggleItem(item.id)}
                            className={`border-b border-gray-50 cursor-pointer transition-colors ${
                              isSelected ? 'bg-white hover:bg-gray-50' : 'bg-gray-50/60 opacity-50 hover:opacity-70'
                            }`}
                          >
                            <td className="px-4 py-3.5 text-center" onClick={ev => ev.stopPropagation()}>
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => toggleItem(item.id)}
                                className="w-4 h-4 accent-blue-500 cursor-pointer"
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
                        <td colSpan={7} className="px-4 py-3.5 text-xs font-semibold text-gray-500 uppercase tracking-wide">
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

            {/* Invoice */}
            {isDraft && (
              <div className="bg-white rounded-2xl shadow-sm ring-1 ring-gray-100 p-5">
                <h2 className="text-sm font-semibold text-gray-700 mb-3">Facture</h2>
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
                      {invoiceMutation.isPending ? 'Upload en cours…' : 'Cliquer pour uploader votre facture (PDF)'}
                    </p>
                    <p className="text-xs text-gray-300 mt-1">Le montant doit correspondre au total : {fmt(selectedTotal)}</p>
                  </div>
                )}
                <input
                  ref={fileRef}
                  type="file"
                  accept=".pdf,.PDF"
                  className="hidden"
                  onChange={e => { const f = e.target.files?.[0]; if (f) invoiceMutation.mutate(f); e.target.value = ''; }}
                />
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
