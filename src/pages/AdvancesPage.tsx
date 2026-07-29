import { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { getAdvances, createAdvance, deleteAdvance, type AdvancesResponse, type Advance } from '../api/advances';
import { getCommerciaux, type CrmUser } from '../api/commerciaux';

function fmt(n: number) {
  return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
}
function fmtDate(s: string) {
  return new Date(s).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
}

// Portefeuille d'avances : le DAF accorde une avance (montant + libellé) ; elle est ensuite
// prélevée à sa main sur l'écran Paiements. Le solde = somme des mouvements (le reliquat roule).
export function AdvancesPage() {
  const queryClient = useQueryClient();
  const [crmuserId, setCrmuserId] = useState('');
  const [label,     setLabel]     = useState('');
  const [amount,    setAmount]    = useState('');
  const [err,       setErr]       = useState<string | null>(null);
  const [openFor,   setOpenFor]   = useState<number | null>(null);   // historique déplié

  const { data, isLoading } = useQuery<AdvancesResponse>({ queryKey: ['advances'], queryFn: getAdvances });
  const { data: people = [] } = useQuery<CrmUser[]>({
    queryKey: ['commerciaux'],
    queryFn: async () => (await getCommerciaux()).data,
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['advances'] });

  const createMutation = useMutation({
    mutationFn: () => {
      const id = Number(crmuserId);
      const person = people.find(p => p.id === id);
      return createAdvance({
        crmuser_id:      id,
        commercial_name: person?.user_name ?? `#${id}`,
        label:           label.trim(),
        amount:          Number(amount.replace(',', '.')),
      });
    },
    onSuccess: () => { setErr(null); setLabel(''); setAmount(''); refresh(); },
    onError:   (e: Error) => setErr(e.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => deleteAdvance(id),
    onSuccess: () => { setErr(null); refresh(); },
    onError:   (e: Error) => setErr(e.message),
  });

  // Mouvements groupés par commercial (pour l'historique dépliable).
  const byCommercial = useMemo(() => {
    const m = new Map<number, Advance[]>();
    for (const e of data?.entries ?? []) {
      if (!m.has(e.crmuser_id)) m.set(e.crmuser_id, []);
      m.get(e.crmuser_id)!.push(e);
    }
    return m;
  }, [data]);

  const balances = data?.balances ?? [];
  const total    = balances.reduce((s, b) => s + b.balance, 0);
  const valid    = Number(crmuserId) > 0 && label.trim() !== '' && Number(amount.replace(',', '.')) > 0;

  return (
    <div className="p-8 min-h-screen bg-gray-50/50">
      <div className="max-w-4xl mx-auto space-y-5">

        <div>
          <h1 className="text-xl font-semibold text-gray-900 tracking-tight">Avances</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            Avances versées aux commerciaux, récupérées au fil des paiements de commissions.
          </p>
        </div>

        {/* Création d'une avance */}
        <div className="bg-white rounded-xl ring-1 ring-gray-100 shadow-sm p-5">
          <h2 className="text-sm font-semibold text-gray-700 mb-3">Accorder une avance</h2>
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex-1 min-w-52">
              <span className="block text-xs text-gray-500 mb-1">Bénéficiaire</span>
              <select
                value={crmuserId}
                onChange={e => setCrmuserId(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-gray-200 bg-white focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-300"
              >
                <option value="">— choisir —</option>
                {people.map(p => (
                  <option key={p.id} value={p.id}>{p.user_name}{p.id_affiliate > 0 ? ' · affilié' : ''}</option>
                ))}
              </select>
            </label>
            <label className="flex-1 min-w-48">
              <span className="block text-xs text-gray-500 mb-1">Libellé</span>
              <input
                value={label}
                onChange={e => setLabel(e.target.value)}
                placeholder="ex. Avance sur commissions septembre"
                className="w-full px-3 py-2 text-sm rounded-lg border border-gray-200 focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-300"
              />
            </label>
            <label className="w-36">
              <span className="block text-xs text-gray-500 mb-1">Montant (€)</span>
              <input
                value={amount}
                onChange={e => setAmount(e.target.value)}
                inputMode="decimal"
                placeholder="1500"
                className="w-full px-3 py-2 text-sm rounded-lg border border-gray-200 tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-300"
              />
            </label>
            <button
              onClick={() => createMutation.mutate()}
              disabled={!valid || createMutation.isPending}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-40 transition-colors"
            >
              {createMutation.isPending ? '…' : "Accorder l'avance"}
            </button>
          </div>
          {err && <p className="mt-2 text-xs text-red-500">{err}</p>}
        </div>

        {/* Soldes en cours */}
        <div className="bg-white rounded-xl ring-1 ring-gray-100 shadow-sm overflow-hidden">
          <div className="flex items-baseline justify-between px-5 py-3 border-b border-gray-100 bg-gray-50/70">
            <h2 className="text-sm font-semibold text-gray-700">
              Avances en cours <span className="font-normal text-gray-400">({balances.length})</span>
            </h2>
            <span className="text-sm font-semibold text-gray-700 tabular-nums">{fmt(total)}</span>
          </div>

          {isLoading && <div className="px-5 py-8 text-center text-sm text-gray-400">Chargement…</div>}
          {!isLoading && balances.length === 0 && (
            <div className="px-5 py-10 text-center text-sm text-gray-400">Aucune avance en cours.</div>
          )}

          <div className="divide-y divide-gray-50">
            {balances.map(b => {
              const entries = byCommercial.get(b.crmuser_id) ?? [];
              const open    = openFor === b.crmuser_id;
              return (
                <div key={b.crmuser_id}>
                  <button
                    onClick={() => setOpenFor(open ? null : b.crmuser_id)}
                    className="w-full flex items-center justify-between gap-4 px-5 py-3.5 hover:bg-gray-50/70 transition-colors text-left"
                  >
                    <div>
                      <div className="text-sm font-medium text-gray-800">{b.commercial_name}</div>
                      <div className="text-[12px] text-gray-400 mt-0.5">
                        {entries.length} mouvement{entries.length > 1 ? 's' : ''} · {open ? 'masquer' : 'voir le détail'}
                      </div>
                    </div>
                    <span className={`text-sm font-semibold tabular-nums ${b.balance > 0 ? 'text-gray-900' : 'text-red-500'}`}>
                      {fmt(b.balance)}
                    </span>
                  </button>

                  {open && (
                    <div className="bg-gray-50/50 px-5 py-2 divide-y divide-gray-100">
                      {entries.map(e => (
                        <div key={e.id} className="flex items-center justify-between gap-3 py-2">
                          <div className="min-w-0">
                            <div className="text-[13px] text-gray-700 truncate">{e.label}</div>
                            <div className="text-[11px] text-gray-400">
                              {fmtDate(e.created_at)}
                              {e.statement_id != null && <> · relevé #{String(e.statement_id).padStart(4, '0')}</>}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className={`text-[13px] font-medium tabular-nums ${e.amount > 0 ? 'text-blue-600' : 'text-gray-500'}`}>
                              {e.amount > 0 ? '+' : ''}{fmt(e.amount)}
                            </span>
                            {/* Un prélèvement né d'un paiement se relâche via l'annulation du virement. */}
                            {e.statement_id == null && (
                              <button
                                onClick={() => deleteMutation.mutate(e.id)}
                                title="Supprimer ce mouvement"
                                className="text-gray-300 hover:text-red-500 transition-colors px-1"
                              >✕</button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <p className="text-xs text-gray-400">
          L'avance ne modifie pas le relevé : elle réduit le montant viré au moment du paiement.
          Le reliquat reste dû et sera prélevé sur les paiements suivants.
        </p>
      </div>
    </div>
  );
}
