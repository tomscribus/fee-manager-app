import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import {
  DndContext,
  closestCenter,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { restrictToVerticalAxis, restrictToParentElement } from '@dnd-kit/modifiers';
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
  arrayMove,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ConditionType, type Condition } from '../api/types';
import { getDataSources, type DataSource } from '../api/datasources';

const OPERATORS: { type: ConditionType; label: string }[] = [
  { type: ConditionType.FieldEq,              label: '=' },
  { type: ConditionType.FieldNeq,             label: '≠' },
  { type: ConditionType.FieldGt,              label: '>' },
  { type: ConditionType.FieldGte,             label: '≥' },
  { type: ConditionType.FieldLt,              label: '<' },
  { type: ConditionType.FieldLte,             label: '≤' },
  { type: ConditionType.FieldContains,        label: 'contient' },
  { type: ConditionType.FieldIn,              label: 'dans' },
  { type: ConditionType.FieldExists,   label: 'existe' },
];

type ConditionWithId = Condition & { id: string };

type Props = {
  conditions: ConditionWithId[];
  onChange: (conditions: ConditionWithId[]) => void;
};

function SortableCondition({ condition, index, onChange, onRemove, dataSources }: {
  condition: ConditionWithId;
  index: number;
  onChange: (c: ConditionWithId) => void;
  onRemove: () => void;
  dataSources: DataSource[];
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: condition.id });

  const activeDataSource = dataSources.find(ds => ds.id === condition.dataSourceId) ?? null;
  const fieldName = condition.params.field ?? '';

  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform ? { ...transform, x: 0, scaleX: 1 } : null),
        transition: transition ? 'transform 200ms cubic-bezier(0.25, 1, 0.5, 1)' : undefined,
        willChange: transform ? 'transform' : undefined,
      }}
      className={`flex items-center gap-2 bg-white border rounded-xl px-3 py-2.5 group ${
        isDragging
          ? 'shadow-xl border-blue-300 ring-1 ring-blue-200 opacity-95 cursor-grabbing z-50'
          : 'border-gray-200 hover:border-gray-300 transition-shadow'
      }`}
    >
      {/* Drag handle */}
      <button
        {...attributes}
        {...listeners}
        className="cursor-grab active:cursor-grabbing text-gray-300 hover:text-gray-400 shrink-0 select-none"
      >
        ⠿
      </button>

      {/* ET / OU toggle */}
      {index > 0 ? (
        <button
          onClick={() => onChange({ ...condition, logicalOperator: condition.logicalOperator === 'and' ? 'or' : 'and' })}
          className={`text-xs font-semibold px-2 py-0.5 rounded-md shrink-0 transition-colors ${
            condition.logicalOperator === 'and'
              ? 'bg-blue-50 text-blue-600 hover:bg-blue-100'
              : 'bg-amber-50 text-amber-600 hover:bg-amber-100'
          }`}
        >
          {condition.logicalOperator === 'and' ? 'ET' : 'OU'}
        </button>
      ) : (
        <span className="text-xs text-gray-300 px-2 shrink-0">SI</span>
      )}

      {/* Data source selector */}
      <select
        value={condition.dataSourceId || ''}
        onChange={e => {
          const dsId = Number(e.target.value);
          onChange({ ...condition, dataSourceId: dsId, params: { ...condition.params, field: '' } });
        }}
        className="text-xs font-semibold px-2 py-1 rounded-md shrink-0 border-0 cursor-pointer focus:outline-none focus:ring-1 focus:ring-blue-300 bg-amber-50 text-amber-700"
      >
        {!condition.dataSourceId && <option value="">— source —</option>}
        {dataSources.map(ds => (
          <option key={ds.id} value={ds.id}>{ds.name}{ds.isRoot ? ' ★' : ''}</option>
        ))}
      </select>

      {/* Field */}
      <select
        value={condition.params.field ?? ''}
        onChange={e => onChange({ ...condition, params: { ...condition.params, field: e.target.value } })}
        className="border border-gray-200 rounded-lg px-2 py-1.5 text-sm flex-1 min-w-0 basis-28 focus:outline-none focus:border-blue-400 transition-colors bg-gray-50 focus:bg-white"
      >
        {!activeDataSource?.properties.some(p => p.name === condition.params.field) && condition.params.field && (
          <option value={condition.params.field}>{condition.params.field}</option>
        )}
        <option value="">— champ —</option>
        {activeDataSource?.properties.map(p => (
          <option key={p.name} value={p.name}>{p.label}</option>
        ))}
      </select>

      {/* Operator */}
      <select
        value={condition.type}
        onChange={e => onChange({ ...condition, type: e.target.value as ConditionType })}
        className="border border-gray-200 rounded-lg px-2 py-1.5 text-sm shrink-0 focus:outline-none focus:border-blue-400 bg-gray-50 focus:bg-white transition-colors"
      >
        {OPERATORS.map(({ type, label }) => (
          <option key={type} value={type}>{label}</option>
        ))}
      </select>

      {/* Value */}
      {condition.type !== ConditionType.FieldExists && (() => {
        const fieldDef = activeDataSource?.properties.find(p => p.name === fieldName);
        const enumValues = fieldDef?.values;
        if (enumValues?.length) {
          return (
            <select
              value={String(condition.params.value ?? '')}
              onChange={e => onChange({ ...condition, params: { ...condition.params, value: e.target.value } })}
              className="border border-gray-200 rounded-lg px-2 py-1.5 text-sm flex-1 min-w-0 basis-20 focus:outline-none focus:border-blue-400 bg-gray-50 focus:bg-white transition-colors"
            >
              <option value="">— valeur —</option>
              {enumValues.map(v => <option key={v} value={v}>{v}</option>)}
            </select>
          );
        }
        return (
          <input
            placeholder="valeur"
            value={String(condition.params.value ?? '')}
            onChange={e => onChange({ ...condition, params: { ...condition.params, value: e.target.value } })}
            className="border border-gray-200 rounded-lg px-2.5 py-1.5 text-sm flex-1 min-w-0 basis-20 focus:outline-none focus:border-blue-400 bg-gray-50 focus:bg-white transition-colors"
          />
        );
      })()}

      {/* Remove */}
      <button
        onClick={onRemove}
        className="text-gray-200 hover:text-red-400 transition-colors shrink-0 text-base leading-none opacity-0 group-hover:opacity-100"
      >
        ✕
      </button>
    </div>
  );
}

