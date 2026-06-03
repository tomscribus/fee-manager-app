import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ConditionList } from './ConditionList';
import { ConclusionForm } from './ConclusionForm';
import { getRuleSets } from '../api/rule-sets';
import { ConditionType, ConclusionType, type Condition, type Conclusion, type CreateRulePayload, type ConditionMode, type RuleSet } from '../api/types';

type ConditionWithId = Condition & { id: string };

type Props = {
  initialValues?: Partial<CreateRulePayload & { id: number; enabled: boolean }>;
  defaultRuleSetId?: number;
  onSubmit: (payload: CreateRulePayload) => void;
  onBack: () => void;
  isEdit: boolean;
  isPending: boolean;
  error: Error | null;
};

export function RuleForm({ initialValues, defaultRuleSetId, onSubmit, onBack, isEdit, isPending, error }: Props) {
  const [name, setName]               = useState(initialValues?.name ?? '');
  const [enabled, setEnabled]         = useState(initialValues?.enabled ?? true);
  const [conditionMode, setConditionMode] = useState<ConditionMode>(initialValues?.conditionMode ?? 'each_any_line');

  const ruleSetId = initialValues?.ruleSetId ?? defaultRuleSetId;

  // A rule's conditions are scoped to its parent set's data source.
  const { data: ruleSets = [] } = useQuery<RuleSet[]>({ queryKey: ['rule-sets'], queryFn: getRuleSets });
  const dataSourceId = ruleSets.find(rs => rs.id === ruleSetId)?.dataSourceId ?? null;

  const [conditions, setConditions] = useState<ConditionWithId[]>(
    initialValues?.conditions?.map(c => ({ ...c, id: crypto.randomUUID(), dataSourceId: c.dataSourceId ?? 0 })) ?? [{
      id:           crypto.randomUUID(),
      type:         ConditionType.FieldGte,
      params:       { field: '', value: '' },
      dataSourceId: 0,
    }],
  );
  const [conclusion, setConclusion] = useState<Conclusion>(
    initialValues?.conclusion ?? { params: { kind: ConclusionType.Fixed, amount: 0 } },
  );

  function handleSubmit() {
    if (!ruleSetId) return;
    onSubmit({
      name,
      enabled,
      ruleSetId,
      conditionMode,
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
    && !!ruleSetId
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

        {/* Conditions */}
        <section>
          <div className="mb-3">
            <h2 className="text-xs font-semibold text-gray-400 uppercase tracking-widest">Conditions</h2>
          </div>
          <ConditionList conditions={conditions} onChange={setConditions} dataSourceId={dataSourceId} />

          <div className="mt-4 flex items-center gap-3">
            <button
              type="button"
              role="switch"
              aria-checked={conditionMode === 'all_same_line'}
              onClick={() => setConditionMode(conditionMode === 'all_same_line' ? 'each_any_line' : 'all_same_line')}
              className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                conditionMode === 'all_same_line' ? 'bg-blue-500' : 'bg-gray-200'
              }`}
            >
              <span className={`inline-block h-4 w-4 translate-y-0.5 rounded-full bg-white shadow transition-transform duration-200 ${
                conditionMode === 'all_same_line' ? 'translate-x-4' : 'translate-x-0.5'
              }`} />
            </button>
            <span className="text-sm text-gray-600">
              Même ligne
            </span>
            <span className="text-xs text-gray-400">
              {conditionMode === 'all_same_line'
                ? 'Toutes les conditions sur la même ligne du devis'
                : 'Chaque condition peut matcher une ligne différente'}
            </span>
          </div>
        </section>

        {/* Conclusion */}
        <section>
          <div className="mb-3">
            <h2 className="text-xs font-semibold text-gray-400 uppercase tracking-widest">Conclusion</h2>
            <p className="text-xs text-gray-400 mt-0.5">Commission calculée si la règle est déclenchée.</p>
          </div>
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
            <ConclusionForm conclusion={conclusion} onChange={setConclusion} dataSourceId={dataSourceId} />
          </div>
        </section>

      </div>
    </div>
  );
}
