import { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { getPayees, updatePayee, type Payee } from '../api/payees';

export function PayeesPage() {
  const qc = useQueryClient();
  const { data: payees = [], isLoading, error } = useQuery({ queryKey: ['payees'], queryFn: getPayees });

  const [search,   setSearch]   = useState('');
  const [editing,  setEditing]  = useState<number | null>(null);
  const [draftVat, setDraftVat] = useState(true);
  const [draftIban, setDraftIban] = useState('');
  const [formErr,  setFormErr]  = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: (v: { id: number; vat_eligible: boolean; iban?: string }) =>
      updatePayee(v.id, { vat_eligible: v.vat_eligible, iban: v.iban }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['payees'] }); setEditing(null); setFormErr(null); },
    onError:   (e: Error) => setFormErr(e.message),
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? payees.filter(p => p.user_name.toLowerCase().includes(q)) : payees;
  }, [payees, search]);

  function startEdit(p: Payee) {
    setEditing(p.id); setDraftVat(p.vat_eligible); setDraftIban(''); setFormErr(null);
  }
  function save(p: Payee) {
    const iban = draftIban.trim() === '' ? undefined : draftIban.trim(); // vide ⇒ inchangé
    mutation.mutate({ id: p.id, vat_eligible: draftVat, iban });
  }

  if (isLoading) return <div className="p-8 text-gray-500">Chargement…</div>;
  if (error)     return <div className="p-8 text-red-600">Erreur : {(error as Error).message}</div>;

  return (
    <div className="p-8 max-w-4xl">
      <header className="mb-6">
        <h1 className="text-xl font-bold text-gray-800">Payés — IBAN &amp; TVA</h1>
        <p className="text-sm text-gray-500 mt-1">
          Coordonnées de paiement des commerciaux et affiliés. L'IBAN n'apparaît jamais dans l'audit.
        </p>
      </header>

      <input
        value={search}
        onChange={e => setSearch(e.target.value)}
        placeholder="Rechercher un payé…"
        className="mb-4 w-full max-w-xs px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-300"
      />

      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-gray-500 text-xs uppercase tracking-wide">
            <tr>
              <th className="text-left px-4 py-3 font-semibold">Payé</th>
              <th className="text-left px-4 py-3 font-semibold">Type</th>
              <th className="text-left px-4 py-3 font-semibold">TVA</th>
              <th className="text-left px-4 py-3 font-semibold">IBAN</th>
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {filtered.map(p => {
              const isEditing = editing === p.id;
              return (
                <tr key={p.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 font-medium text-gray-800">{p.user_name}</td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded text-xs ${p.type === 'affilié' ? 'bg-purple-50 text-purple-700' : 'bg-gray-100 text-gray-600'}`}>
                      {p.type}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {isEditing ? (
                      <label className="inline-flex items-center gap-2 text-gray-700">
                        <input type="checkbox" checked={draftVat} onChange={e => setDraftVat(e.target.checked)} />
                        assujetti
                      </label>
                    ) : (
                      <span className={p.vat_eligible ? 'text-emerald-700' : 'text-gray-400'}>
                        {p.vat_eligible ? 'Oui' : 'Non (293B)'}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">
                    {isEditing ? (
                      <input
                        value={draftIban}
                        onChange={e => setDraftIban(e.target.value)}
                        placeholder={p.has_iban ? `•••• ${p.iban_last4} (vide = inchangé)` : 'FR76…'}
                        className="w-72 px-2 py-1 border border-gray-200 rounded focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-300"
                      />
                    ) : p.has_iban ? (
                      <span className="text-gray-700">•••• {p.iban_last4}</span>
                    ) : (
                      <span className="text-gray-300">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    {isEditing ? (
                      <span className="inline-flex gap-2">
                        <button
                          onClick={() => save(p)}
                          disabled={mutation.isPending}
                          className="px-3 py-1 text-xs font-medium bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50"
                        >
                          Enregistrer
                        </button>
                        <button onClick={() => setEditing(null)} className="px-3 py-1 text-xs text-gray-500 hover:text-gray-700">
                          Annuler
                        </button>
                      </span>
                    ) : (
                      <button onClick={() => startEdit(p)} className="px-3 py-1 text-xs text-blue-600 hover:text-blue-800">
                        Éditer
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
            {filtered.length === 0 && (
              <tr><td colSpan={5} className="px-4 py-8 text-center text-gray-400">Aucun payé.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      {formErr && <p className="mt-3 text-sm text-red-600">{formErr}</p>}
    </div>
  );
}
