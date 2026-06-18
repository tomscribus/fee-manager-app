import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ConditionList } from '../components/ConditionList';
import { getRuleSets, createRuleSet, updateRuleSet, deleteRuleSet } from '../api/rule-sets';
import { getRules } from '../api/rules';
import { getDataSources, type DataSource } from '../api/datasources';
import { ConditionType, type RuleSet, type Condition, type CreateRuleSetPayload } from '../api/types';

function DataSourceSelect({ value, onChange, dataSources }: {
  value: number | null;
  onChange: (id: number | null) => void;
  dataSources: DataSource[];
}) {
  return (
    <select
      value={value ?? ''}
      onChange={e => onChange(e.target.value ? Number(e.target.value) : null)}
      className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:border-blue-400"
    >
      <option value="">— Aucune (set inactif au calcul) —</option>
      {dataSources.map(ds => <option key={ds.id} value={ds.id}>{ds.name}</option>)}
    </select>
  );
}

type ConditionWithId = Condition & { id: string };
type RuleStub = { id: number; ruleSetId: number };

function newCondition(): ConditionWithId {
  return {
    id:           crypto.randomUUID(),
    type:         ConditionType.FieldEq,
    params:       { field: '', value: '' },
    dataSourceId: 0,
  };
}

function RuleSetCard({ ruleSet, ruleCount, dataSources }: { ruleSet: RuleSet; ruleCount: number; dataSources: DataSource[] }) {
  const queryClient = useQueryClient();
  const [expanded, setExpanded] = useState(false);
  const [name, setName]         = useState(ruleSet.name);
  const [dataSourceId, setDataSourceId] = useState<number | null>(ruleSet.dataSourceId);
  const [conditions, setConditions] = useState<ConditionWithId[]>(
    ruleSet.conditions.length > 0
      ? ruleSet.conditions.map(c => ({ ...c, id: crypto.randomUUID() }))
      : [newCondition()],
  );

  const update = useMutation({
    mutationFn: (payload: Partial<CreateRuleSetPayload>) => updateRuleSet(ruleSet.id, payload),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['rule-sets'] }),
  });

  const remove = useMutation({
    mutationFn: () => deleteRuleSet(ruleSet.id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['rule-sets'] }),
  });

  function handleSave() {
    update.mutate({
      name,
      dataSourceId,
      conditions: conditions.map(({ id: _id, ...c }) => c),
    });
    setExpanded(false);
  }

  function handleToggle() {
    update.mutate({ enabled: !ruleSet.enabled });
  }

  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
      <div className="px-5 py-4 flex items-center gap-4">
        <button
          onClick={() => setExpanded(e => !e)}
          className="text-gray-400 hover:text-gray-600 transition-colors text-sm"
        >
          {expanded ? '▾' : '▸'}
        </button>

        <div className="flex-1 min-w-0">
          <p className="font-medium text-gray-800 text-sm truncate">{ruleSet.name}</p>
          <p className="text-xs text-gray-400 mt-0.5">
            {ruleSet.conditions.length} condition{ruleSet.conditions.length !== 1 ? 's' : ''}
            <span className="mx-1.5">·</span>
            {ruleCount} règle{ruleCount !== 1 ? 's' : ''}
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <span className="text-xs text-gray-400">{ruleSet.enabled ? 'Actif' : 'Inactif'}</span>
          <button
            onClick={handleToggle}
            className={`relative inline-flex h-5 w-9 rounded-full border-2 border-transparent transition-colors ${ruleSet.enabled ? 'bg-blue-500' : 'bg-gray-200'}`}
          >
            <span className={`inline-block h-4 w-4 rounded-full bg-white shadow transform transition-transform ${ruleSet.enabled ? 'translate-x-4' : 'translate-x-0'}`} />
          </button>

          <button
            onClick={() => remove.mutate()}
            disabled={ruleCount > 0}
            title={ruleCount > 0 ? 'Déplacer les règles avant de supprimer' : 'Supprimer'}
            className="text-gray-300 hover:text-red-400 disabled:opacity-30 disabled:cursor-not-allowed transition-colors text-sm"
          >✕</button>
        </div>
      </div>

      {expanded && (
        <div className="border-t border-gray-100 px-5 py-5 space-y-5 bg-gray-50">
          <div>
            <label className="text-xs font-medium text-gray-500 block mb-1.5">Nom</label>
            <input
              value={name}
              onChange={e => setName(e.target.value)}
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:border-blue-400"
            />
          </div>

          <div>
            <label className="text-xs font-medium text-gray-500 block mb-1.5">
              Source de données
              <span className="ml-1 font-normal text-gray-400">(le set ne s'évalue que sur ce feed)</span>
            </label>
            <DataSourceSelect value={dataSourceId} onChange={setDataSourceId} dataSources={dataSources} />
          </div>

          <div>
            <label className="text-xs font-medium text-gray-500 block mb-1.5">
              Conditions d'accès
              <span className="ml-1 font-normal text-gray-400">(évaluées au niveau du devis)</span>
            </label>
            <ConditionList conditions={conditions} onChange={setConditions} dataSourceId={dataSourceId} />
          </div>

          <div className="flex justify-end gap-2">
            <button
              onClick={() => setExpanded(false)}
              className="px-4 py-2 text-sm text-gray-500 hover:text-gray-700 transition-colors"
            >Annuler</button>
            <button
              onClick={handleSave}
              disabled={!name.trim() || update.isPending}
              className="px-4 py-2 text-sm bg-blue-500 hover:bg-blue-600 disabled:opacity-40 text-white rounded-lg font-medium transition-colors"
            >
              {update.isPending ? 'Enregistrement…' : 'Enregistrer'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function RuleSetsPage() {
  const queryClient = useQueryClient();
  const [creating, setCreating]     = useState(false);
  const [newName, setNewName]       = useState('');
  const [newDataSourceId, setNewDataSourceId] = useState<number | null>(null);
  const [newConditions, setNewConditions] = useState<ConditionWithId[]>([newCondition()]);

  const { data: ruleSets = [] } = useQuery<RuleSet[]>({
    queryKey: ['rule-sets'],
    queryFn:  getRuleSets,
  });

  const { data: dataSources = [] } = useQuery<DataSource[]>({
    queryKey: ['data-sources'],
    queryFn:  getDataSources,
  });

  const { data: allRules = [] } = useQuery<RuleStub[]>({
    queryKey: ['rules'],
    queryFn:  getRules,
  });

  const ruleCountBySet = new Map<number, number>();
  for (const r of allRules) {
    ruleCountBySet.set(r.ruleSetId, (ruleCountBySet.get(r.ruleSetId) ?? 0) + 1);
  }

  const create = useMutation({
    mutationFn: (payload: CreateRuleSetPayload) => createRuleSet(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['rule-sets'] });
      setCreating(false);
      setNewName('');
      setNewDataSourceId(null);
      setNewConditions([newCondition()]);
    },
  });

  function handleCreate() {
    create.mutate({
      name:         newName,
      dataSourceId: newDataSourceId,
      conditions:   newConditions.map(({ id: _id, ...c }) => c),
    });
  }

  return (
    <div className="px-8 py-8 max-w-3xl">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-lg font-semibold text-gray-800">Groupes de règles</h1>
          <p className="text-xs text-gray-400 mt-0.5">
            Conditions génériques évaluées au niveau du devis. Les règles d'un groupe ne s'évaluent que si le groupe est actif et ses conditions passent.
          </p>
        </div>
        {!creating && (
          <button
            onClick={() => setCreating(true)}
            className="bg-blue-500 hover:bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors shrink-0"
          >+ Nouveau set</button>
        )}
      </div>

      <div className="space-y-3">
        {creating && (
          <div className="bg-white rounded-xl border border-blue-200 shadow-sm overflow-hidden">
            <div className="px-5 py-5 space-y-5">
              <div>
                <label className="text-xs font-medium text-gray-500 block mb-1.5">Nom</label>
                <input
                  autoFocus
                  value={newName}
                  onChange={e => setNewName(e.target.value)}
                  placeholder="ex: Affiliés Verlaine"
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm bg-gray-50 focus:outline-none focus:border-blue-400 focus:bg-white"
                />
              </div>

              <div>
                <label className="text-xs font-medium text-gray-500 block mb-1.5">
                  Source de données
                  <span className="ml-1 font-normal text-gray-400">(le set ne s'évalue que sur ce feed)</span>
                </label>
                <DataSourceSelect value={newDataSourceId} onChange={setNewDataSourceId} dataSources={dataSources} />
              </div>

              <div>
                <label className="text-xs font-medium text-gray-500 block mb-1.5">
                  Conditions d'accès
                  <span className="ml-1 font-normal text-gray-400">(optionnelles — laissez vide pour un set toujours actif)</span>
                </label>
                <ConditionList conditions={newConditions} onChange={setNewConditions} dataSourceId={newDataSourceId} />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  onClick={() => { setCreating(false); setNewName(''); setNewDataSourceId(null); setNewConditions([newCondition()]); }}
                  className="px-4 py-2 text-sm text-gray-500 hover:text-gray-700 transition-colors"
                >Annuler</button>
                <button
                  onClick={handleCreate}
                  disabled={!newName.trim() || create.isPending}
                  className="px-4 py-2 text-sm bg-blue-500 hover:bg-blue-600 disabled:opacity-40 text-white rounded-lg font-medium transition-colors"
                >
                  {create.isPending ? 'Création…' : 'Créer le set'}
                </button>
              </div>
            </div>
          </div>
        )}

        {ruleSets.map(rs => (
          <RuleSetCard
            key={rs.id}
            ruleSet={rs}
            ruleCount={ruleCountBySet.get(rs.id) ?? 0}
            dataSources={dataSources}
          />
        ))}

        {ruleSets.length === 0 && !creating && (
          <p className="text-sm text-gray-400 text-center py-12">
            Aucun set — créez-en un pour commencer à organiser vos règles.
          </p>
        )}
      </div>
    </div>
  );
}
