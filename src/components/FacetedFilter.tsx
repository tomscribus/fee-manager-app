import { useEffect, useRef, useState } from 'react';

// Filtre à facettes multi-select (style shadcn) : bouton + popover de cases à
// cocher, compteur, recherche optionnelle. Piloté de l'extérieur (selected/onChange).
export type FacetOption = { value: string; label: string; dot?: string };

export function FacetedFilter({ label, options, selected, onChange, searchable }: {
  label: string;
  options: FacetOption[];
  selected: Set<string>;
  onChange: (next: Set<string>) => void;
  searchable?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const onEsc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onEsc);
    return () => { document.removeEventListener('mousedown', onClick); document.removeEventListener('keydown', onEsc); };
  }, [open]);

  const visible = searchable && q.trim()
    ? options.filter(o => o.label.toLowerCase().includes(q.trim().toLowerCase()))
    : options;

  function toggle(v: string) {
    const next = new Set(selected);
    next.has(v) ? next.delete(v) : next.add(v);
    onChange(next);
  }

  const selectedLabels = options.filter(o => selected.has(o.value)).map(o => o.label);

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        className={`h-9 inline-flex items-center gap-2 rounded-lg border bg-white px-3 text-sm shadow-sm transition-colors ${
          selected.size ? 'border-blue-300 text-gray-700' : 'border-gray-200 text-gray-600 hover:bg-gray-50'
        }`}
      >
        <svg className="w-3.5 h-3.5 text-gray-400" viewBox="0 0 16 16" fill="currentColor">
          <path d="M1.5 3a.5.5 0 01.5-.5h12a.5.5 0 010 1H2a.5.5 0 01-.5-.5zm2 4a.5.5 0 01.5-.5h8a.5.5 0 010 1H4a.5.5 0 01-.5-.5zm2 4a.5.5 0 01.5-.5h4a.5.5 0 010 1H6a.5.5 0 01-.5-.5z" />
        </svg>
        {label}
        {selected.size > 0 && (
          <>
            <span className="w-px h-4 bg-gray-200" />
            {selected.size <= 2 ? (
              <span className="flex gap-1">
                {selectedLabels.map(l => (
                  <span key={l} className="rounded bg-blue-50 text-blue-600 px-1.5 py-0.5 text-[11px] font-medium">{l}</span>
                ))}
              </span>
            ) : (
              <span className="rounded bg-blue-50 text-blue-600 px-1.5 py-0.5 text-[11px] font-medium">{selected.size} sélectionnés</span>
            )}
          </>
        )}
        <svg className="w-3 h-3 text-gray-400" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.06l3.71-3.83a.75.75 0 111.08 1.04l-4.25 4.39a.75.75 0 01-1.08 0L5.21 8.27a.75.75 0 01.02-1.06z" clipRule="evenodd" /></svg>
      </button>

      {open && (
        <div className="absolute left-0 z-30 mt-1.5 w-64 rounded-lg border border-gray-200 bg-white shadow-lg p-1">
          {searchable && (
            <div className="px-2 pt-1 pb-2 border-b border-gray-100 mb-1">
              <input
                autoFocus
                value={q}
                onChange={e => setQ(e.target.value)}
                placeholder="Rechercher…"
                className="w-full px-2 py-1.5 text-sm rounded-md bg-gray-50 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>
          )}
          <div className="max-h-64 overflow-auto">
            {visible.map(o => {
              const on = selected.has(o.value);
              return (
                <button
                  key={o.value}
                  type="button"
                  onClick={() => toggle(o.value)}
                  className="w-full flex items-center gap-2 px-2 py-1.5 rounded-md text-sm text-gray-700 hover:bg-gray-50 text-left"
                >
                  <span className={`shrink-0 w-4 h-4 rounded border flex items-center justify-center transition-colors ${on ? 'bg-blue-500 border-blue-500' : 'border-gray-300'}`}>
                    {on && <svg className="w-3 h-3 text-white" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M16.7 5.3a1 1 0 010 1.4l-7.5 7.5a1 1 0 01-1.4 0l-3.5-3.5a1 1 0 111.4-1.4l2.8 2.79 6.8-6.79a1 1 0 011.4 0z" clipRule="evenodd" /></svg>}
                  </span>
                  {o.dot && <span className={`shrink-0 w-1.5 h-1.5 rounded-full ${o.dot}`} />}
                  <span className="truncate">{o.label}</span>
                </button>
              );
            })}
            {visible.length === 0 && <p className="px-2 py-4 text-center text-xs text-gray-400">Aucun résultat</p>}
          </div>
          {selected.size > 0 && (
            <button
              type="button"
              onClick={() => onChange(new Set())}
              className="w-full mt-1 pt-1.5 border-t border-gray-100 text-xs text-gray-400 hover:text-gray-600 py-1.5"
            >
              Effacer la sélection
            </button>
          )}
        </div>
      )}
    </div>
  );
}
