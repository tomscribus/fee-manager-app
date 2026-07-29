import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { putCompany, type CompanyEntity, type CompanyKey } from '../api/payments';

const LABEL: Record<CompanyKey, string> = {
  internal:  'Entité interne',
  affiliate: 'Entité affiliés',
};
const HINT: Record<CompanyKey, string> = {
  internal:  'paie les commerciaux internes',
  affiliate: 'paie les affiliés',
};

// Comptes débiteurs de l'entreprise : les deux entités, chacune éditable.
// ⚠️ Modifier un IBAN ici redirige les virements de commissions. L'API ne renvoie jamais l'IBAN
// en clair (4 derniers chiffres) → une modification impose de le ressaisir en entier.
export function CompanyAccounts({ entities }: { entities: CompanyEntity[] }) {
  const qc = useQueryClient();
  const [open,    setOpen]    = useState(false);
  const [editing, setEditing] = useState<CompanyKey | null>(null);
  const [form,    setForm]    = useState({ name: '', iban: '', bic: '' });
  const [err,     setErr]     = useState<string | null>(null);
  const [msg,     setMsg]     = useState<string | null>(null);

  const save = useMutation({
    mutationFn: () => putCompany(editing!, form),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ['payments-pending'] });
      setErr(null);
      setMsg(r.previous_last4
        ? `Compte ${LABEL[editing!]} modifié : •••• ${r.previous_last4} → •••• ${r.iban_last4}.`
        : `Compte ${LABEL[editing!]} enregistré (•••• ${r.iban_last4}).`);
      setEditing(null);
    },
    onError: (e: Error) => { setMsg(null); setErr(e.message); },
  });

  function startEdit(e: CompanyEntity) {
    setEditing(e.key);
    setForm({ name: e.name ?? '', iban: '', bic: e.bic ?? '' });   // IBAN toujours vide : à ressaisir
    setErr(null); setMsg(null);
  }

  return (
    <section className="mb-6 bg-white border border-gray-200 rounded-xl overflow-hidden">
      <button
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-center justify-between px-4 py-3 text-left hover:bg-gray-50 transition-colors"
      >
        <span className="text-sm font-semibold text-gray-700">
          Comptes émetteurs <span className="font-normal text-gray-400">— d'où partent les virements</span>
        </span>
        <span className="flex items-center gap-3">
          {entities.map(e => (
            <span key={e.key} className="text-[11px] text-gray-500">
              {LABEL[e.key]} :{' '}
              {e.configured
                ? <span className="tabular-nums font-medium text-gray-700">•••• {e.iban_last4}</span>
                : <span className="text-amber-600 font-medium">non configuré</span>}
            </span>
          ))}
          <span className="text-gray-400 text-xs">{open ? '▲' : '▼'}</span>
        </span>
      </button>

      {open && (
        <div className="border-t border-gray-100 divide-y divide-gray-100">
          {msg && <p className="px-4 py-2 text-xs text-green-700 bg-green-50">{msg}</p>}
          {err && <p className="px-4 py-2 text-xs text-red-700 bg-red-50">{err}</p>}

          {entities.map(e => (
            <div key={e.key} className="px-4 py-3">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-gray-800">
                    {LABEL[e.key]} <span className="text-[11px] font-normal text-gray-400">({HINT[e.key]})</span>
                  </p>
                  {e.configured ? (
                    <p className="mt-0.5 text-xs text-gray-500">
                      {e.name} · IBAN <span className="tabular-nums">•••• {e.iban_last4}</span> · BIC {e.bic}
                      {e.source === 'secret' && (
                        <span className="ml-2 text-amber-600">valeur par défaut (non saisie ici)</span>
                      )}
                      {e.updated_by && (
                        <span className="ml-2 text-gray-400">
                          modifié par {e.updated_by}
                          {e.updated_at ? ` le ${new Date(e.updated_at).toLocaleDateString('fr-FR')}` : ''}
                        </span>
                      )}
                    </p>
                  ) : (
                    <p className="mt-0.5 text-xs text-amber-700">
                      Aucun compte : l'export SEPA sera refusé pour cette entité.
                    </p>
                  )}
                </div>
                {editing !== e.key && (
                  <button
                    onClick={() => startEdit(e)}
                    className="shrink-0 px-3 py-1.5 text-xs font-medium rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50"
                  >
                    Modifier
                  </button>
                )}
              </div>

              {editing === e.key && (
                <form
                  onSubmit={(ev) => { ev.preventDefault(); save.mutate(); }}
                  className="mt-3 grid gap-2 sm:grid-cols-[1fr_1.4fr_auto] items-start"
                >
                  <input
                    value={form.name} onChange={ev => setForm({ ...form, name: ev.target.value })}
                    placeholder="Raison sociale" required maxLength={140}
                    className="px-3 py-2 text-sm rounded-lg border border-gray-200 focus:outline-none focus:ring-2 focus:ring-blue-100"
                  />
                  <input
                    value={form.iban} onChange={ev => setForm({ ...form, iban: ev.target.value })}
                    placeholder="IBAN (à ressaisir en entier)" required autoComplete="off" spellCheck={false}
                    className="px-3 py-2 text-sm rounded-lg border border-gray-200 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-100"
                  />
                  <input
                    value={form.bic} onChange={ev => setForm({ ...form, bic: ev.target.value.toUpperCase() })}
                    placeholder="BIC" required maxLength={11} autoComplete="off"
                    className="px-3 py-2 text-sm rounded-lg border border-gray-200 font-mono uppercase w-32 focus:outline-none focus:ring-2 focus:ring-blue-100"
                  />
                  <div className="sm:col-span-3 flex items-center gap-2">
                    <button
                      type="submit" disabled={save.isPending}
                      className="px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
                    >
                      {save.isPending ? 'Enregistrement…' : 'Enregistrer'}
                    </button>
                    <button
                      type="button" onClick={() => setEditing(null)}
                      className="px-3 py-1.5 text-xs font-medium rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50"
                    >
                      Annuler
                    </button>
                    <span className="text-[11px] text-amber-700">
                      ⚠️ Ce compte sera débité de toutes les commissions exportées depuis cette entité.
                    </span>
                  </div>
                </form>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
