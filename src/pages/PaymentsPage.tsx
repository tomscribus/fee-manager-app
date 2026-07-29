import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { getPending, downloadSepa, redownloadSepa, markPaid, revertPaying, type SendingPayment, type CompanyKey } from '../api/payments';
import { CompanyAccounts } from '../components/CompanyAccounts';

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

  // Prélèvements d'avance saisis par le DAF (saisie libre, en euros, par relevé).
  const [deductions, setDeductions] = useState<Map<number, string>>(new Map());
  // Entité payeuse du prochain export. Un fichier SEPA ne porte qu'UN compte débiteur, donc
  // un lot = une entité — le DAF choisit laquelle avant de générer.
  const [payer, setPayer] = useState<CompanyKey>('internal');

  const toExport   = data?.toExport ?? [];
  const sending    = data?.sending ?? [];
  const payable    = toExport.filter(r => r.has_iban && r.has_invoice && r.invoice_reviewed);   // IBAN + facture validée par le contrôle de gestion
  // Montant réellement prélevé : plafonné par le solde d'avance ET par le virement (jamais négatif).
  const deductionOf = (r: { id: number; amount: number; advance_balance: number }) => {
    const raw = Number((deductions.get(r.id) ?? '').replace(',', '.'));
    if (!Number.isFinite(raw) || raw <= 0) return 0;
    return Math.min(raw, r.advance_balance, r.amount);
  };
  const netOf      = (r: { id: number; amount: number; advance_balance: number }) => Math.round((r.amount - deductionOf(r)) * 100) / 100;
  const selRows    = toExport.filter(r => selected.has(r.id));
  const selTotal   = selRows.reduce((s, r) => s + netOf(r), 0);
  const selDeduced = selRows.reduce((s, r) => s + deductionOf(r), 0);
  const entities   = data?.companies ?? [];
  const payerEntity = entities.find(e => e.key === payer);
  const configured  = payerEntity?.configured ?? false;

  function setDeduction(id: number, value: string) {
    setDeductions(prev => { const n = new Map(prev); value ? n.set(id, value) : n.delete(id); return n; });
  }

  // Relevés « envoyés » regroupés par lot SEPA.
  const batches = useMemo(() => {
    const m = new Map<string, { at: string; rows: SendingPayment[] }>();
    for (const r of sending) {
      const b = m.get(r.sepa_batch_id) ?? { at: r.sepa_at, rows: [] };
      b.rows.push(r); m.set(r.sepa_batch_id, b);
    }
    return [...m.entries()]
      // Total du lot = ce qui a RÉELLEMENT été viré : montant − prélèvement d'avance appliqué
      // (le fichier SEPA porte déjà le net ; afficher le brut ferait diverger écran et banque).
      .map(([id, b]) => ({
        id, at: b.at, rows: b.rows, payer: b.rows[0]?.sepa_payer ?? null,
        total: b.rows.reduce((s, r) => s + (r.amount - (r.advance_deducted ?? 0)), 0),
      }))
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
    mutationFn: () => downloadSepa(
      [...selected],
      selRows.map(r => ({ statementId: r.id, amount: deductionOf(r) })).filter(d => d.amount > 0),
      payer,
    ),
    onSuccess: (res) => {
      refresh(); setSelected(new Set()); setDeductions(new Map()); setErr(null);
      setMsg(res?.noTransfer
        ? (res.message ?? 'Aucun virement à émettre : paiements absorbés par les avances.')
        : 'Fichier SEPA généré et téléchargé — déposez-le sur le portail de la banque. Les relevés sont passés en « À mettre en paiement ».');
    },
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

      {entities.length > 0 && <CompanyAccounts entities={entities} />}

      {!configured && (
        <div className="mb-4 px-4 py-3 rounded-lg bg-amber-50 text-amber-800 text-sm">
          ⚠️ L'entité sélectionnée n'a pas de compte émetteur → génération SEPA indisponible.
          Renseignez-la dans « Comptes émetteurs » ci-dessus.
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
              <th className="text-right px-4 py-3 font-semibold">Avance</th>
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
                {/* Avance disponible + montant que le DAF décide d'en prélever sur CE virement. */}
                <td className="px-4 py-3 text-right">
                  {r.advance_balance > 0 ? (
                    <div className="flex flex-col items-end gap-1">
                      <span className="text-[11px] text-amber-700">dispo {fmt(r.advance_balance)}</span>
                      <input
                        value={deductions.get(r.id) ?? ''}
                        onChange={e => setDeduction(r.id, e.target.value)}
                        inputMode="decimal"
                        placeholder="0"
                        title={`Prélever sur l'avance (max ${fmt(Math.min(r.advance_balance, r.amount))})`}
                        className="w-24 px-2 py-1 text-xs text-right rounded-lg border border-amber-200 bg-amber-50/60 tabular-nums focus:outline-none focus:ring-2 focus:ring-amber-100"
                      />
                    </div>
                  ) : <span className="text-[11px] text-gray-300">—</span>}
                </td>
                <td className="px-4 py-3 text-right tabular-nums font-semibold text-gray-800">
                  {deductionOf(r) > 0 && (
                    <span className="block text-[11px] font-normal text-gray-400 line-through">{fmt(r.amount)}</span>
                  )}
                  {fmt(netOf(r))}<span className="ml-1 text-[10px] font-normal text-gray-400">{r.vat_eligible ? 'TTC' : 'HT'}</span>
                </td>
              </tr>
            ))}
            {toExport.length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-gray-400">Aucun relevé approuvé à exporter.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex items-center gap-3">
        <span className="text-sm text-gray-500">
          {selected.size} sélectionné(s)
          {selDeduced > 0 && <> · <span className="text-amber-700">−{fmt(selDeduced)} d'avance</span></>}
          {' '}· <span className="font-semibold text-gray-700">{fmt(selTotal)}</span> à virer
        </span>
        <div className="flex-1" />
        {/* Un pain.001 ne porte qu'UN débiteur → le lot entier part de cette entité. */}
        <label className="flex items-center gap-2 text-sm text-gray-600">
          Payer depuis
          <select
            value={payer}
            onChange={e => setPayer(e.target.value as CompanyKey)}
            className="px-2 py-1.5 text-sm rounded-lg border border-gray-200 bg-white focus:outline-none focus:ring-2 focus:ring-blue-100"
          >
            {entities.map(e => (
              <option key={e.key} value={e.key} disabled={!e.configured}>
                {e.key === 'internal' ? 'Entité interne' : 'Entité affiliés'}
                {e.iban_last4 ? ` (•••• ${e.iban_last4})` : ' — non configurée'}
              </option>
            ))}
          </select>
        </label>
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
                  {batch.payer && (
                    <span className="text-xs text-blue-500">
                      · depuis <b>{batch.payer === 'internal' ? 'entité interne' : 'entité affiliés'}</b>
                    </span>
                  )}
                </div>
                <table className="w-full text-sm">
                  <tbody className="divide-y divide-gray-100">
                    {batch.rows.map(r => (
                      <tr key={r.id}>
                        <td className="px-4 py-2 text-gray-500 tabular-nums w-20">#{String(r.id).padStart(4, '0')}</td>
                        <td className="px-4 py-2 font-medium text-gray-800">{r.commercial_name}</td>
                        <td className="px-4 py-2 font-mono text-xs text-gray-600">•••• {r.iban_last4}</td>
                        {/* Montant RÉELLEMENT viré (net d'avance), avec le brut barré si prélèvement. */}
                        <td className="px-4 py-2 text-right tabular-nums font-semibold text-gray-800">
                          {r.advance_deducted > 0 && (
                            <span className="block text-[11px] font-normal text-amber-700">
                              <span className="text-gray-400 line-through">{fmt(r.amount)}</span> −{fmt(r.advance_deducted)} d'avance
                            </span>
                          )}
                          {fmt(r.amount - (r.advance_deducted ?? 0))}<span className="ml-1 text-[10px] font-normal text-gray-400">{r.vat_eligible ? 'TTC' : 'HT'}</span>
                        </td>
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
