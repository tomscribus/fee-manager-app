import { useState, useMemo, useRef, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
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
import { periodLabel } from '../lib/period';
import { getCommerciaux, type CrmUser } from '../api/commerciaux';
import { FacetedFilter, type FacetOption } from '../components/FacetedFilter';

const STATUS_META: Record<StatementStatus, { label: string; dot: string; pill: string; active: string }> = {
  generated: { label: 'À valider', dot: 'bg-gray-400',    pill: 'text-gray-500 bg-gray-100',        active: 'bg-gray-200 text-gray-700 ring-1 ring-gray-400/60' },
  validated: { label: 'Validé',    dot: 'bg-amber-400',   pill: 'text-amber-700 bg-amber-50',       active: 'bg-amber-100 text-amber-700 ring-1 ring-amber-400/60' },
  contested: { label: 'Contesté',  dot: 'bg-red-400',     pill: 'text-red-600 bg-red-50',           active: 'bg-red-100 text-red-700 ring-1 ring-red-400/60' },
  accepted:  { label: 'Accepté',   dot: 'bg-blue-400',    pill: 'text-blue-600 bg-blue-50',         active: 'bg-blue-100 text-blue-700 ring-1 ring-blue-400/60' },
  approved:  { label: 'Approuvé',  dot: 'bg-indigo-400',  pill: 'text-indigo-600 bg-indigo-50',     active: 'bg-indigo-100 text-indigo-700 ring-1 ring-indigo-400/60' },
  paying:    { label: 'À mettre en paiement', dot: 'bg-purple-400', pill: 'text-purple-600 bg-purple-50',  active: 'bg-purple-100 text-purple-700 ring-1 ring-purple-400/60' },
  paid:      { label: 'Payé',      dot: 'bg-emerald-400', pill: 'text-emerald-700 bg-emerald-50',   active: 'bg-emerald-100 text-emerald-700 ring-1 ring-emerald-400/60' },
};

const ALL_STATUSES: StatementStatus[] = ['generated', 'validated', 'contested', 'accepted', 'approved', 'paying', 'paid'];

function fmt(n: number) {
  return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
}

// Clôture mensuelle : on génère « ce qui est devenu commissionnable ≤ fin du mois choisi »
// (cumulatif : un dossier d'un mois passé non encore sur un relevé est rattrapé). Défaut = mois
// PRÉCÉDENT (on clôture vers le 10 du mois suivant). `max` = mois courant (pas de mois futur).
function monthOffset(delta: number): string {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + delta, 1)).toISOString().slice(0, 7);
}
function monthLabel(m: string): string {
  const [y, mo] = m.split('-').map(Number);
  return new Date(Date.UTC(y, mo - 1, 1)).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
}

