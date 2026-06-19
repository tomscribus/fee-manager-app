import { useEffect } from 'react';
import type { ReactNode } from 'react';
import type { LintWarning } from '../api/rules';

type Props = {
  open: boolean;
  title: string;
  message?: ReactNode;
  warnings?: LintWarning[];
  setName?: (id: number) => string;
  confirmLabel?: string;
  confirmTone?: 'blue' | 'red';
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

// Modale de confirmation générique, avec une section d'avertissement quand la
// modification déclenche le lint (chevauchement de règles).
export function ConfirmDialog({
  open, title, message, warnings = [], setName = (id) => `Groupe ${id}`,
  confirmLabel = 'Confirmer', confirmTone = 'blue', busy = false, onConfirm, onCancel,
}: Props) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onCancel();
      if (e.key === 'Enter' && !busy) onConfirm();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, busy, onCancel, onConfirm]);

  if (!open) return null;

  const confirmClasses = confirmTone === 'red'
    ? 'bg-red-600 hover:bg-red-700'
    : 'bg-blue-600 hover:bg-blue-700';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4" onMouseDown={() => !busy && onCancel()}>
      <div className="w-full max-w-md rounded-2xl bg-white shadow-xl ring-1 ring-gray-100 p-6" onMouseDown={e => e.stopPropagation()}>
        <h2 className="text-base font-semibold text-gray-900">{title}</h2>
        {message && <div className="mt-2 text-sm text-gray-600">{message}</div>}

        {warnings.length > 0 && (
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
            <p className="text-sm font-semibold text-amber-800">
              ⚠️ {warnings.length} chevauchement{warnings.length > 1 ? 's' : ''} après cette modification
            </p>
            <ul className="mt-1.5 space-y-1">
              {warnings.map((w, i) => (
                <li key={i} className="text-xs text-amber-700">
                  <span className="font-medium">[{setName(w.ruleSetId)}]</span>{' '}
                  {w.kind === 'modifier_overlap' ? 'Modificateurs cumulables' : 'Productrices ambiguës'} :{' '}
                  « {w.ruleA.name} » × « {w.ruleB.name} »
                  {w.fields.length > 0 && <span className="text-amber-500"> — {w.fields.join(', ')}</span>}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-6 flex items-center justify-end gap-3">
          <button onClick={onCancel} disabled={busy} className="text-sm text-gray-500 hover:text-gray-700 disabled:opacity-40 transition-colors">
            Annuler
          </button>
          <button onClick={onConfirm} disabled={busy} className={`text-sm font-medium px-5 py-2.5 rounded-xl text-white transition-colors disabled:opacity-40 ${confirmClasses}`}>
            {busy ? '…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
