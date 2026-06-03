import { useState, useRef, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import { statementsApi, type Statement, type StatementStatus, type FeeItem } from '../api/statements';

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

const NEXT_STATUS: Partial<Record<StatementStatus, { status: StatementStatus; label: string; color: string }>> = {
  draft:     { status: 'submitted',  label: 'Soumettre',            color: 'bg-blue-600 hover:bg-blue-700 text-white' },
  submitted: { status: 'validated',  label: 'Valider',              color: 'bg-amber-500 hover:bg-amber-600 text-white' },
  validated: { status: 'paid',       label: 'Marquer comme payé',   color: 'bg-green-600 hover:bg-green-700 text-white' },
};

function fmt(n: number) {
  return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(n);
}

function fmtDate(s: string) {
  return new Date(s).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
}


function AddFeeItemForm({ statementId, onDone }: { statementId: number; onDone: () => void }) {
  const queryClient = useQueryClient();
  const [label, setLabel]   = useState('');
  const [amount, setAmount] = useState('');

  const mutation = useMutation({
    mutationFn: () => statementsApi.addFeeItem(statementId, label, Number(amount)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['statement', statementId] });
      setLabel(''); setAmount(''); onDone();
    },
  });

  const valid = label.trim().length > 0 && Number(amount) !== 0;

  return (
    <div className="flex items-center gap-2 bg-gray-50 rounded-xl px-4 py-3">
      <input
        placeholder="Libellé (ex: Bonus Q1)"
        value={label}
        onChange={e => setLabel(e.target.value)}
        className="flex-1 border border-gray-200 rounded-lg px-3 py-1.5 text-sm bg-white focus:outline-none focus:border-blue-400 transition-colors"
      />
      <input
        type="number"
        placeholder="Montant €"
        value={amount}
        onChange={e => setAmount(e.target.value)}
        className="w-32 border border-gray-200 rounded-lg px-3 py-1.5 text-sm bg-white focus:outline-none focus:border-blue-400 transition-colors"
      />
      <button
        onClick={() => mutation.mutate()}
        disabled={!valid || mutation.isPending}
        className="bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-sm font-medium px-3 py-1.5 rounded-lg transition-colors"
      >
        Ajouter
      </button>
      <button onClick={onDone} className="text-sm text-gray-400 hover:text-gray-600 px-1 transition-colors">
        Annuler
      </button>
    </div>
  );
}

