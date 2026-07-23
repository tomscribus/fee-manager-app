import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { commercialApi } from '../api/commercial';
import type { Statement } from '../api/statements';

const STATUS_LABELS: Record<string, string> = {
  generated: 'À valider',
  validated: 'À accepter',
  accepted:  'Accepté',
  paid:      'Payé',
};

const STATUS_COLORS: Record<string, string> = {
  generated: 'bg-gray-100 text-gray-500',
  validated: 'bg-amber-50 text-amber-700',
  accepted:  'bg-blue-50 text-blue-600',
  paid:      'bg-green-50 text-green-700',
};

function fmt(n: number) {
  return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
}

function fmtDate(s: string) {
  return new Date(s).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
}


function StatementRow({ statement, href, isCurrent }: { statement: Statement; href: string; isCurrent?: boolean }) {
  const navigate = useNavigate();
  return (
    <div
      onClick={() => navigate(href)}
      className="flex items-center justify-between px-5 py-4 hover:bg-gray-50 cursor-pointer transition-colors group"
    >
      <div className="flex items-center gap-4">
        <div>
          <p className="text-sm font-semibold text-gray-800 group-hover:text-blue-600 transition-colors">
            {isCurrent ? 'Relevé en cours' : `Relevé #${String(statement.id).padStart(4, '0')}`}
          </p>
          <p className="text-xs text-gray-400 mt-0.5">{fmtDate(statement.createdAt)}</p>
        </div>
      </div>
      <div className="flex items-center gap-4">
        <span className="text-sm font-semibold text-gray-700 tabular-nums">{fmt(statement.total)}</span>
        <span className={`text-xs font-medium px-2.5 py-1 rounded-full ${STATUS_COLORS[statement.status]}`}>
          {STATUS_LABELS[statement.status]}
        </span>
        <svg className="w-4 h-4 text-gray-300 group-hover:text-blue-400 transition-colors" viewBox="0 0 20 20" fill="currentColor">
          <path fillRule="evenodd" d="M7.293 14.707a1 1 0 010-1.414L10.586 10 7.293 6.707a1 1 0 011.414-1.414l4 4a1 1 0 010 1.414l-4 4a1 1 0 01-1.414 0z" clipRule="evenodd" />
        </svg>
      </div>
    </div>
  );
}

export function MonEspacePage({ token }: { token: string }) {
  const { data: current, isLoading: currentLoading } = useQuery<Statement | null>({
    queryKey: ['commercial-current', token],
    queryFn:  () => commercialApi.current(token),
    enabled:  !!token,
    retry:    false,
    staleTime: 0,
  });

  const { data: allStatements = [], isLoading: listLoading } = useQuery<Statement[]>({
    queryKey: ['commercial-statements', token],
    queryFn:  () => commercialApi.statements(token),
    enabled:  !!token,
    retry:    false,
  });

  // Le commercial ne voit jamais les relevés à valider (generated, admin-only) ; « en cours » =
  // le validé/accepté courant, « historique » = les relevés payés.
  const historical = allStatements.filter(s => s.status === 'paid');
  const isLoading  = currentLoading || listLoading;

  return (
    <div className="max-w-2xl mx-auto p-8 space-y-6">
      {isLoading && (
        <div className="bg-white rounded-2xl border border-gray-100 p-12 text-center text-gray-300 text-sm">
          Chargement…
        </div>
      )}

      {!isLoading && (
        <>
          <div className="bg-white rounded-2xl shadow-sm ring-1 ring-gray-100 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-gray-100">
              <h2 className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Relevé en cours</h2>
            </div>
            {current ? (
              <StatementRow statement={current} href="/statements/current" isCurrent />
            ) : (
              <p className="px-5 py-8 text-center text-sm text-gray-400">Aucun relevé actif.</p>
            )}
          </div>

          <div className="bg-white rounded-2xl shadow-sm ring-1 ring-gray-100 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-gray-100">
              <h2 className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Historique</h2>
            </div>
            {historical.length === 0 ? (
              <p className="px-5 py-8 text-center text-sm text-gray-400">Aucun relevé validé.</p>
            ) : (
              <div className="divide-y divide-gray-50">
                {historical.map(s => (
                  <StatementRow key={s.id} statement={s} href={`/statements/${s.id}`} />
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
