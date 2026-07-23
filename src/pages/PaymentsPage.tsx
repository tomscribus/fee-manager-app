import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { getPending, downloadSepa, redownloadSepa, markPaid, revertPaying, type SendingPayment } from '../api/payments';

function fmt(n: number) {
  return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
}
function fmtDate(s: string) {
  const d = new Date(s);
  return isNaN(+d) ? s : d.toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function PaymentsPage() {
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({ queryKey: ['payments-pending'], queryFn: getPending });

  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const toExport   = data?.toExport ?? [];
  const sending    = data?.sending ?? [];
  const payable    = toExport.filter(r => r.has_iban && r.has_invoice && r.invoice_reviewed);   // IBAN + facture validée par le contrôle de gestion
  const selTotal   = toExport.filter(r => selected.has(r.id)).reduce((s, r) => s + r.amount, 0);
  const configured = data?.company.configured ?? false;

  // Relevés « envoyés » regroupés par lot SEPA.
  const batches = useMemo(() => {
    const m = new Map<string, { at: string; rows: SendingPayment[] }>();
    for (const r of sending) {
      const b = m.get(r.sepa_batch_id) ?? { at: r.sepa_at, rows: [] };
      b.rows.push(r); m.set(r.sepa_batch_id, b);
    }
    return [...m.entries()]
      .map(([id, b]) => ({ id, at: b.at, rows: b.rows, total: b.rows.reduce((s, r) => s + r.amount, 0) }))
      .sort((a, b) => (a.at < b.at ? 1 : -1));
  }, [sending]);

  function toggle(id: number) {
    setSelected(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });
  }
  function toggleAll() {
    setSelected(prev => prev.size === payable.length ? new Set() : new Set(payable.map(r => r.id)));
  }
  const refresh = () => qc.invalidateQueries({ queryKey: ['payments-pending'] });

  const sepaMutation = useMutation({
    mutationFn: () => downloadSepa([...selected]),
    onSuccess: () => { refresh(); setSelected(new Set()); setErr(null); setMsg('Fichier SEPA généré et téléchargé — déposez-le sur le portail de la banque. Les relevés sont passés en « À mettre en paiement ».'); },
    onError: (e: Error) => { setMsg(null); setErr(e.message); },
  });
  const redownloadMutation = useMutation({
    mutationFn: (batchId: string) => redownloadSepa(batchId),
    onSuccess: () => { setErr(null); setMsg('Lot re-téléchargé (même fichier — la banque ne paiera pas deux fois).'); },
    onError: (e: Error) => { setMsg(null); setErr(e.message); },
  });
  const confirmMutation = useMutation({
    mutationFn: (ids: number[]) => markPaid(ids),
    onSuccess: (n) => { refresh(); qc.invalidateQueries({ queryKey: ['commissions'] }); setErr(null); setMsg(`${n} relevé(s) confirmé(s) payé(s).`); },
    onError: (e: Error) => { setMsg(null); setErr(e.message); },
  });
  const revertMutation = useMutation({
    mutationFn: (ids: number[]) => revertPaying(ids),
    onSuccess: (n) => { refresh(); setErr(null); setMsg(`${n} relevé(s) renvoyé(s) en « À exporter ».`); },
    onError: (e: Error) => { setMsg(null); setErr(e.message); },
  });
  const busy = sepaMutation.isPending || redownloadMutation.isPending || confirmMutation.isPending || revertMutation.isPending;

  if (isLoading) return <div className="p-8 text-gray-500">Chargement…</div>;
  if (error)     return <div className="p-8 text-red-600">Erreur : {(error as Error).message}</div>;

  return (
    <div className="p-8 max-w-5xl">
      <header className="mb-6">
        <h1 className="text-xl font-bold text-gray-800">Paiements</h1>
        <p className="text-sm text-gray-500 mt-1">
          Relevés <b>approuvés</b> (contrôle de gestion effectué, facture définitive déposée). 1) Sélectionnez → <b>Générer le fichier SEPA</b> (ils passent en « À mettre en paiement »). 2) Déposez le fichier sur le portail bancaire. 3) Une fois le virement exécuté → <b>Confirmer le paiement</b>.
        </p>
      </header>

      {!configured && (
        <div className="mb-4 px-4 py-3 rounded-lg bg-amber-50 text-amber-800 text-sm">
          ⚠️ Compte débiteur de l'entreprise non configuré (<code>COMPANY_IBAN</code>/<code>COMPANY_BIC</code>) → génération SEPA indisponible.
        </div>
      )}

      {/* ── Section 1 : À EXPORTER (accepted) ── */}
      <h2 className="text-sm font-semibold text-gray-700 mb-2">À exporter <span className="text-gray-400 font-normal">({toExport.length})</span></h2>
      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-gray-500 text-xs uppercase tracking-wide">
            <tr>
              <th className="px-3 py-3 w-10 text-center"><input type="checkbox" checked={payable.length > 0 && selected.size === payable.length} onChange={toggleAll} /></th>
              <th className="text-left px-4 py-3 font-semibold">Relevé</th>
              <th className="text-left px-4 py-3 font-semibold">Bénéficiaire</th>
              <th className="text-left px-4 py-3 font-semibold">IBAN</th>
              <th className="text-right px-4 py-3 font-semibold">Montant</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {toExport.map(r => (
              <tr key={r.id} className={`hover:bg-gray-50 ${!r.has_iban ? 'opacity-60' : ''}`}>
                <td className="px-3 py-3 text-center"><input type="checkbox" disabled={!r.has_iban || !r.has_invoice || !r.invoice_reviewed} checked={selected.has(r.id)} onChange={() => toggle(r.id)} /></td>
                <td className="px-4 py-3 text-gray-500 tabular-nums">#{String(r.id).padStart(4, '0')}</td>
                <td className="px-4 py-3 font-medium text-gray-800">{r.commercial_name}
                  {!r.has_invoice && <span className="ml-2 text-[10px] font-medium text-amber-600">facture en attente</span>}
                  {r.has_invoice && !r.invoice_reviewed && <Link to={`/statements/${r.id}`} className="ml-2 text-[10px] font-medium text-blue-600 hover:underline">facture à valider →</Link>}
                </td>
                <td className="px-4 py-3 font-mono text-xs">{r.has_iban ? <span className="text-gray-600">•••• {r.iban_last4}</span> : <span className="text-red-500">IBAN manquant</span>}</td>
                <td className="px-4 py-3 text-right tabular-nums font-semibold text-gray-800">{fmt(r.amount)}<span className="ml-1 text-[10px] font-normal text-gray-400">{r.vat_eligible ? 'TTC' : 'HT'}</span></td>
              </tr>
            ))}
            {toExport.length === 0 && <tr><td colSpan={5} className="px-4 py-8 text-center text-gray-400">Aucun relevé approuvé à exporter.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex items-center gap-3">
        <span className="text-sm text-gray-500">{selected.size} sélectionné(s) · <span className="font-semibold text-gray-700">{fmt(selTotal)}</span></span>
        <div className="flex-1" />
        <button
          onClick={() => sepaMutation.mutate()}
          disabled={selected.size === 0 || !configured || busy}
          className="px-4 py-2 text-sm font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50"
        >
          {sepaMutation.isPending ? 'Génération…' : 'Générer le fichier SEPA'}
        </button>
      </div>

      {/* ── Section 2 : ENVOYÉ À LA BANQUE (paying) ── */}
      {batches.length > 0 && (
        <div className="mt-8">
          <h2 className="text-sm font-semibold text-gray-700 mb-2">À mettre en paiement, puis confirmer <span className="text-gray-400 font-normal">({sending.length})</span></h2>
          <div className="space-y-4">
            {batches.map(batch => (
              <div key={batch.id} className="bg-white border border-blue-200 rounded-xl overflow-hidden">
                <div className="flex items-center gap-3 px-4 py-3 bg-blue-50 border-b border-blue-100">
                  <span className="text-xs font-semibold text-blue-700">Lot {batch.id}</span>
                  <span className="text-xs text-blue-500">généré le {fmtDate(batch.at)}</span>
                  <span className="text-xs text-blue-500">· {batch.rows.length} virement(s) · <b>{fmt(batch.total)}</b></span>
                </div>
                <table className="w-full text-sm">
                  <tbody className="divide-y divide-gray-100">
                    {batch.rows.map(r => (
                      <tr key={r.id}>
                        <td className="px-4 py-2 text-gray-500 tabular-nums w-20">#{String(r.id).padStart(4, '0')}</td>
                        <td className="px-4 py-2 font-medium text-gray-800">{r.commercial_name}</td>
                        <td className="px-4 py-2 font-mono text-xs text-gray-600">•••• {r.iban_last4}</td>
                        <td className="px-4 py-2 text-right tabular-nums font-semibold text-gray-800">{fmt(r.amount)}<span className="ml-1 text-[10px] font-normal text-gray-400">{r.vat_eligible ? 'TTC' : 'HT'}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="flex items-center gap-2 px-4 py-3 bg-gray-50 border-t border-gray-100">
                  <button
                    onClick={() => redownloadMutation.mutate(batch.id)}
                    disabled={busy}
                    className="px-3 py-1.5 text-xs font-medium border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-100 disabled:opacity-50"
                  >Re-télécharger le SEPA</button>
                  <button
                    onClick={() => revertMutation.mutate(batch.rows.map(r => r.id))}
                    disabled={busy}
                    className="px-3 py-1.5 text-xs font-medium border border-red-200 text-red-600 rounded-lg hover:bg-red-50 disabled:opacity-50"
                    title="Si la banque a rejeté ce lot : renvoie les relevés en « À exporter »."
                  >Annuler l'export SEPA</button>
                  <div className="flex-1" />
                  <button
                    onClick={() => {
                      if (window.confirm(`Confirmer le paiement de ${batch.rows.length} relevé(s) pour ${fmt(batch.total)} ?\n\nÀ ne faire qu'une fois le virement RÉELLEMENT exécuté par la banque.`))
                        confirmMutation.mutate(batch.rows.map(r => r.id));
                    }}
                    disabled={busy}
                    className="px-3 py-1.5 text-xs font-semibold bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 disabled:opacity-50"
                  >Confirmer le paiement</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {msg && <p className="mt-4 text-sm text-emerald-600">{msg}</p>}
      {err && <p className="mt-4 text-sm text-red-600">{err}</p>}
    </div>
  );
}