export function StatementDetailPage() {
  const { id }      = useParams<{ id: string }>();
  const navigate    = useNavigate();
  const queryClient = useQueryClient();
  const statementId = Number(id);
  const fileRef     = useRef<HTMLInputElement>(null);

  const [showAddItem,  setShowAddItem]  = useState(false);
  const [deleteItemId, setDeleteItemId] = useState<number | null>(null);

  const { data: statement, isLoading } = useQuery<Statement>({
    queryKey: ['statement', statementId],
    queryFn:  () => statementsApi.get(statementId),
    enabled:  !isNaN(statementId),
  });

  const { dealGroups, globalFeeItems, manualFeeItems } = useMemo(() => {
    if (!statement) return { dealGroups: [], globalFeeItems: [] as FeeItem[], manualFeeItems: [] as FeeItem[] };
    const dealMap = new Map<number, { dealName: string; items: FeeItem[] }>();
    const globalFeeItems: FeeItem[] = [];
    const manualFeeItems: FeeItem[] = [];
    for (const item of statement.items) {
      if (item.type === 'manual') {
        manualFeeItems.push(item);
      } else if (item.dealProjectId !== null) {
        if (!dealMap.has(item.dealProjectId)) {
          dealMap.set(item.dealProjectId, { dealName: item.dealName ?? `Deal #${item.dealProjectId}`, items: [] });
        }
        dealMap.get(item.dealProjectId)!.items.push(item);
      } else {
        globalFeeItems.push(item);
      }
    }
    return { dealGroups: Array.from(dealMap.entries()).map(([id, v]) => ({ dealProjectId: id, ...v })), globalFeeItems, manualFeeItems };
  }, [statement]);

  const statusMutation = useMutation({
    mutationFn: (status: StatementStatus) => statementsApi.updateStatus(statementId, status),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['statement', statementId] }),
  });

  const deleteItemMutation = useMutation({
    mutationFn: (itemId: number) => statementsApi.deleteFeeItem(statementId, itemId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['statement', statementId] });
      setDeleteItemId(null);
    },
  });

  const invoiceMutation = useMutation({
    mutationFn: (file: File) => statementsApi.uploadInvoice(statementId, file),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['statement', statementId] }),
  });

  const canEdit = statement?.status === 'draft';
  const nextStep = statement ? NEXT_STATUS[statement.status] : undefined;

  return (
    <div className="p-8">
      <div className="max-w-4xl mx-auto">

        <button
          onClick={() => navigate('/statements')}
          className="flex items-center gap-1.5 text-sm text-gray-400 hover:text-gray-600 transition-colors mb-6"
        >
          ← Statements
        </button>

        {isLoading && (
          <div className="bg-white rounded-2xl border border-gray-100 p-16 text-center text-gray-300 text-sm">
            Chargement…
          </div>
        )}

        {!isLoading && statement && (
          <>
            {/* Header */}
            <div className="flex items-start justify-between mb-6">
              <div>
                <h1 className="text-2xl font-bold text-gray-900">{statement.commercialName}</h1>
                <p className="text-sm text-gray-400 mt-0.5">Créé le {fmtDate(statement.createdAt)}</p>
              </div>
              <div className="flex items-center gap-3">
                <a
                  href={`/api/statements/${statementId}/pdf`}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-1.5 text-sm font-medium px-3 py-1.5 rounded-lg border border-gray-200 text-gray-600 hover:border-blue-300 hover:text-blue-600 transition-colors"
                >
                  <svg className="w-4 h-4" viewBox="0 0 20 20" fill="currentColor">
                    <path fillRule="evenodd" d="M3 17a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zm3.293-7.707a1 1 0 011.414 0L9 10.586V3a1 1 0 112 0v7.586l1.293-1.293a1 1 0 111.414 1.414l-3 3a1 1 0 01-1.414 0l-3-3a1 1 0 010-1.414z" clipRule="evenodd" />
                  </svg>
                  Note de commission
                </a>
                <span className={`text-sm font-medium px-3 py-1 rounded-full ${STATUS_COLORS[statement.status]}`}>
                  {STATUS_LABELS[statement.status]}
                </span>
              </div>
            </div>

            {/* Stats */}
            <div className="grid grid-cols-3 gap-4 mb-8">
              <div className="bg-white rounded-xl ring-1 ring-gray-100 p-5">
                <p className="text-xs font-medium text-gray-400 uppercase tracking-wide mb-1">Items</p>
                <p className="text-3xl font-bold text-gray-900">{dealGroups.length + globalFeeItems.length}</p>
              </div>
              <div className="bg-white rounded-xl ring-1 ring-gray-100 p-5">
                <p className="text-xs font-medium text-gray-400 uppercase tracking-wide mb-1">Manuels</p>
                <p className="text-3xl font-bold text-gray-900">{manualFeeItems.length}</p>
              </div>
              <div className="bg-white rounded-xl ring-1 ring-blue-100 p-5">
                <p className="text-xs font-medium text-blue-400 uppercase tracking-wide mb-1">Total statement</p>
                <p className="text-3xl font-bold text-blue-600">{fmt(statement.total)}</p>
              </div>
            </div>

            {/* Fee items — organised by section */}
            <div className="bg-white rounded-2xl shadow-sm ring-1 ring-gray-100 overflow-hidden mb-4">
              <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
                {canEdit && !showAddItem && (
                  <button
                    onClick={() => setShowAddItem(true)}
                    className="text-xs text-blue-500 hover:text-blue-700 font-medium transition-colors"
                  >
                    + Ajouter manuellement
                  </button>
                )}
              </div>

              {showAddItem && (
                <div className="px-4 py-3 border-b border-gray-100">
                  <AddFeeItemForm statementId={statementId} onDone={() => setShowAddItem(false)} />
                </div>
              )}

              {statement.items.length === 0 && !showAddItem ? (
                <div className="px-5 py-10 text-center text-gray-400 text-sm">Aucun fee item.</div>
              ) : (
                <>
                  {/* — Commissions par devis — */}
                  {dealGroups.length > 0 && (
                    <>
                      <div className="px-5 py-2.5 bg-gray-50 border-b border-gray-100">
                        <span className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Commissions par devis</span>
                      </div>
                      <table className="w-full text-sm border-collapse">
                        <tbody>
                          {dealGroups.flatMap(group =>
                            group.items.map(item => (
                              <tr key={item.id} className="border-b border-gray-50 last:border-0 hover:bg-gray-50/60 transition-colors">
                                <td className="px-5 py-3.5 text-gray-700">{item.label}</td>
                                <td className="px-5 py-3.5 text-right tabular-nums font-semibold text-green-700">{fmt(item.amount)}</td>
                                {canEdit && (
                                  <td className="px-4 py-3.5 text-right w-12">
                                    {deleteItemId === item.id ? (
                                      <span className="flex items-center justify-end gap-2 text-xs">
                                        <button onClick={() => deleteItemMutation.mutate(item.id)} className="text-red-500 hover:text-red-700 font-medium transition-colors">Confirmer</button>
                                        <button onClick={() => setDeleteItemId(null)} className="text-gray-400 hover:text-gray-600 transition-colors">Annuler</button>
                                      </span>
                                    ) : (
                                      <button onClick={() => setDeleteItemId(item.id)} className="text-gray-200 hover:text-red-400 transition-colors">✕</button>
                                    )}
                                  </td>
                                )}
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </>
                  )}

                  {/* — Commissions globales — */}
                  {globalFeeItems.length > 0 && (
                    <>
                      <div className="px-5 py-2.5 bg-gray-50 border-b border-gray-100 border-t border-gray-100">
                        <span className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Commissions globales</span>
                      </div>
                      <table className="w-full text-sm border-collapse">
                        <tbody>
                          {globalFeeItems.map(item => (
                            <tr key={item.id} className="border-b border-gray-50 last:border-0 hover:bg-gray-50/60 transition-colors">
                              <td className="px-5 py-3.5 text-gray-700">{item.label}</td>
                              <td className="px-5 py-3.5 text-right tabular-nums font-semibold text-green-700">{fmt(item.amount)}</td>
                              {canEdit && (
                                <td className="px-4 py-3.5 text-right w-12">
                                  {deleteItemId === item.id ? (
                                    <span className="flex items-center justify-end gap-2 text-xs">
                                      <button onClick={() => deleteItemMutation.mutate(item.id)} className="text-red-500 hover:text-red-700 font-medium transition-colors">Confirmer</button>
                                      <button onClick={() => setDeleteItemId(null)} className="text-gray-400 hover:text-gray-600 transition-colors">Annuler</button>
                                    </span>
                                  ) : (
                                    <button onClick={() => setDeleteItemId(item.id)} className="text-gray-200 hover:text-red-400 transition-colors">✕</button>
                                  )}
                                </td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </>
                  )}

                  {/* — Items manuels — */}
                  {manualFeeItems.length > 0 && (
                    <>
                      <div className="px-5 py-2.5 bg-gray-50 border-b border-gray-100 border-t border-gray-100">
                        <span className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Items manuels</span>
                      </div>
                      <table className="w-full text-sm border-collapse">
                        <tbody>
                          {manualFeeItems.map(item => (
                            <tr key={item.id} className="border-b border-gray-50 last:border-0 hover:bg-gray-50/60 transition-colors">
                              <td className="px-5 py-3.5 text-gray-700">{item.label}</td>
                              <td className={`px-5 py-3.5 text-right tabular-nums font-semibold ${item.amount < 0 ? 'text-red-600' : 'text-gray-700'}`}>
                                {fmt(item.amount)}
                              </td>
                              {canEdit && (
                                <td className="px-4 py-3.5 text-right w-12">
                                  {deleteItemId === item.id ? (
                                    <span className="flex items-center justify-end gap-2 text-xs">
                                      <button onClick={() => deleteItemMutation.mutate(item.id)} className="text-red-500 hover:text-red-700 font-medium transition-colors">Confirmer</button>
                                      <button onClick={() => setDeleteItemId(null)} className="text-gray-400 hover:text-gray-600 transition-colors">Annuler</button>
                                    </span>
                                  ) : (
                                    <button onClick={() => setDeleteItemId(item.id)} className="text-gray-200 hover:text-red-400 transition-colors">✕</button>
                                  )}
                                </td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </>
                  )}

                  {/* — Total — */}
                  <div className="flex items-center justify-between px-5 py-3.5 bg-gray-50 border-t border-gray-100">
                    <span className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Total</span>
                    <span className="text-sm font-bold text-blue-600 tabular-nums">{fmt(statement.total)}</span>
                  </div>
                </>
              )}
            </div>

            {/* Invoice upload */}
            <div className="bg-white rounded-2xl shadow-sm ring-1 ring-gray-100 p-5 mb-4">
              <h2 className="text-sm font-semibold text-gray-700 mb-3">Facture</h2>
              {statement.invoicePath ? (
                <div className="flex items-center justify-between">
                  <span className="text-sm text-gray-600 font-medium">{statement.invoicePath.split('/').pop()}</span>
                  {canEdit && (
                    <button onClick={() => fileRef.current?.click()} className="text-xs text-blue-500 hover:text-blue-700 transition-colors">
                      Remplacer
                    </button>
                  )}
                </div>
              ) : (
                <div
                  onClick={() => fileRef.current?.click()}
                  className="border-2 border-dashed border-gray-200 rounded-xl p-8 text-center cursor-pointer hover:border-blue-300 hover:bg-blue-50/30 transition-colors"
                >
                  <p className="text-sm text-gray-400">
                    {invoiceMutation.isPending ? 'Upload en cours…' : 'Cliquer pour uploader la facture (PDF)'}
                  </p>
                  <p className="text-xs text-gray-300 mt-1">Le montant doit correspondre au total : {fmt(statement.total)}</p>
                </div>
              )}
              <input ref={fileRef} type="file" accept=".pdf,.PDF" className="hidden"
                onChange={e => { const f = e.target.files?.[0]; if (f) invoiceMutation.mutate(f); e.target.value = ''; }}
              />
            </div>

            {/* Actions */}
            <div className="flex items-center justify-between">
              <div className="text-xs text-gray-400">
                {!statement.invoicePath && statement.status === 'draft' && (
                  <span className="text-amber-500">Facture manquante avant soumission</span>
                )}
              </div>
              {nextStep && (
                <button
                  onClick={() => statusMutation.mutate(nextStep.status)}
                  disabled={statusMutation.isPending || (nextStep.status === 'submitted' && !statement.invoicePath)}
                  className={`text-sm font-medium px-5 py-2.5 rounded-xl transition-colors disabled:opacity-40 ${nextStep.color}`}
                >
                  {statusMutation.isPending ? '…' : nextStep.label}
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
