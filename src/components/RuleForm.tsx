import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ConditionList } from './ConditionList';
import { ConclusionForm } from './ConclusionForm';
import { ConditionType, ConclusionType, type Condition, type Conclusion, type CreateRulePayload } from '../api/types';
import { getRules } from '../api/rules';

type ConditionWithId = Condition & { id: string };
type RuleStub = { id: number; name: string };

type Props = {
  initialValues?: Partial<CreateRulePayload & { id: number; enabled: boolean }>;
  onSubmit: (payload: CreateRulePayload) => void;
  onBack: () => void;
  isEdit: boolean;
  isPending: boolean;
  error: Error | null;
};

export function RuleForm({ initialValues, onSubmit, onBack, isEdit, isPending, error }: Props) {
  const [name, setName]           = useState(initialValues?.name ?? '');
  const [enabled, setEnabled]     = useState(initialValues?.enabled ?? true);
  const [parentRuleId, setParentRuleId]       = useState<number | null>(initialValues?.parentRuleId ?? null);
  const [conclusionMode, setConclusionMode]   = useState<'replace' | 'add' | 'multiply' | 'divide'>(initialValues?.conclusionMode ?? 'replace');
  const [conditions, setConditions] = useState<ConditionWithId[]>(
    initialValues?.conditions?.map(c => ({ ...c, id: crypto.randomUUID(), dataSourceId: c.dataSourceId ?? 0 })) ?? [{
      id:              crypto.randomUUID(),
      type:            ConditionType.FieldGte,
      params:          { field: '', value: '' },
      dataSourceId:    0,
      logicalOperator: 'and',
    }],
  );
  const [conclusion, setConclusion] = useState<Conclusion>(
    initialValues?.conclusion ?? { params: { kind: ConclusionType.Fixed, amount: 0 } },
  );

  const { data: allRules = [] } = useQuery<RuleStub[]>({
    queryKey: ['rules'],
    queryFn: getRules,
    select: (rules) => rules.filter((r: RuleStub) => r.id !== initialValues?.id),
  });

  function handleSubmit() {
    onSubmit({
      name,
      enabled,
      parentRuleId:   parentRuleId ?? undefined,
      conclusionMode: parentRuleId ? conclusionMode : undefined,
      conditions: conditions.map(({ id: _id, ...c }) => ({
        ...c,
        params: {
          ...c.params,
          value: c.params.value !== '' ? c.params.value : undefined,
        },
      })),
      conclusion,
    });
  }

  const canSave = name.trim().length > 0
    && conditions.length > 0
    && conditions.every(c => c.dataSourceId > 0)
    && !isPending;

  return (
    <div className="flex flex-col min-h-full">
      {/* Sticky header */}
      <div className="sticky top-0 z-10 bg-white border-b border-gray-200 px-8 py-3 flex items-center gap-4">
        <button
          onClick={onBack}
          className="text-gray-400 hover:text-gray-700 transition-colors text-sm shrink-0"
        >
          ←
        </button>
        <div className="h-5 w-px bg-gray-200 shrink-0" />

        <input
          value={name}
          onChange={e => setName(e.target.value)}
          placeholder="Nom de la règle"
          className="flex-1 text-base font-semibold text-gray-800 bg-transparent border-0 focus:outline-none placeholder:font-normal placeholder:text-gray-300 min-w-0"
        />

        <div className="flex items-center gap-2 shrink-0">
          <span className="text-xs text-gray-400">{enabled ? 'Active' : 'Inactive'}</span>
          <button
            onClick={() => setEnabled(!enabled)}
            className={`relative inline-flex h-5 w-9 rounded-full border-2 border-transparent transition-colors ${enabled ? 'bg-blue-500' : 'bg-gray-200'}`}
          >
            <span className={`inline-block h-4 w-4 rounded-full bg-white shadow transform transition-transform ${enabled ? 'translate-x-4' : 'translate-x-0'}`} />
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {error && <span className="text-xs text-red-500 max-w-48 truncate">{error.message}</span>}
          <button
            onClick={handleSubmit}
            disabled={!canSave}
            className="bg-blue-500 hover:bg-blue-600 disabled:opacity-40 text-white px-5 py-2 rounded-lg text-sm font-medium transition-colors"
          >
            {isPending ? 'Enregistrement…' : isEdit ? 'Enregistrer' : 'Créer la règle'}
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="px-8 py-8 space-y-8 max-w-3xl w-full">

        {/* Rule type + parent */}
        <section>
          <div className="mb-3">
            <h2 className="text-xs font-semibold text-gray-400 uppercase tracking-widest">Type de règle</h2>
            <p className="text-xs text-gray-400 mt-0.5">
              {!parentRuleId && conclusionMode === 'replace'  && "Règle de base indépendante. Sa commission s'ajoute au total."}
              {!parentRuleId && conclusionMode === 'multiply' && "Modificateur global — multiplie le total de l'item par sa valeur, après les règles de base."}
              {!parentRuleId && conclusionMode === 'divide'   && "Modificateur global — divise le total de l'item par sa valeur, après les règles de base."}
              {!parentRuleId && conclusionMode === 'add'      && "Modificateur global — ajoute sa valeur au total de l'item, après les règles de base."}
              {parentRuleId  && conclusionMode === 'replace'  && "S'active si la règle parente est satisfaite, et la remplace si les deux matchent."}
              {parentRuleId  && conclusionMode === 'add'      && "S'active si la règle parente est satisfaite, et s'empile sur elle."}
            </p>
          </div>
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm divide-y divide-gray-100">
            {/* Mode selector */}
            <div className="px-4 py-3 flex items-center gap-2 flex-wrap">
              <span className="text-xs text-gray-500 mr-2">Mode :</span>
              {(parentRuleId ? [
                { value: 'replace'  as const, label: 'Remplacer',    color: 'blue'   },
                { value: 'add'      as const, label: '+ Ajouter',    color: 'green'  },
              ] : [
                { value: 'replace'  as const, label: 'Base',          color: 'blue'   },
                { value: 'multiply' as const, label: '× Multiplier',  color: 'purple' },
                { value: 'divide'   as const, label: '÷ Diviser',     color: 'amber'  },
                { value: 'add'      as const, label: '+ Ajouter',     color: 'green'  },
              ]).map(({ value, label, color }) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setConclusionMode(value)}
                  className={`text-xs px-3 py-1 rounded-full border transition-colors ${
                    conclusionMode === value
                      ? `bg-${color}-50 border-${color}-300 text-${color}-700 font-medium`
                      : 'border-gray-200 text-gray-400 hover:border-gray-300'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            {/* Parent selector — only for base/child rules (replace or add without modifier semantics) */}
            {(conclusionMode === 'replace' || conclusionMode === 'add') && (
              <select
                value={parentRuleId ?? ''}
                onChange={e => setParentRuleId(e.target.value ? Number(e.target.value) : null)}
                className="w-full text-sm text-gray-700 bg-transparent border-0 focus:outline-none px-4 py-3"
              >
                <option value="">— Aucune règle parente —</option>
                {allRules.map(r => (
                  <option key={r.id} value={r.id}>{r.name}</option>
                ))}
              </select>
            )}
          </div>
        </section>

        {/* Conditions */}
        <section>
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-xs font-semibold text-gray-400 uppercase tracking-widest">Conditions</h2>
              <p className="text-xs text-gray-400 mt-0.5">
                {parentRuleId
                  ? 'Conditions supplémentaires à satisfaire (en plus de la règle parente).'
                  : 'La règle s\'applique si toutes les conditions sont vraies.'}
              </p>
            </div>
          </div>
          <ConditionList conditions={conditions} onChange={setConditions} />
        </section>

        {/* Conclusion */}
        <section>
          <div className="mb-3">
            <h2 className="text-xs font-semibold text-gray-400 uppercase tracking-widest">Conclusion</h2>
            <p className="text-xs text-gray-400 mt-0.5">Commission calculée si la règle est déclenchée.</p>
          </div>
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
            <ConclusionForm conclusion={conclusion} onChange={setConclusion} />
          </div>
        </section>

      </div>
    </div>
  );
}
