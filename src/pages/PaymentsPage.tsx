import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { getPending, downloadSepa, markPaid } from '../api/payments';

function fmt(n: number) {
  return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
}

export function PaymentsPage() {
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({ queryKey: ['payments-pending'], queryFn: getPending });

  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const rows    = data?.data ?? [];
  const payable = rows.filter(r => r.has_iban);
  const selTotal = rows.filter(r => selected.has(r.id)).reduce((s, r) => s + r.amount, 0);
  const configured = data?.company.configured ?? false;

  function toggle(id: number) {
    setSelected(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });
  }
  function toggleAll() {
    setSelected(prev => prev.size === payable.length ? new Set() : new Set(payable.map(r => r.id)));
  }

  // useMutation (et non un async nu) → bouton désactivé pendant l'appel : un double-clic
  // ne génère plus DEUX fichiers SEPA pour les mêmes bénéficiaires.
  const sepaMutation = useMutation({
    mutationFn: () => downloadSepa([...selected]),
    onSuccess: () => { setErr(null); setMsg('Fichier SEPA téléchargé — déposez-le sur le portail de la banque.'); },
    onError: (e: Error) => { setMsg(null); setErr(e.message); },
  });

  const markMutation = useMutation({
    mutationFn: () => markPaid([...selected]),
    onSuccess: (n) => {
      qc.invalidateQueries({ queryKey: ['payments-pending'] });
      qc.invalidateQueries({ queryKey: ['commissions'] });
      setSelected(new Set()); setErr(null); setMsg(`${n} relevé(s) marqué(s) comme payé(s).`);
    },
    onError: (e: Error) => setErr(e.message),
  });

  if (isLoading) return <div className="p-8 text-gray-500">Chargement…</div>;
  if (error)     return <div className="p-8 text-red-600">Erreur : {(error as Error).message}</div>;

  return (
    <div className="p-8 max-w-5xl">
      <header className="mb-6">
        <h1 className="text-xl font-bold text-gray-800">Paiements</h1>
        <p className="text-sm text-gray-500 mt-1">
          Relevés acceptés à régler. Générez le fichier SEPA, déposez-le sur le portail de la banque, puis marquez comme payé.
        </p>
      </header>

      {!configured && (
        <div className="mb-4 px-4 py-3 rounded-lg bg-amber-50 text-amber-800 text-sm">
          ⚠️ Compte débiteur de l'entreprise non configuré (<code>COMPANY_IBAN</code>/<code>COMPANY_BIC</code>) → génération SEPA indisponible.
        </div>
      )}

      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-gray-500 text-xs uppercase tracking-wide">
            <tr>
              <th className="px-3 py-3 w-10 text-center">
                <input type="checkbox" checked={payable.length > 0 && selected.size === payable.length} onChange={toggleAll} />
              </th>
              <th className="text-left px-4 py-3 font-semibold">Relevé</th>
              <th className="text-left px-4 py-3 font-semibold">Bénéficiaire</th>
              <th className="text-left px-4 py-3 font-semibold">IBAN</th>
              <th className="text-right px-4 py-3 font-semibold">Montant</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.map(r => (
              <tr key={r.id} className={`hover:bg-gray-50 ${!r.has_iban ? 'opacity-60' : ''}`}>
                <td className="px-3 py-3 text-center">
                  <input type="checkbox" disabled={!r.has_iban} checked={selected.has(r.id)} onChange={() => toggle(r.id)} />
                </td>
                <td className="px-4 py-3 text-gray-500 tabular-nums">#{String(r.id).padStart(4, '0')}</td>
                <td className="px-4 py-3 font-medium text-gray-800">{r.commercial_name}</td>
                <td className="px-4 py-3 font-mono text-xs">
                  {r.has_iban
                    ? <span className="text-gray-600">•••• {r.iban_last4}</span>
                    : <span className="text-red-500">IBAN manquant</span>}
                </td>
                <td className="px-4 py-3 text-right tabular-nums font-semibold text-gray-800">
                  {fmt(r.amount)}<span className="ml-1 text-[10px] font-normal text-gray-400">{r.vat_eligible ? 'TTC' : 'HT'}</span>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr><td colSpan={5} className="px-4 py-10 text-center text-gray-400">Aucun relevé accepté à payer.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="mt-4 flex items-center gap-3">
        <span className="text-sm text-gray-500">{selected.size} sélectionné(s) · <span className="font-semibold text-gray-700">{fmt(selTotal)}</span></span>
        <div className="flex-1" />
        <button
          onClick={() => sepaMutation.mutate()}
          disabled={selected.size === 0 || !configured || sepaMutation.isPending}
          className="px-4 py-2 text-sm font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50"
        >
          {sepaMutation.isPending ? 'Génération…' : 'Générer le fichier SEPA'}
        </button>
        <button
          onClick={() => markMutation.mutate()}
          disabled={selected.size === 0 || markMutation.isPending}
          className="px-4 py-2 text-sm font-medium bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 disabled:opacity-50"
        >
          Marquer comme payé
        </button>
      </div>
      {msg && <p className="mt-3 text-sm text-emerald-600">{msg}</p>}
      {err && <p className="mt-3 text-sm text-red-600">{err}</p>}
    </div>
  );
}