export function ConditionList({ conditions, onChange }: Props) {
  const sensors = useSensors(useSensor(PointerSensor));
  const { data: dataSources = [] } = useQuery<DataSource[]>({
    queryKey: ['data-sources'],
    queryFn: getDataSources,
  });

  useEffect(() => {
    if (dataSources.length === 0) return;
    const hasUnset = conditions.some(c => !c.dataSourceId);
    if (hasUnset) {
      onChange(conditions.map(c => c.dataSourceId ? c : { ...c, dataSourceId: dataSources[0].id }));
    }
  }, [dataSources]);

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (over && active.id !== over.id) {
      const from = conditions.findIndex(c => c.id === active.id);
      const to   = conditions.findIndex(c => c.id === over.id);
      onChange(arrayMove(conditions, from, to));
    }
  }

  function addCondition() {
    const firstDs = dataSources[0];
    onChange([...conditions, {
      id:              crypto.randomUUID(),
      type:            ConditionType.FieldEq,
      params:          { field: '', value: '' },
      dataSourceId:    firstDs?.id ?? 0,
      logicalOperator: 'and',
    }]);
  }

  return (
    <div className="space-y-2">
      {dataSources.length === 0 && (
        <p className="text-xs text-amber-600 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
          Aucune source de données configurée. Ajoutez-en une dans l'onglet Ressources.
        </p>
      )}

      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd} modifiers={[restrictToVerticalAxis, restrictToParentElement]}>
        <SortableContext items={conditions.map(c => c.id)} strategy={verticalListSortingStrategy}>
          {conditions.map((c, i) => (
            <SortableCondition
              key={c.id}
              condition={c}
              index={i}
              onChange={updated => onChange(conditions.map(x => x.id === updated.id ? updated : x))}
              onRemove={() => onChange(conditions.filter(x => x.id !== c.id))}
              dataSources={dataSources}
            />
          ))}
        </SortableContext>
      </DndContext>

      <button
        onClick={addCondition}
        className="w-full border border-dashed border-gray-200 rounded-xl py-2.5 text-sm text-gray-400 hover:border-blue-400 hover:text-blue-500 transition-colors"
      >
        + Ajouter une condition
      </button>
    </div>
  );
}