// Admin: génère le relevé d'une personne (ou de toutes). role/feed déduits de
// id_affiliate (>0 = affilié → feed id_affiliate ; sinon commercial → feed crmuser_id).
function GenerateMenu() {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [result, setResult] = useState<{ created: number; existing: number; skipped: number; failed: number; failures: { crmuserId: number; name: string; error: string }[] } | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number; created: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const [q, setQ] = useState('');   // recherche dans la liste des personnes
  const [month, setMonth] = useState(monthOffset(-1));   // mois de clôture (défaut = mois précédent)

  // Fermeture au clic-extérieur / Échap (mais pas pendant une génération en cours).
  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (busy == null && ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onEsc = (e: KeyboardEvent) => { if (e.key === 'Escape' && busy == null) setOpen(false); };
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onEsc);
    return () => { document.removeEventListener('mousedown', onClick); document.removeEventListener('keydown', onEsc); };
  }, [open, busy]);
  const { data: peopleRaw = [] } = useQuery({
    queryKey: ['commerciaux'],
    queryFn: async () => (await getCommerciaux()).data,
    enabled: open,
  });
  // Le PÉRIMÈTRE est appliqué CÔTÉ SERVEUR (/api/commerciaux ne renvoie déjà que les
  // crmusers gérés par ce manager). Ici on ne fait plus aucun filtre de scope.
  const people = peopleRaw;

  // On retire les MEMBRES d'agence (feed vide, couverts par l'agence) — MAIS uniquement
  // si l'agence propriétaire de leur affilié est bien présente dans la liste. Sinon ce
  // « membre » EST de fait la seule agence de son affilié (ex. Agence Rueil-Malmaison,
  // owned_affiliate_id=0) et doit rester générable. On garde aussi agences et indépendants.
  const ownedAff = new Set(people.filter(u => (u.owned_affiliate_id ?? 0) > 0).map(u => u.owned_affiliate_id));
  const generatable = people.filter(u =>
    u.id_affiliate === 0 || (u.owned_affiliate_id ?? 0) > 0 || !ownedAff.has(u.id_affiliate));
  // Filtre de recherche sur le nom — la liste peut faire ~99 personnes.
  const term = q.trim().toLowerCase();
  const visiblePeople = term ? generatable.filter(u => u.user_name.toLowerCase().includes(term)) : generatable;

  // Feed unifié : on génère par crmuser_id, le CRM résout la population. Un membre
  // d'agence renvoie un feed vide → pas de relevé (couvert par l'agence). Donc on
  // peut tenter pour tout le monde sans calcul de rôle/feed côté front.
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['statements'] });

  async function generateOne(u: CrmUser) {
    setBusy(String(u.id));
    try { await statementsApi.generate(u.id, u.user_name, u.id_affiliate, month); refresh(); }
    finally { setBusy(null); }
  }


  async function generateAll() {
    setBusy('all'); setResult(null); setProgress({ done: 0, total: 0, created: 0 });
    // On ne génère QUE pour les candidats (devis installés), et la génération se
    // fait CÔTÉ SERVEUR par chunks → le navigateur n'envoie que quelques requêtes
    // (au lieu de ~99) et le worker borne le débit CRM (plus de 500 en rafale).
    let targets = people;
    try {
      const ids = new Set(await statementsApi.candidates());
      if (ids.size) targets = people.filter(u => ids.has(u.id));
    } catch { /* repli : on tente tout le monde */ }

    const payload = targets.map(u => ({ crmuser_id: u.id, name: u.user_name, id_affiliate: u.id_affiliate }));
    // Petits chunks → le compteur avance plus tôt et plus souvent (feedback). Le débit
    // CRM reste borné côté serveur (sémaphore concurrency=8), pas par la taille du chunk.
    const CHUNK = 10;
    const total = payload.length;
    const tally = { created: 0, existing: 0, skipped: 0, failed: 0 };
    const failures: { crmuserId: number; name: string; error: string }[] = [];
    setProgress({ done: 0, total, created: 0 });
    for (let i = 0; i < payload.length; i += CHUNK) {
      const chunk = payload.slice(i, i + CHUNK);
      try {
        const r = await statementsApi.generateAllBatch(chunk, month);
        tally.created += r.created; tally.existing += r.existing ?? 0; tally.skipped += r.skipped; tally.failed += r.failed;
        failures.push(...(r.failures ?? []));   // échecs par-personne remontés par le serveur
      } catch (e) {
        // La requête entière a échoué (réseau/5xx) : pas de détail serveur → on marque tout le chunk.
        const error = (e as Error)?.message || 'erreur réseau';
        tally.failed += chunk.length;
        failures.push(...chunk.map(p => ({ crmuserId: p.crmuser_id, name: p.name, error })));
      }
      setProgress({ done: Math.min(i + CHUNK, total), total, created: tally.created });
    }
    refresh();
    setBusy(null);
    setProgress(null);
    setResult({ ...tally, failures });
  }

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen(o => !o)}
        className="text-sm font-medium px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white shadow-sm transition-colors"
      >
        Générer les relevés de commissions
      </button>
      {open && (
        <div className="absolute right-0 mt-1 w-80 bg-white border border-gray-200 rounded-xl shadow-lg z-20 p-2 max-h-96 overflow-auto">
          <label className="block px-1 pt-1 pb-2">
            <span className="text-xs font-medium text-gray-600">Mois de clôture</span>
            <input
              type="month"
              value={month}
              max={monthOffset(0)}
              disabled={busy != null}
              onChange={e => setMonth(e.target.value || monthOffset(-1))}
              className="mt-1 w-full px-3 py-1.5 text-sm rounded-lg border border-gray-200 focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-300 disabled:opacity-40"
            />
            <span className="mt-1 block text-[11px] text-gray-400">
              Commissions dont la date d'éligibilité ≤ fin {monthLabel(month)} (les retards sont rattrapés).
            </span>
          </label>
          <button
            onClick={generateAll}
            disabled={busy != null}
            className="w-full text-left text-sm font-semibold px-3 py-2 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 disabled:opacity-40 transition-colors mb-1"
          >
            {busy === 'all' ? 'Génération en cours…' : 'Générer pour TOUS'}
          </button>
          {busy === 'all' && progress && (
            <div className="mb-1 px-3 py-2 bg-blue-50/50 rounded-lg">
              <div className="flex items-center justify-between text-xs text-blue-700 mb-1.5">
                <span>{progress.total === 0 ? 'Recherche des dossiers installés…' : `${progress.created} relevé${progress.created > 1 ? 's' : ''} · ${progress.done}/${progress.total} traités`}</span>
                <span className="tabular-nums text-blue-400">{progress.total ? Math.round((progress.done / progress.total) * 100) : 0}%</span>
              </div>
              <div className={`h-1.5 bg-blue-100 rounded-full overflow-hidden ${progress.total === 0 ? 'animate-pulse' : ''}`}>
                <div
                  className="h-full bg-blue-500 rounded-full transition-all duration-300"
                  style={{ width: progress.total ? `${(progress.done / progress.total) * 100}%` : '0%' }}
                />
              </div>
            </div>
          )}
          {!busy && result && (
            <div className="mb-1 px-3 py-1.5 text-xs text-gray-500 bg-gray-50 rounded-lg">
              ✓ {result.created} relevé{result.created > 1 ? 's' : ''} généré{result.created > 1 ? 's' : ''}
              {result.existing > 0 && <span className="text-amber-600"> · {result.existing} déjà ouvert{result.existing > 1 ? 's' : ''} (à clôturer d'abord)</span>}
              {result.failed > 0 && <span className="text-red-500"> · {result.failed} échec{result.failed > 1 ? 's' : ''}</span>}
              {result.failures.length > 0 && (
                <ul className="mt-1 space-y-0.5 text-red-400">
                  {result.failures.map(f => (
                    <li key={f.crmuserId} className="break-all">• {f.name} — {f.error}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
          <input
            type="text"
            value={q}
            onChange={e => setQ(e.target.value)}
            placeholder="Rechercher une personne…"
            autoFocus
            className="w-full mb-1 px-3 py-2 text-sm rounded-lg border border-gray-200 focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-300"
          />
          {visiblePeople.map(u => {
            const isAgency = (u.owned_affiliate_id ?? 0) > 0;
            return (
              <div key={u.id} className="flex items-center justify-between px-3 py-1.5 text-sm hover:bg-gray-50 rounded-lg">
                <span className="text-gray-700">
                  {u.user_name}
                  {isAgency && <span className="ml-1.5 text-xs text-blue-500">agence</span>}
                </span>
                <button
                  onClick={() => generateOne(u)}
                  disabled={busy != null}
                  className="text-xs font-medium text-blue-600 hover:text-blue-800 disabled:opacity-40"
                >
                  {busy === String(u.id) ? '…' : 'Générer'}
                </button>
              </div>
            );
          })}
          {visiblePeople.length === 0 && (
            <div className="px-3 py-3 text-center text-xs text-gray-400">Aucun résultat</div>
          )}
        </div>
      )}
    </div>
  );
}

const col = createColumnHelper<Statement>();

const statusFilterFn: FilterFn<Statement> = (row, _id, value: string[]) =>
  !value.length || value.includes(row.original.status);

const commercialFilterFn: FilterFn<Statement> = (row, _id, value: string[]) =>
  !value.length || value.includes(String(row.original.commercialId));

// Mois de clôture : '' représente les relevés sans mois (anciens / non bornés).
const monthFilterFn: FilterFn<Statement> = (row, _id, value: string[]) =>
  !value.length || value.includes(row.original.closingMonth ?? '');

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
    id: 'commercial',
    header: 'Commercial',
    cell: info => <span className="font-medium text-gray-800">{info.getValue()}</span>,
    filterFn: commercialFilterFn,
  }),
  // Mois de clôture (référence) = borne cumulative choisie à la génération. Distinct de la
  // période réelle des lignes (qui déborde avec le rattrapage). Null = relevé non borné (ancien).
  col.accessor(row => row.closingMonth ?? '', {
    id: 'closingMonth',
    header: 'Mois',
    cell: info => {
      const m = info.getValue();
      return m
        ? <span className="text-[13px] font-medium text-gray-700 capitalize">{monthLabel(m)}</span>
        : <span className="text-[13px] text-gray-300">—</span>;
    },
    filterFn: monthFilterFn,
  }),
  // Période = plage des dates de POSE (min→max), pas le mois de génération. Tri sur la
  // pose la plus récente (repli createdAt). Plage fournie par l'API (min/maxInstallDate).
  col.accessor(row => row.maxInstallDate ?? row.createdAt, {
    id: 'period',
    header: 'Période',
    cell: info => (
      <span className="text-gray-600 text-[13px]">
        {periodLabel(info.row.original.minInstallDate, info.row.original.maxInstallDate, info.row.original.createdAt)}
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
      // Facture recalée par l'OCR, en attente de déblocage DAF (pas encore de facture officielle).
      const pendingInvoice = !info.row.original.invoicePath && !!info.row.original.pendingInvoicePath;
      // Approuvé DAF AVEC facture déposée → prêt à payer (le statut brut reste 'approved').
      const readyToPay = info.getValue() === 'approved' && !!info.row.original.invoicePath;
      // Contesté : distinguer l'origine (refus DAF = attend une correction manager ; refus commercial).
      const cb = info.row.original.contestedBy;
      const label = readyToPay ? 'Prêt à payer'
        : info.getValue() === 'contested' ? (cb === 'daf' ? 'Contesté CG' : cb === 'commercial' ? 'Contesté comm.' : 'Contesté')
        : m.label;
      return (
        <span className="inline-flex items-center gap-1.5">
          <span className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full ${m.pill}`}>
            <span className={`w-1.5 h-1.5 rounded-full ${m.dot}`} />
            {label}
          </span>
          {pendingInvoice && (
            <span className="inline-flex items-center text-xs font-medium px-2 py-1 rounded-full bg-amber-50 text-amber-700" title="Facture recalée par le contrôle automatique — à débloquer par le contrôleur de gestion">
              ⚠️ facture à contrôler
            </span>
          )}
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
  // Montant payé = TTC (×1,2) si assujetti, HT seul sinon (non-assujetti 293 B). Appliquer
  // ×1,2 à tout le monde gonflait à tort le montant des non-assujettis.
  col.accessor(row => (row.vatEligible !== false ? row.total * 1.2 : row.total), {
    id: 'totalTtc',
    header: 'À payer',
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

  const [search,           setSearch]           = useState('');
  const [activeStatuses,   setActiveStatuses]    = useState<Set<string>>(new Set(ALL_STATUSES));
  const [activeCommercials, setActiveCommercials] = useState<Set<string>>(new Set());
  const [activeMonths,     setActiveMonths]      = useState<Set<string>>(new Set());   // vide = tous les mois
  // Catégories : on stocke les DÉCOCHÉES (défaut vide = tout coché).
  const [excludedCats,     setExcludedCats]      = useState<Set<string>>(new Set());
  const [sorting,          setSorting]          = useState<SortingState>([{ id: 'period', desc: true }]);

  const { data: allStatements = [], isLoading } = useQuery<Statement[]>({
    queryKey: ['statements'],
    queryFn:  statementsApi.list,
  });

  const { data: people = [] } = useQuery({
    queryKey: ['commerciaux'],
    queryFn: async () => (await getCommerciaux()).data,
  });

  const categoryOptions: FacetOption[] = useMemo(() => {
    const set = new Set<string>();
    for (const s of allStatements) for (const c of s.categories ?? []) set.add(c);
    return [...set].sort((a, b) => a.localeCompare(b, 'fr')).map(c => ({ value: c, label: c }));
  }, [allStatements]);
  const selectedCats = useMemo(
    () => new Set(categoryOptions.map(o => o.value).filter(v => !excludedCats.has(v))),
    [categoryOptions, excludedCats],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allStatements.filter(s => {
      if (q && !s.commercialName.toLowerCase().includes(q)) return false;
      // Match « au moins une catégorie cochée » ; les relevés sans catégorie restent visibles.
      const cats = s.categories ?? [];
      if (excludedCats.size && cats.length && !cats.some(c => selectedCats.has(c))) return false;
      return true;
    });
  }, [allStatements, search, excludedCats, selectedCats]);

  // Les facettes pilotent directement les filtres de colonnes TanStack.
  const columnFilters: ColumnFiltersState = useMemo(() => {
    const cf: ColumnFiltersState = [];
    if (activeStatuses.size)    cf.push({ id: 'status',       value: [...activeStatuses] });
    if (activeCommercials.size) cf.push({ id: 'commercial',   value: [...activeCommercials] });
    if (activeMonths.size)      cf.push({ id: 'closingMonth', value: [...activeMonths] });
    return cf;
  }, [activeStatuses, activeCommercials, activeMonths]);

  const table = useReactTable({
    data:    filtered,
    columns,
    state:   { sorting, columnFilters },
    onSortingChange:       setSorting,
    getCoreRowModel:       getCoreRowModel(),
    getFilteredRowModel:   getFilteredRowModel(),
    getSortedRowModel:     getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    autoResetPageIndex: false,
    initialState: { pagination: { pageSize: PAGE_SIZE } },
  });

  const statusOptions: FacetOption[] = ALL_STATUSES.map(s => ({ value: s, label: STATUS_META[s].label, dot: STATUS_META[s].dot }));
  const commercialOptions: FacetOption[] = useMemo(
    () => people.map(p => ({ value: String(p.id), label: `${p.user_name}${p.id_affiliate > 0 ? ' · affilié' : ''}` })),
    [people],
  );
  const monthOptions: FacetOption[] = useMemo(() => {
    const set = new Set<string>();
    let hasNull = false;
    for (const s of allStatements) { if (s.closingMonth) set.add(s.closingMonth); else hasNull = true; }
    const opts = [...set].sort((a, b) => b.localeCompare(a)).map(m => ({ value: m, label: monthLabel(m) }));
    if (hasNull) opts.push({ value: '', label: 'Sans mois' });
    return opts;
  }, [allStatements]);

  function onStatuses(next: Set<string>)    { setActiveStatuses(next);    table.setPageIndex(0); }
  function onCommercials(next: Set<string>) { setActiveCommercials(next); table.setPageIndex(0); }
  function onMonths(next: Set<string>)      { setActiveMonths(next);      table.setPageIndex(0); }
  function onCats(next: Set<string>) {
    setExcludedCats(new Set(categoryOptions.map(o => o.value).filter(v => !next.has(v))));
    table.setPageIndex(0);
  }

  const rows         = table.getRowModel().rows;
  const filteredRows = table.getFilteredRowModel().rows;
  const { pageIndex, pageSize } = table.getState().pagination;
  const totalRows  = filteredRows.length;
  const totalPages = table.getPageCount();
  const totalHt      = filteredRows.reduce((s, r) => s + r.original.total, 0);
  // Total à payer = somme des montants payables PAR relevé (TTC si assujetti, HT sinon),
  // pas totalHt × 1,2 — sinon le grand total est faux dès qu'il y a un non-assujetti.
  const totalPayable = filteredRows.reduce((s, r) => s + (r.original.vatEligible !== false ? r.original.total * 1.2 : r.original.total), 0);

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

          <FacetedFilter label="Commercial" options={commercialOptions} selected={activeCommercials} onChange={onCommercials} searchable />
          {monthOptions.length > 0 && (
            <FacetedFilter label="Mois" options={monthOptions} selected={activeMonths} onChange={onMonths} />
          )}
          <FacetedFilter label="État" options={statusOptions} selected={activeStatuses} onChange={onStatuses} />
          {categoryOptions.length > 0 && (
            <FacetedFilter label="Catégorie" options={categoryOptions} selected={selectedCats} onChange={onCats} searchable={categoryOptions.length > 8} />
          )}

          <div className="flex-1" />
          <GenerateMenu />
        </div>

        {/* Summary */}
        {!isLoading && (
          <div className="flex items-center gap-3 text-[13px] text-gray-400">
            <span className="font-medium text-gray-600">{totalRows} relevé{totalRows > 1 ? 's' : ''}</span>
            <span className="text-gray-200">·</span>
            <span>Total HT <span className="font-medium text-gray-700">{fmt(totalHt)}</span></span>
            <span className="text-gray-200">·</span>
            <span>Total à payer <span className="font-medium text-gray-700">{fmt(totalPayable)}</span></span>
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
