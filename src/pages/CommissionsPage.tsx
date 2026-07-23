import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  useReactTable,
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  getPaginationRowModel,
  createColumnHelper,
  flexRender,
  type ColumnFiltersState,
  type SortingState,
  type FilterFn,
} from '@tanstack/react-table';
import { commissionsApi, type LedgerRow } from '../api/commissions';
import { getCommerciaux } from '../api/commerciaux';
import type { StatementStatus } from '../api/statements';
import { FacetedFilter, type FacetOption } from '../components/FacetedFilter';

// Référence stable : un défaut `= []` inline crée un nouveau tableau à chaque
// render, ce qui ferait recalculer `data` en boucle (et autoReset du table → freeze).
const EMPTY_LEDGER: LedgerRow[] = [];

const STATE_META: Record<StatementStatus, { label: string; dot: string; pill: string }> = {
  generated: { label: 'À valider',  dot: 'bg-gray-400',    pill: 'text-gray-500 bg-gray-100' },
  validated: { label: 'Validé',     dot: 'bg-amber-400',   pill: 'text-amber-700 bg-amber-50' },
  contested: { label: 'Refusé',     dot: 'bg-red-400',     pill: 'text-red-600 bg-red-50' },
  accepted:  { label: 'Accepté',    dot: 'bg-blue-400',    pill: 'text-blue-600 bg-blue-50' },
  approved:  { label: 'Approuvé',   dot: 'bg-indigo-400',  pill: 'text-indigo-600 bg-indigo-50' },
  paying:    { label: 'À mettre en paiement', dot: 'bg-purple-400', pill: 'text-purple-600 bg-purple-50' },
  paid:      { label: 'Payé',       dot: 'bg-emerald-400', pill: 'text-emerald-700 bg-emerald-50' },
};

const ALL_STATES: StatementStatus[] = ['generated', 'validated', 'contested', 'accepted', 'paid'];

type Row = {
  key:               string;
  label:             string;
  commercialName:    string;
  commercialId:      number;
  quoteDate:         string | null;
  amount:            number;
  computedAmount:    number | null;
  adjustmentComment: string | null;
  state:             StatementStatus;
  categories:        string[];
};

// Catégories distinctes présentes dans les lignes, triées (pour la facette).
function distinctCategories(rows: { categories: string[] }[]): string[] {
  const set = new Set<string>();
  for (const r of rows) for (const c of r.categories) set.add(c);
  return [...set].sort((a, b) => a.localeCompare(b, 'fr'));
}

function fmt(n: number) {
  return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
}
function fmtDate(d: string | null) {
  return d ? new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
}

const col = createColumnHelper<Row>();

const stateFilterFn: FilterFn<Row> = (row, _id, value: string[]) =>
  !value.length || value.includes(row.original.state);

const commercialFilterFn: FilterFn<Row> = (row, _id, value: string[]) =>
  !value.length || value.includes(String(row.original.commercialId));

function SortChevrons({ sorted }: { sorted: false | 'asc' | 'desc' }) {
  return (
    <span className="inline-flex flex-col ml-1.5 gap-[1px] opacity-40 group-hover:opacity-80 transition-opacity">
      <svg viewBox="0 0 8 5" className={`w-2 h-1.5 ${sorted === 'asc' ? 'opacity-100' : ''}`} fill="currentColor"><path d="M4 0L8 5H0z" /></svg>
      <svg viewBox="0 0 8 5" className={`w-2 h-1.5 ${sorted === 'desc' ? 'opacity-100' : ''}`} fill="currentColor"><path d="M4 5L0 0h8z" /></svg>
    </span>
  );
}

