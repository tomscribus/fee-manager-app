import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { commercialApi } from '../api/commercial';
import type { Statement } from '../api/statements';

const TOKEN_KEY = 'commercial_token';
const DEV_MODE  = import.meta.env.VITE_DEV_COMMERCIAL === 'true';

const STATUS_LABELS: Record<string, string> = {
  draft:     'Brouillon',
  submitted: 'Soumis',
  validated: 'Validé',
  paid:      'Payé',
};

const STATUS_COLORS: Record<string, string> = {
  draft:     'bg-gray-100 text-gray-500',
  submitted: 'bg-blue-50 text-blue-600',
  validated: 'bg-amber-50 text-amber-700',
  paid:      'bg-green-50 text-green-700',
};

function fmt(n: number) {
  return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(n);
}

function fmtDate(s: string) {
  return new Date(s).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
}

function LoginForm({ onLogin }: { onLogin: (token: string) => void }) {
  const [input, setInput] = useState('');

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50">
      <div className="bg-white rounded-2xl shadow-sm ring-1 ring-gray-100 p-8 w-full max-w-md">
        <h1 className="text-xl font-bold text-gray-900 mb-1">Mon espace</h1>
        <p className="text-sm text-gray-400 mb-6">Collez votre token d'authentification pour accéder à votre espace.</p>
        <textarea
          value={input}
          onChange={e => setInput(e.target.value)}
          placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
          rows={4}
          className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm font-mono focus:outline-none focus:border-blue-400 bg-gray-50 focus:bg-white transition-colors resize-none mb-4"
        />
        <button
          onClick={() => { if (input.trim()) onLogin(input.trim()); }}
          disabled={!input.trim()}
          className="w-full bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-sm font-medium px-4 py-2.5 rounded-xl transition-colors"
        >
          Accéder à mon espace
        </button>
      </div>
    </div>
  );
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
            {isCurrent ? 'Statement en cours' : `Statement #${String(statement.id).padStart(4, '0')}`}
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

export function MonEspacePage() {
  const [token, setToken] = useState<string>(() => DEV_MODE ? 'dev' : (localStorage.getItem(TOKEN_KEY) ?? ''));

  const { data: me, isError: authError, isLoading: meLoading } = useQuery({
    queryKey: ['commercial-me', token],
    queryFn:  () => commercialApi.me(token),
    enabled:  !!token,
    retry:    false,
  });

  const { data: current, isLoading: currentLoading } = useQuery<Statement>({
    queryKey: ['commercial-current', token],
    queryFn:  () => commercialApi.current(token),
    enabled:  !!me,
    retry:    false,
    staleTime: 0,
  });

  const { data: allStatements = [], isLoading: listLoading } = useQuery<Statement[]>({
    queryKey: ['commercial-statements', token],
    queryFn:  () => commercialApi.statements(token),
    enabled:  !!me,
    retry:    false,
  });

  function handleLogin(t: string) {
    localStorage.setItem(TOKEN_KEY, t);
    setToken(t);
  }

  if (!token || (authError && !me)) return <LoginForm onLogin={handleLogin} />;

  if (meLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-sm text-gray-400">Vérification du token…</div>
      </div>
    );
  }

  const historical = allStatements.filter(s => s.status !== 'draft' && s.status !== 'submitted');
  const isLoading  = currentLoading || listLoading;

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between">
        <span className="text-sm font-bold text-gray-800">Mon espace</span>
        {me && <span className="text-xs text-gray-400">{me.name}</span>}
      </header>

      <div className="max-w-2xl mx-auto p-8 space-y-6">
        {isLoading && (
          <div className="bg-white rounded-2xl border border-gray-100 p-12 text-center text-gray-300 text-sm">
            Chargement…
          </div>
        )}

        {!isLoading && (
          <>
            {/* Statement en cours */}
            <div className="bg-white rounded-2xl shadow-sm ring-1 ring-gray-100 overflow-hidden">
              <div className="px-5 py-3.5 border-b border-gray-100">
                <h2 className="text-xs font-semibold text-gray-500 uppercase tracking-wide">En cours</h2>
              </div>
              {current ? (
                <StatementRow statement={current} href="/mon-espace/statements/current" isCurrent />
              ) : (
                <p className="px-5 py-8 text-center text-sm text-gray-400">Aucun statement actif.</p>
              )}
            </div>

            {/* Historique */}
            <div className="bg-white rounded-2xl shadow-sm ring-1 ring-gray-100 overflow-hidden">
              <div className="px-5 py-3.5 border-b border-gray-100">
                <h2 className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Historique</h2>
              </div>
              {historical.length === 0 ? (
                <p className="px-5 py-8 text-center text-sm text-gray-400">Aucun statement validé.</p>
              ) : (
                <div className="divide-y divide-gray-50">
                  {historical.map(s => (
                    <StatementRow key={s.id} statement={s} href={`/mon-espace/statements/${s.id}`} />
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
