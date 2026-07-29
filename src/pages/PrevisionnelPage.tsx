import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { commercialApi, type PreviewResponse, type PreviewItem } from '../api/commercial';

function fmt(n: number) {
  return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
}
function fmtDate(s: string) {
  return new Date(s).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
}
function monthLabel(m: string) {
  const [y, mo] = m.split('-').map(Number);
  return new Date(Date.UTC(y, mo - 1, 1)).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
}
// Date d'éligibilité : pose (PV/PAC) ou accord mairie / acompte (ITE).
function dateLabel(kind: PreviewItem['installDateKind']) {
  return kind === 'mairie' ? 'Accord mairie' : kind === 'acompte' ? 'Acompte' : 'Pose';
}

type Group = { month: string; items: PreviewItem[]; total: number };

export function PrevisionnelPage({ token }: { token: string }) {
  const { data, isLoading, isError } = useQuery<PreviewResponse>({
    queryKey: ['commercial-preview', token],
    queryFn:  () => commercialApi.preview(token),
  });

  const nowMonth = new Date().toISOString().slice(0, 7);

  // Regroupement par mois de commissionnement (installDate). '' = date à confirmer (fin de liste).
  const groups = useMemo<Group[]>(() => {
    const map = new Map<string, Group>();
    for (const it of data?.items ?? []) {
      const m = it.installDate ? it.installDate.slice(0, 7) : '';
      const g = map.get(m) ?? { month: m, items: [], total: 0 };
      g.items.push(it); g.total += it.amount;
      map.set(m, g);
    }
    // Mois datés du plus ancien (prochaine paie) au plus récent ; « sans date » à la fin.
    return [...map.values()].sort((a, b) =>
      a.month === '' ? 1 : b.month === '' ? -1 : a.month.localeCompare(b.month));
  }, [data]);

  return (
    <div className="p-8 min-h-screen bg-gray-50/50">
      <div className="max-w-3xl mx-auto space-y-5">

        <div>
          <h1 className="text-xl font-semibold text-gray-900 tracking-tight">Commissions à venir</h1>
          <p className="text-sm text-gray-500 mt-0.5">Éligibles à ce jour, pas encore validées ni payées</p>
        </div>

        {/* Cadre « sous réserve » — non ambigu : ce n'est pas un relevé validé. */}
        <div className="flex gap-3 items-start px-4 py-3 rounded-xl bg-amber-50 border border-amber-100 text-amber-800">
          <span className="text-lg leading-none mt-0.5">ⓘ</span>
          <p className="text-[13px] leading-relaxed">
            <span className="font-semibold">Estimation sous réserve de validation.</span> Ces commissions
            sont éligibles mais pas encore validées par le contrôle de gestion : les montants peuvent
            être ajustés et n'ont pas de valeur définitive tant que le relevé n'est pas émis.
          </p>
        </div>

        {isLoading && <div className="text-sm text-gray-400 py-10 text-center">Calcul en cours…</div>}
        {isError && <div className="text-sm text-red-500 py-10 text-center">Impossible de charger le prévisionnel.</div>}

        {data && !isLoading && (
          <>
            {/* Total prévisionnel */}
            <div className="flex items-baseline justify-between px-5 py-4 rounded-xl bg-white ring-1 ring-gray-100 shadow-sm">
              <div>
                <div className="text-xs uppercase tracking-wide text-gray-400">Total à venir (HT)</div>
                <div className="text-[13px] text-gray-500 mt-0.5">
                  {data.items.length} commission{data.items.length > 1 ? 's' : ''} sur {groups.length} mois
                </div>
              </div>
              <div className="text-2xl font-semibold text-gray-900 tabular-nums">{fmt(data.total)}</div>
            </div>

            {data.items.length === 0 ? (
              <div className="text-sm text-gray-400 py-12 text-center bg-white rounded-xl ring-1 ring-gray-100">
                Aucune commission à venir pour l'instant.
              </div>
            ) : (
              groups.map(g => (
                <div key={g.month || 'nodate'} className="bg-white rounded-xl ring-1 ring-gray-100 shadow-sm overflow-hidden">
                  {/* En-tête de mois : sous-total + statut (en cours / à payer) */}
                  <div className="flex items-baseline justify-between px-5 py-3 bg-gray-50/70 border-b border-gray-100">
                    <div className="flex items-baseline gap-2">
                      <span className="text-sm font-semibold text-gray-800 capitalize">
                        {g.month ? monthLabel(g.month) : 'Date à confirmer'}
                      </span>
                      {g.month && (
                        <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${
                          g.month === nowMonth ? 'bg-blue-50 text-blue-600' : 'bg-amber-50 text-amber-700'}`}>
                          {g.month === nowMonth ? 'en cours' : 'à payer'}
                        </span>
                      )}
                    </div>
                    <span className="text-sm font-semibold text-gray-700 tabular-nums">{fmt(g.total)}</span>
                  </div>

                  <div className="divide-y divide-gray-50">
                    {g.items.map((it, i) => (
                      <div key={it.dealProjectId ?? i} className="flex items-center justify-between gap-4 px-5 py-3">
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-gray-800 truncate">{it.label}</div>
                          <div className="text-[12px] text-gray-400 mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5">
                            {it.dealProjectId != null && <span>Devis #{it.dealProjectId}</span>}
                            {it.installDate && <span>· {dateLabel(it.installDateKind)} {fmtDate(it.installDate)}</span>}
                            {it.categories && it.categories.length > 0 && <span>· {it.categories.join(', ')}</span>}
                          </div>
                        </div>
                        <div className="text-sm font-semibold text-gray-900 tabular-nums shrink-0">{fmt(it.amount)}</div>
                      </div>
                    ))}
                  </div>
                </div>
              ))
            )}
          </>
        )}
      </div>
    </div>
  );
}