const columns = [
  col.accessor('label', {
    header: 'Devis',
    cell: info => (
      <span className="font-medium text-gray-800">
        {info.getValue()}
        {info.row.original.adjustmentComment && (
          <span className="ml-1.5 text-amber-500" title={info.row.original.adjustmentComment}>✎</span>
        )}
      </span>
    ),
    enableColumnFilter: false,
  }),
  col.accessor('commercialName', {
    id: 'commercial',
    header: 'Commercial',
    cell: info => <span className="text-gray-600 text-[13px]">{info.getValue()}</span>,
    filterFn: commercialFilterFn,
  }),
  col.accessor(row => row.quoteDate ?? '', {
    id: 'quoteDate',
    header: 'Date devis',
    cell: info => <span className="text-gray-500 text-[13px] tabular-nums">{fmtDate(info.row.original.quoteDate)}</span>,
    sortingFn: 'datetime',
    enableColumnFilter: false,
  }),
  col.accessor('state', {
    header: 'État',
    cell: info => {
      const m = STATE_META[info.getValue()];
      return (
        <span className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full ${m.pill}`}>
          <span className={`w-1.5 h-1.5 rounded-full ${m.dot}`} />
          {m.label}
        </span>
      );
    },
    filterFn: stateFilterFn,
    enableSorting: false,
  }),
  col.accessor('amount', {
    header: 'Montant',
    cell: info => {
      const { amount, computedAmount, adjustmentComment } = info.row.original;
      return (
        <span className="tabular-nums font-semibold text-gray-900 text-[13px]">
          {fmt(amount)}
          {adjustmentComment && computedAmount != null && computedAmount !== amount && (
            <span className="ml-1.5 text-xs font-normal text-gray-300 line-through">{fmt(computedAmount)}</span>
          )}
        </span>
      );
    },
    enableColumnFilter: false,
  }),
];

const PAGE_SIZE = 15;

// Vue Commissions — ADMIN. Ledger pur : les lignes de commission persistées (sur
// relevés) avec leur état. Toolbar à facettes (Commercial + État) + recherche,
// plage de dates côté serveur, tri côté client.
export function CommissionsPage() {
  const [from, setFrom]     = useState('');
  const [to, setTo]         = useState('');
  const [search, setSearch] = useState('');

  const [sorting, setSorting]               = useState<SortingState>([{ id: 'quoteDate', desc: true }]);
  const [activeStates, setActiveStates]     = useState<Set<string>>(new Set(ALL_STATES));
  const [activeCommercials, setActiveCommercials] = useState<Set<string>>(new Set());
  // Catégories : on stocke les DÉCOCHÉES (défaut vide = tout coché ; une nouvelle
  // catégorie est cochée d'office, sans course à l'initialisation).
  const [excludedCats, setExcludedCats]     = useState<Set<string>>(new Set());

  const { data: people = [] } = useQuery({
    queryKey: ['commerciaux'],
    queryFn: async () => (await getCommerciaux()).data,
  });

  const { data: ledger = EMPTY_LEDGER, isLoading } = useQuery({
    queryKey: ['ledger', from, to],
    queryFn: () => commissionsApi.ledger({ from: from || undefined, to: to || undefined }),
  });

  const data: Row[] = useMemo(() => ledger.map(r => ({
    key:               `s${r.id}`,
    label:             r.label,
    commercialName:    r.commercialName,
    commercialId:      r.commercialId,
    quoteDate:         r.quoteDate,
    amount:            r.amount,
    computedAmount:    r.computedAmount,
    adjustmentComment: r.adjustmentComment,
    state:             r.statementStatus,
    categories:        r.categories ?? [],
  })), [ledger]);

  const categoryOptions: FacetOption[] = useMemo(
    () => distinctCategories(data).map(c => ({ value: c, label: c })),
    [data],
  );
  const selectedCats = useMemo(
    () => new Set(categoryOptions.map(o => o.value).filter(v => !excludedCats.has(v))),
    [categoryOptions, excludedCats],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.filter(r => {
      if (q && !(r.label.toLowerCase().includes(q) || r.commercialName.toLowerCase().includes(q))) return false;
      // Match « au moins une catégorie cochée » ; les lignes sans catégorie restent visibles.
      if (excludedCats.size && r.categories.length && !r.categories.some(c => selectedCats.has(c))) return false;
      return true;
    });
  }, [data, search, excludedCats, selectedCats]);

  // Les facettes pilotent directement les filtres de colonnes TanStack.
  const columnFilters: ColumnFiltersState = useMemo(() => {
    const cf: ColumnFiltersState = [];
    if (activeStates.size)      cf.push({ id: 'state',      value: [...activeStates] });
    if (activeCommercials.size) cf.push({ id: 'commercial', value: [...activeCommercials] });
    return cf;
  }, [activeStates, activeCommercials]);

  const table = useReactTable({
    data: filtered,
    columns,
    state: { sorting, columnFilters },
    onSortingChange: setSorting,
    getCoreRowModel:       getCoreRowModel(),
    getFilteredRowModel:   getFilteredRowModel(),
    getSortedRowModel:     getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    autoResetPageIndex: false,
    initialState: { pagination: { pageSize: PAGE_SIZE } },
  });

  const rows         = table.getRowModel().rows;
  const filteredRows = table.getFilteredRowModel().rows;
  const { pageIndex, pageSize } = table.getState().pagination;
  const totalRows  = filteredRows.length;
  const totalPages = table.getPageCount();
  const total      = filteredRows.reduce((s, r) => s + r.original.amount, 0);

  const stateOptions: FacetOption[] = ALL_STATES.map(s => ({ value: s, label: STATE_META[s].label, dot: STATE_META[s].dot }));
  const commercialOptions: FacetOption[] = useMemo(
    () => people.map(p => ({ value: String(p.id), label: `${p.user_name}${p.id_affiliate > 0 ? ' · affilié' : ''}` })),
    [people],
  );

  const hasFilters = !!(from || to || search || activeStates.size || activeCommercials.size || excludedCats.size);
  function reset() {
    setFrom(''); setTo(''); setSearch('');
    setActiveStates(new Set()); setActiveCommercials(new Set()); setExcludedCats(new Set());
    table.setPageIndex(0);
  }
  // toute modif de filtre repart à la page 1
  function onStates(next: Set<string>)      { setActiveStates(next);      table.setPageIndex(0); }
  function onCommercials(next: Set<string>) { setActiveCommercials(next); table.setPageIndex(0); }
  function onCats(next: Set<string>) {
    setExcludedCats(new Set(categoryOptions.map(o => o.value).filter(v => !next.has(v))));
    table.setPageIndex(0);
  }

  const dateInput = 'h-9 rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-700 shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 transition-all';

  return (
    <div className="p-8 min-h-screen bg-gray-50/50">
      <div className="max-w-6xl mx-auto space-y-5">

        <div className="flex items-baseline justify-between">
          <h1 className="text-xl font-semibold text-gray-900 tracking-tight">Commissions</h1>
          <span className="text-xs text-gray-400">Vue admin · sur relevés</span>
        </div>

        {/* Toolbar à facettes */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-56">
            <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" viewBox="0 0 20 20" fill="currentColor">
              <path fillRule="evenodd" d="M8 4a4 4 0 100 8 4 4 0 000-8zM2 8a6 6 0 1110.89 3.476l4.817 4.817a1 1 0 01-1.414 1.414l-4.816-4.816A6 6 0 012 8z" clipRule="evenodd" />
            </svg>
            <input
              type="text"
              placeholder="Rechercher un devis, un commercial…"
              value={search}
              onChange={e => { setSearch(e.target.value); table.setPageIndex(0); }}
              className="w-full pl-9 pr-3 h-9 text-sm rounded-lg border border-gray-200 bg-white shadow-sm placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 transition-all"
            />
          </div>
          <FacetedFilter label="Commercial" options={commercialOptions} selected={activeCommercials} onChange={onCommercials} searchable />
          <FacetedFilter label="État" options={stateOptions} selected={activeStates} onChange={onStates} />
          {categoryOptions.length > 0 && (
            <FacetedFilter label="Catégorie" options={categoryOptions} selected={selectedCats} onChange={onCats} searchable={categoryOptions.length > 8} />
          )}
          <input type="date" value={from} onChange={e => { setFrom(e.target.value); table.setPageIndex(0); }} className={dateInput} title="Du" />
          <input type="date" value={to} onChange={e => { setTo(e.target.value); table.setPageIndex(0); }} className={dateInput} title="Au" />
          {hasFilters && (
            <button onClick={reset} className="h-9 px-3 text-sm text-gray-400 hover:text-gray-600">Réinitialiser</button>
          )}
        </div>

        {/* Résumé */}
        {!isLoading && (
          <div className="flex items-center gap-3 text-[13px] text-gray-400">
            <span className="font-medium text-gray-600">{totalRows} ligne{totalRows > 1 ? 's' : ''}</span>
            <span className="text-gray-200">·</span>
            <span>Total <span className="font-medium text-gray-700">{fmt(total)}</span></span>
          </div>
        )}

        {/* Table */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
          {isLoading ? (
            <div className="py-20 text-center">
              <div className="inline-block w-5 h-5 border-2 border-gray-200 border-t-gray-400 rounded-full animate-spin" />
            </div>
          ) : rows.length === 0 ? (
            <div className="py-20 text-center text-sm text-gray-400">Aucune commission.</div>
          ) : (
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-gray-100">
                  {table.getFlatHeaders().map(header => (
                    <th
                      key={header.id}
                      onClick={header.column.getToggleSortingHandler()}
                      className={`px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-gray-400 bg-gray-50/70 group select-none ${
                        header.column.getCanSort() ? 'cursor-pointer hover:text-gray-600 hover:bg-gray-100/60' : ''
                      }`}
                    >
                      <span className="inline-flex items-center">
                        {header.column.columnDef.header as string}
                        {header.column.getCanSort() && <SortChevrons sorted={header.column.getIsSorted()} />}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {rows.map(row => (
                  <tr key={row.original.key} className="hover:bg-blue-50/30 transition-colors">
                    {row.getVisibleCells().map(cell => (
                      <td key={cell.id} className="px-4 py-3.5">
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between">
            <span className="text-xs text-gray-400">
              {pageIndex * pageSize + 1}–{Math.min((pageIndex + 1) * pageSize, totalRows)} sur {totalRows}
            </span>
            <div className="flex items-center gap-1">
              <button
                onClick={() => table.previousPage()}
                disabled={!table.getCanPreviousPage()}
                className="px-3 py-1.5 text-xs font-medium rounded-lg text-gray-500 border border-gray-200 bg-white hover:bg-gray-50 disabled:opacity-40 disabled:cursor-default shadow-sm transition-colors"
              >
                ← Préc.
              </button>
              {Array.from({ length: totalPages }, (_, i) => i)
                .slice(Math.max(0, pageIndex - 2), Math.min(totalPages, pageIndex + 3))
                .map(i => (
                  <button
                    key={i}
                    onClick={() => table.setPageIndex(i)}
                    className={`w-8 h-8 text-xs font-medium rounded-lg transition-colors border shadow-sm ${
                      i === pageIndex ? 'bg-gray-900 text-white border-gray-900' : 'bg-white text-gray-500 border-gray-200 hover:bg-gray-50'
                    }`}
                  >
                    {i + 1}
                  </button>
                ))}
              <button
                onClick={() => table.nextPage()}
                disabled={!table.getCanNextPage()}
                className="px-3 py-1.5 text-xs font-medium rounded-lg text-gray-500 border border-gray-200 bg-white hover:bg-gray-50 disabled:opacity-40 disabled:cursor-default shadow-sm transition-colors"
              >
                Suiv. →
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
