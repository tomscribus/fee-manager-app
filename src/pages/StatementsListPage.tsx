import { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { statementsApi, type Statement, type StatementStatus } from '../api/statements';

const STATUS_LABELS: Record<StatementStatus, string> = {
  draft:     'Brouillon',
  submitted: 'Soumis',
  validated: 'Validé',
  paid:      'Payé',
};

const STATUS_COLORS: Record<StatementStatus, string> = {
  draft:     'bg-gray-100 text-gray-500',
  submitted: 'bg-blue-50 text-blue-600',
  validated: 'bg-amber-50 text-amber-600',
  paid:      'bg-green-50 text-green-700',
};

function fmt(n: number) {
  return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(n);
}

function fmtDate(s: string) {
  return new Date(s).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
}

type CommercialGroup = {
  commercialId:   number;
  commercialName: string;
  statements:     Statement[];
};

const PAGE_SIZE = 10;

export function StatementsListPage() {
  const navigate = useNavigate();
  const [page, setPage] = useState(0);

  const { data: allStatements = [], isLoading } = useQuery<Statement[]>({
    queryKey: ['statements'],
    queryFn:  statementsApi.list,
  });

  const groups: CommercialGroup[] = useMemo(() => {
    const visible = allStatements.filter(s => s.status !== 'draft');
    const map = new Map<number, CommercialGroup>();
    for (const s of visible) {
      if (!map.has(s.commercialId)) {
        map.set(s.commercialId, { commercialId: s.commercialId, commercialName: s.commercialName, statements: [] });
      }
      map.get(s.commercialId)!.statements.push(s);
    }
    for (const g of map.values()) {
      g.statements.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }
    return Array.from(map.values()).sort((a, b) => a.commercialName.localeCompare(b.commercialName));
  }, [allStatements]);

  const totalPages  = Math.max(1, Math.ceil(groups.length / PAGE_SIZE));
  const pageGroups  = groups.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);

  if (isLoading) {
    return (
      <div className="p-8">
        <div className="max-w-4xl mx-auto bg-white rounded-2xl border border-gray-100 p-16 text-center text-gray-300 text-sm">
          Chargement…
        </div>
      </div>
    );
  }

  return (
    <div className="p-8">
      <div className="max-w-4xl mx-auto">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-gray-900">Statements</h1>
          <p className="text-sm text-gray-400 mt-0.5">
            Statements soumis par les commerciaux, en attente de validation ou de paiement.
          </p>
        </div>

        {groups.length === 0 ? (
          <div className="bg-white rounded-2xl border border-gray-100 p-16 text-center text-gray-400 text-sm">
            Aucun statement soumis pour l'instant.
          </div>
        ) : (
          <div className="space-y-4">
            {pageGroups.map(group => (
              <div key={group.commercialId} className="bg-white rounded-2xl shadow-sm ring-1 ring-gray-100 overflow-hidden">
                <div className="px-5 py-3.5 border-b border-gray-100">
                  <span className="text-sm font-semibold text-gray-800">{group.commercialName}</span>
                </div>
                <table className="w-full text-sm border-collapse">
                  <tbody>
                    {group.statements.map(s => (
                      <tr
                        key={s.id}
                        onClick={() => navigate(`/statements/${s.id}`)}
                        className="border-b border-gray-50 last:border-0 hover:bg-gray-50/60 transition-colors cursor-pointer"
                      >
                        <td className="px-5 py-3.5 text-gray-500">{fmtDate(s.createdAt)}</td>
                        <td className="px-5 py-3.5">
                          <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${STATUS_COLORS[s.status]}`}>
                            {STATUS_LABELS[s.status]}
                          </span>
                        </td>
                        <td className="px-5 py-3.5 text-right font-semibold tabular-nums text-gray-900">
                          {fmt(s.total)}
                        </td>
                        <td className="px-5 py-3.5 text-right text-gray-300 text-xs">→</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}

            {totalPages > 1 && (
              <div className="flex items-center justify-between px-1 py-2">
                <span className="text-xs text-gray-400">
                  {page * PAGE_SIZE + 1}–{Math.min((page + 1) * PAGE_SIZE, groups.length)} sur {groups.length} commerciaux
                </span>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => setPage(p => p - 1)}
                    disabled={page === 0}
                    className="px-3 py-1.5 text-xs font-medium rounded-lg text-gray-500 hover:bg-white disabled:opacity-30 disabled:cursor-default transition-colors"
                  >
                    ← Préc.
                  </button>
                  <button
                    onClick={() => setPage(p => p + 1)}
                    disabled={page >= totalPages - 1}
                    className="px-3 py-1.5 text-xs font-medium rounded-lg text-gray-500 hover:bg-white disabled:opacity-30 disabled:cursor-default transition-colors"
                  >
                    Suiv. →
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
