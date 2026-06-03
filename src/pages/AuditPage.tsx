import { useQuery } from '@tanstack/react-query';
import { getAudit, type AuditEntry } from '../api/audit';

const METHOD_STYLE: Record<string, string> = {
  POST:   'bg-emerald-50 text-emerald-700',
  PUT:    'bg-amber-50 text-amber-700',
  PATCH:  'bg-amber-50 text-amber-700',
  DELETE: 'bg-red-50 text-red-700',
};

function fmtDate(s: string) {
  // stored as "YYYY-MM-DD HH:MM:SS" (UTC) → show locale
  return new Date(s.replace(' ', 'T') + 'Z').toLocaleString('fr-FR', {
    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  });
}

function Payload({ value }: { value: unknown }) {
  if (value == null) return <span className="text-gray-300">—</span>;
  const full = JSON.stringify(value, null, 2);
  const oneLine = JSON.stringify(value);
  return (
    <details className="group">
      <summary className="cursor-pointer list-none font-mono text-[11px] text-gray-500">
        <span className="group-open:hidden inline-block max-w-[320px] truncate align-bottom">{oneLine}</span>
        <span className="hidden group-open:inline text-blue-500">▾ masquer</span>
      </summary>
      <pre className="hidden group-open:block font-mono text-[11px] text-gray-600 whitespace-pre-wrap bg-gray-50 rounded p-2 mt-0.5">{full}</pre>
    </details>
  );
}

export function AuditPage() {
  const { data: entries = [], isLoading } = useQuery<AuditEntry[]>({
    queryKey: ['audit'],
    queryFn:  getAudit,
  });

  return (
    <div className="p-8 min-h-screen bg-gray-50/50">
      <div className="max-w-6xl mx-auto space-y-5">
        <div>
          <h1 className="text-xl font-semibold text-gray-900 tracking-tight">Audit</h1>
          <p className="text-xs text-gray-400 mt-0.5">Actions de modification (200 plus récentes). Clique un payload pour le détail complet.</p>
        </div>

        <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
          {isLoading ? (
            <div className="py-20 text-center"><div className="inline-block w-5 h-5 border-2 border-gray-200 border-t-gray-400 rounded-full animate-spin" /></div>
          ) : entries.length === 0 ? (
            <div className="py-20 text-center text-sm text-gray-400">Aucune action enregistrée.</div>
          ) : (
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-gray-100 text-left text-[11px] font-semibold uppercase tracking-wider text-gray-400 bg-gray-50/70">
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Acteur</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Cible</th>
                  <th className="px-4 py-3">Statut</th>
                  <th className="px-4 py-3">Payload</th>
                </tr>
              </thead>
              <tbody>
                {entries.map(e => (
                  <tr key={e.id} className="border-b border-gray-50 align-top">
                    <td className="px-4 py-3 text-gray-500 text-[13px] whitespace-nowrap tabular-nums">{fmtDate(e.createdAt)}</td>
                    <td className="px-4 py-3">
                      <span className="font-medium text-gray-800">{e.actorName}</span>
                      <span className="ml-1.5 text-[11px] text-gray-400">{e.actorRole}</span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-block text-[11px] font-semibold px-1.5 py-0.5 rounded ${METHOD_STYLE[e.method] ?? 'bg-gray-100 text-gray-600'}`}>{e.method}</span>
                    </td>
                    <td className="px-4 py-3 text-gray-700 text-[13px]">
                      {e.entityType ?? '—'}
                      {e.entityId != null && <span className="text-gray-400"> #{e.entityId}</span>}
                      <span className="ml-2 font-mono text-[11px] text-gray-400">{e.path}</span>
                    </td>
                    <td className="px-4 py-3 tabular-nums text-[13px] text-gray-500">{e.status}</td>
                    <td className="px-4 py-3"><Payload value={e.payload} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
