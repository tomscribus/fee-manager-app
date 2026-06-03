import { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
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
import { statementsApi, type Statement, type StatementStatus } from '../api/statements';

const STATUS_META: Record<StatementStatus, { label: string; dot: string; pill: string; active: string }> = {
  draft:     { label: 'Brouillon', dot: 'bg-gray-400',    pill: 'text-gray-500 bg-gray-100',        active: 'bg-gray-200 text-gray-700 ring-1 ring-gray-400/60' },
  submitted: { label: 'Soumis',    dot: 'bg-blue-400',    pill: 'text-blue-600 bg-blue-50',         active: 'bg-blue-100 text-blue-700 ring-1 ring-blue-400/60' },
  validated: { label: 'Validé',    dot: 'bg-amber-400',   pill: 'text-amber-700 bg-amber-50',       active: 'bg-amber-100 text-amber-700 ring-1 ring-amber-400/60' },
  paid:      { label: 'Payé',      dot: 'bg-emerald-400', pill: 'text-emerald-700 bg-emerald-50',   active: 'bg-emerald-100 text-emerald-700 ring-1 ring-emerald-400/60' },
};

const ALL_STATUSES: StatementStatus[] = ['submitted', 'validated', 'paid'];
const DEFAULT_STATUSES: StatementStatus[] = ['submitted', 'validated'];

function fmt(n: number) {
  return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(n);
}

const col = createColumnHelper<Statement>();

const statusFilterFn: FilterFn<Statement> = (row, _id, filterValue: StatementStatus[]) =>
  !filterValue.length || filterValue.includes(row.original.status);

function SortChevrons({ sorted }: { sorted: false | 'asc' | 'desc' }) {
  return (
    <span className="inline-flex flex-col ml-1.5 gap-[1px] opacity-40 group-hover:opacity-80 transition-opacity">
      <svg viewBox="0 0 8 5" className={`w-2 h-1.5 ${sorted === 'asc' ? 'opacity-100' : ''}`} fill="currentColor"><path d="M4 0L8 5H0z"/></svg>
      <svg viewBox="0 0 8 5" className={`w-2 h-1.5 ${sorted === 'desc' ? 'opacity-100' : ''}`} fill="currentColor"><path d="M4 5L0 0h8z"/></svg>
    </span>
  );
}

const columns = [
  col.accessor('id', {
    header: 'N°',
    cell: info => (
      <span className="font-mono text-[12px] text-gray-400 tabular-nums">
        {String(info.getValue()).padStart(4, '0')}
      </span>
    ),
    enableColumnFilter: false,
  }),
  col.accessor('commercialName', {
    header: 'Commercial',
    cell: info => <span className="font-medium text-gray-800">{info.getValue()}</span>,
    enableColumnFilter: false,
  }),
  col.accessor('createdAt', {
    header: 'Période',
    cell: info => (
      <span className="text-gray-600 text-[13px]">
        {new Date(info.getValue()).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}
      </span>
    ),
    sortingFn: 'datetime',
    enableColumnFilter: false,
  }),
  col.accessor(row => row.itemCount ?? 0, {
    id: 'itemCount',
    header: 'Lignes',
    cell: info => <span className="tabular-nums text-gray-500 text-[13px]">{info.getValue()}</span>,
    enableColumnFilter: false,
  }),
  col.accessor(row => row.categories ?? [], {
    id: 'categories',
    header: 'Catégories',
    cell: info => (
      <div className="flex flex-wrap gap-1">
        {info.getValue().map(cat => (
          <span key={cat} className="inline-block text-[11px] font-medium px-1.5 py-0.5 rounded bg-gray-100 text-gray-600">
            {cat}
          </span>
        ))}
      </div>
    ),
    enableSorting: false,
    enableColumnFilter: false,
  }),
  col.accessor('status', {
    header: 'Statut',
    cell: info => {
      const m = STATUS_META[info.getValue()];
      return (
        <span className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full ${m.pill}`}>
          <span className={`w-1.5 h-1.5 rounded-full ${m.dot}`} />
          {m.label}
        </span>
      );
    },
    filterFn: statusFilterFn,
    enableSorting: false,
  }),
  col.accessor('total', {
    header: 'Total HT',
    cell: info => (
      <span className="tabular-nums text-gray-600 text-[13px]">{fmt(info.getValue())}</span>
    ),
    enableColumnFilter: false,
  }),
  col.accessor(row => row.total * 1.2, {
    id: 'totalTtc',
    header: 'Total TTC',
    cell: info => (
      <span className="tabular-nums font-semibold text-gray-900 text-[13px]">{fmt(info.getValue())}</span>
    ),
    enableColumnFilter: false,
  }),
  col.display({
    id: 'arrow',
    header: '',
    cell: () => (
      <svg className="w-4 h-4 text-gray-300 group-hover/row:text-gray-400 transition-colors" viewBox="0 0 20 20" fill="currentColor">
        <path fillRule="evenodd" d="M7.293 14.707a1 1 0 010-1.414L10.586 10 7.293 6.707a1 1 0 011.414-1.414l4 4a1 1 0 010 1.414l-4 4a1 1 0 01-1.414 0z" clipRule="evenodd" />
      </svg>
    ),
  }),
];

const PAGE_SIZE = 15;

export function StatementsListPage() {
  const navigate = useNavigate();

  const [search,         setSearch]         = useState('');
  const [activeStatuses, setActiveStatuses] = useState<Set<StatementStatus>>(new Set(DEFAULT_STATUSES));
  const [sorting,        setSorting]        = useState<SortingState>([{ id: 'createdAt', desc: true }]);
  const [columnFilters,  setColumnFilters]  = useState<ColumnFiltersState>([
    { id: 'status', value: DEFAULT_STATUSES },
  ]);

  const { data: allStatements = [], isLoading } = useQuery<Statement[]>({
    queryKey: ['statements'],
    queryFn:  statementsApi.list,
  });

  const filtered = useMemo(() => {
    const nonDraft = allStatements.filter(s => s.status !== 'draft');
    if (!search.trim()) return nonDraft;
    const q = search.trim().toLowerCase();
    return nonDraft.filter(s => s.commercialName.toLowerCase().includes(q));
  }, [allStatements, search]);

  const table = useReactTable({
    data:    filtered,
    columns,
    state:   { sorting, columnFilters },
    onSortingChange:       setSorting,
    onColumnFiltersChange: setColumnFilters,
    getCoreRowModel:       getCoreRowModel(),
    getFilteredRowModel:   getFilteredRowModel(),
    getSortedRowModel:     getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize: PAGE_SIZE } },
  });

  function toggleStatus(status: StatementStatus) {
    const next = new Set(activeStatuses);
    next.has(status) ? next.delete(status) : next.add(status);
    setActiveStatuses(next);
    const values = Array.from(next);
    setColumnFilters(prev => {
      const without = prev.filter(f => f.id !== 'status');
      return values.length < ALL_STATUSES.length ? [...without, { id: 'status', value: values }] : without;
    });
    table.setPageIndex(0);
  }

  const rows         = table.getRowModel().rows;
  const filteredRows = table.getFilteredRowModel().rows;
  const { pageIndex, pageSize } = table.getState().pagination;
  const totalRows  = filteredRows.length;
  const totalPages = table.getPageCount();
  const totalHt    = filteredRows.reduce((s, r) => s + r.original.total, 0);
  const totalTtc   = totalHt * 1.2;

  return (
    <div className="p-8 min-h-screen bg-gray-50/50">
      <div className="max-w-6xl mx-auto space-y-5">

        {/* Header */}
        <h1 className="text-xl font-semibold text-gray-900 tracking-tight">Relevés de commissions</h1>

        {/* Toolbar */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-56">
            <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" viewBox="0 0 20 20" fill="currentColor">
              <path fillRule="evenodd" d="M8 4a4 4 0 100 8 4 4 0 000-8zM2 8a6 6 0 1110.89 3.476l4.817 4.817a1 1 0 01-1.414 1.414l-4.816-4.816A6 6 0 012 8z" clipRule="evenodd" />
            </svg>
            <input
              type="text"
              placeholder="Rechercher un commercial…"
              value={search}
              onChange={e => { setSearch(e.target.value); table.setPageIndex(0); }}
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-gray-200 bg-white shadow-sm placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 transition-all"
            />
          </div>

          <div className="flex items-center gap-1 bg-white border border-gray-200 shadow-sm rounded-lg p-1">
            {ALL_STATUSES.map(s => {
              const m = STATUS_META[s];
              const on = activeStatuses.has(s);
              return (
                <button
                  key={s}
                  onClick={() => toggleStatus(s)}
                  className={`inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-md transition-all ${
                    on ? m.active : 'text-gray-400 hover:text-gray-600 hover:bg-gray-50'
                  }`}
                >
                  {on && <span className={`w-1.5 h-1.5 rounded-full ${m.dot}`} />}
                  {m.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Summary */}
        {!isLoading && (
          <div className="flex items-center gap-3 text-[13px] text-gray-400">
            <span className="font-medium text-gray-600">{totalRows} relevé{totalRows > 1 ? 's' : ''}</span>
            <span className="text-gray-200">·</span>
            <span>Total HT <span className="font-medium text-gray-700">{fmt(totalHt)}</span></span>
            <span className="text-gray-200">·</span>
            <span>Total TTC <span className="font-medium text-gray-700">{fmt(totalTtc)}</span></span>
          </div>
        )}

        {/* Table */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
          {isLoading ? (
            <div className="py-20 text-center">
              <div className="inline-block w-5 h-5 border-2 border-gray-200 border-t-gray-400 rounded-full animate-spin" />
            </div>
          ) : rows.length === 0 ? (
            <div className="py-20 text-center text-sm text-gray-400">Aucun résultat.</div>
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
                        {header.column.getCanSort() && (
                          <SortChevrons sorted={header.column.getIsSorted()} />
                        )}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {rows.map(row => (
                  <tr
                    key={row.id}
                    onClick={() => navigate(`/statements/${row.original.id}`)}
                    className="group/row cursor-pointer hover:bg-blue-50/30 transition-colors"
                  >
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
                      i === pageIndex
                        ? 'bg-gray-900 text-white border-gray-900'
                        : 'bg-white text-gray-500 border-gray-200 hover:bg-gray-50'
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
