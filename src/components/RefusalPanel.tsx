import { useState } from 'react';

export type DisputeLine = { itemId: number; amount: number; comment: string };
export type RefusalPayload = { comment?: string; lines?: DisputeLine[] };

function fmt(n: number) {
  return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
}

// Panneau de refus DÉTAILLÉ, partagé commercial ↔ DAF : contestation ligne à ligne
// (cocher → montant proposé + motif) + commentaire général. Au moins un motif OU une ligne.
export function RefusalPanel({ items, onSubmit, onCancel, isPending, error }: {
  items: { id: number; label: string; amount: number }[];
  onSubmit: (p: RefusalPayload) => void;
  onCancel: () => void;
  isPending: boolean;
  error?: string | null;
}) {
  const [comment, setComment]   = useState('');
  const [disputes, setDisputes] = useState<Record<number, { amount: string; comment: string }>>({});

  function toggle(item: { id: number; amount: number }) {
    setDisputes(prev => {
      const n = { ...prev };
      if (n[item.id]) delete n[item.id]; else n[item.id] = { amount: String(item.amount), comment: '' };
      return n;
    });
  }

  const lines = Object.entries(disputes)
    .filter(([, d]) => d.comment.trim() !== '')
    .map(([itemId, d]) => ({ itemId: Number(itemId), amount: Number(d.amount.replace(',', '.')) || 0, comment: d.comment.trim() }));
  const canSubmit = comment.trim() !== '' || lines.length > 0;

  return (
    <div className="bg-white rounded-2xl shadow-sm ring-1 ring-red-100 p-4 space-y-4">
      <div>
        <p className="text-sm font-semibold text-gray-700 mb-2">Contester des lignes <span className="font-normal text-gray-400">(optionnel)</span></p>
        <div className="divide-y divide-gray-50 border border-gray-100 rounded-xl overflow-hidden">
          {items.map(item => {
            const d = disputes[item.id];
            return (
              <div key={item.id} className="px-3 py-2.5">
                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input type="checkbox" checked={!!d} onChange={() => toggle(item)} />
                  <span className="text-sm text-gray-700 flex-1 truncate">{item.label}</span>
                  <span className="text-xs tabular-nums text-gray-400">{fmt(item.amount)} HT</span>
                </label>
                {d && (
                  <div className="mt-2 ml-6 flex flex-col sm:flex-row gap-2">
                    <label className="text-xs text-gray-500 flex items-center gap-1.5">
                      Montant proposé (HT)
                      <input
                        value={d.amount}
                        onChange={e => setDisputes(p => ({ ...p, [item.id]: { ...p[item.id], amount: e.target.value } }))}
                        inputMode="decimal"
                        className="w-24 text-sm border border-gray-200 rounded-lg px-2 py-1 tabular-nums focus:outline-none focus:ring-2 focus:ring-red-200"
                      />
                    </label>
                    <input
                      value={d.comment}
                      onChange={e => setDisputes(p => ({ ...p, [item.id]: { ...p[item.id], comment: e.target.value } }))}
                      placeholder="Motif de la contestation…"
                      className="flex-1 text-sm border border-gray-200 rounded-lg px-2 py-1 focus:outline-none focus:ring-2 focus:ring-red-200"
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div>
        <label className="block text-sm font-semibold text-gray-700 mb-1.5">Commentaire général <span className="font-normal text-gray-400">(optionnel si des lignes sont contestées)</span></label>
        <textarea
          value={comment}
          onChange={e => setComment(e.target.value)}
          rows={2}
          placeholder="Un point global…"
          className="w-full text-sm border border-gray-200 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-red-200"
        />
      </div>

      <div className="flex items-center justify-end gap-3">
        <button onClick={onCancel} className="text-sm text-gray-400 hover:text-gray-600 transition-colors">Annuler</button>
        <button
          onClick={() => onSubmit({ comment: comment.trim() || undefined, lines: lines.length ? lines : undefined })}
          disabled={isPending || !canSubmit}
          title={!canSubmit ? 'Indiquez un motif ou contestez au moins une ligne (avec motif)' : undefined}
          className="text-sm font-medium px-5 py-2.5 rounded-xl transition-colors disabled:opacity-40 disabled:cursor-not-allowed bg-red-600 hover:bg-red-700 text-white"
        >
          {isPending ? '…' : 'Confirmer le refus'}
        </button>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
