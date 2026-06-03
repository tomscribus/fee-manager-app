import { useState, useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  DndContext,
  closestCenter,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
  type DragOverEvent,
  type UniqueIdentifier,
} from '@dnd-kit/core';
import { restrictToVerticalAxis } from '@dnd-kit/modifiers';
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
  arrayMove,
} from '@dnd-kit/sortable';
import { useDroppable } from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import { getRules, updateRule, deleteRule, createRule } from '../api/rules';
import { getRuleSets } from '../api/rule-sets';
import { ConclusionType, type RuleSet } from '../api/types';
import type { CreateRulePayload, Conclusion } from '../api/types';

type Rule = CreateRulePayload & { id: number; enabled: boolean; priority: number };

function conclusionSummary(conclusion: Conclusion | null): string {
  if (!conclusion) return '—';
  const p = conclusion.params;
  switch (p.kind) {
    case ConclusionType.Fixed:
      return `${p.amount.toLocaleString('fr-FR')} € fixe`;
    case ConclusionType.Formula:
      return 'Formule';
    case ConclusionType.Range:
      return `Palier sur ${p.field} (${p.brackets.length} tranche${p.brackets.length > 1 ? 's' : ''})`;
    case ConclusionType.Modifier: {
      const ops = { multiply: '×', add: '+', subtract: '−' };
      return `${ops[p.operation]} ${p.value}${p.operation !== 'multiply' ? ' €' : ''}`;
    }
  }
}

function RuleCard({ rule, onToggle, onNavigate, onDelete, onDuplicate, isDragOverlay = false, dragListeners }: {
  rule: Rule;
  onToggle: () => void;
  onNavigate: () => void;
  onDelete: () => void;
  onDuplicate: () => void;
  isDragOverlay?: boolean;
  dragListeners?: React.HTMLAttributes<HTMLElement>;
}) {
  const [confirming, setConfirming] = useState(false);
  const confirmRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!confirming) return;
    function onClickOutside(e: MouseEvent) {
      if (confirmRef.current && !confirmRef.current.contains(e.target as Node)) setConfirming(false);
    }
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, [confirming]);

  const isModifier = rule.conclusion?.params.kind === ConclusionType.Modifier;

  return (
    <div className={`bg-white rounded-xl border p-4 flex items-center gap-3 group transition-all duration-150 ${
      isDragOverlay
        ? 'shadow-2xl border-blue-300 ring-2 ring-blue-100'
        : rule.enabled
          ? 'border-gray-200 shadow-sm hover:border-blue-200 hover:shadow-md'
          : 'border-gray-100 shadow-sm opacity-50'
    }`}>

      {/* Left accent */}
      <div className={`w-0.5 self-stretch rounded-full shrink-0 ${
        isModifier ? 'bg-amber-300' : rule.enabled ? 'bg-blue-300' : 'bg-gray-200'
      }`} />

      {/* Drag handle */}
      <span
        {...dragListeners}
        className="text-gray-300 hover:text-gray-400 shrink-0 select-none cursor-grab active:cursor-grabbing transition-colors text-sm leading-none"
      >⠿</span>

      {/* Content */}
      <div className="flex-1 min-w-0 cursor-pointer" onClick={onNavigate}>
        <p className="text-sm font-medium text-gray-800 truncate">{rule.name}</p>
        <p className="text-xs text-gray-400 mt-0.5 truncate">
          {rule.conditions.length} condition{rule.conditions.length > 1 ? 's' : ''}
          <span className="mx-1.5 text-gray-200">·</span>
          <span className={isModifier ? 'text-amber-500' : 'text-blue-400'}>
            {conclusionSummary(rule.conclusion ?? null)}
          </span>
        </p>
      </div>

      {/* Toggle */}
      <button
        onClick={e => { e.stopPropagation(); onToggle(); }}
        className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ${
          rule.enabled ? 'bg-blue-400' : 'bg-gray-200'
        }`}
      >
        <span className={`inline-block h-4 w-4 rounded-full bg-white shadow-sm transform transition-transform duration-200 ${
          rule.enabled ? 'translate-x-4' : 'translate-x-0'
        }`} />
      </button>

      {/* Duplicate */}
      <button
        onClick={e => { e.stopPropagation(); onDuplicate(); }}
        title="Dupliquer"
        className="text-gray-200 hover:text-blue-400 transition-colors text-sm leading-none opacity-0 group-hover:opacity-100 shrink-0"
      >⧉</button>

      {/* Delete */}
      <div ref={confirmRef} className="relative shrink-0">
        {confirming ? (
          <div className="flex items-center gap-1.5" onClick={e => e.stopPropagation()}>
            <span className="text-xs text-gray-400">Supprimer ?</span>
            <button onClick={() => { onDelete(); setConfirming(false); }} className="text-xs font-medium text-red-500 hover:text-red-600 transition-colors">Oui</button>
            <button onClick={() => setConfirming(false)} className="text-xs text-gray-300 hover:text-gray-500 transition-colors">Non</button>
          </div>
        ) : (
          <button
            onClick={e => { e.stopPropagation(); setConfirming(true); }}
            className="text-gray-200 hover:text-red-400 transition-colors text-sm leading-none opacity-0 group-hover:opacity-100"
          >✕</button>
        )}
      </div>

      <span className="text-gray-200 group-hover:text-gray-400 transition-colors cursor-pointer text-sm" onClick={onNavigate}>›</span>
    </div>
  );
}

function SortableRule(props: { rule: Rule; onToggle: () => void; onNavigate: () => void; onDelete: () => void; onDuplicate: () => void }) {
  const { rule } = props;
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: rule.id });

  return (
    <li
      ref={setNodeRef}
      {...attributes}
      style={{
        transform: CSS.Transform.toString(transform ? { ...transform, x: 0, scaleX: 1 } : null),
        transition: transition ? 'transform 200ms cubic-bezier(0.25, 1, 0.5, 1)' : undefined,
        willChange: transform ? 'transform' : undefined,
        opacity: isDragging ? 0 : 1,
      }}
    >
      <RuleCard {...props} dragListeners={listeners} />
    </li>
  );
}

function EmptySetDropZone({ setId, isOver }: { setId: number; isOver: boolean }) {
  const { setNodeRef } = useDroppable({ id: `set-${setId}` });
  return (
    <div
      ref={setNodeRef}
      className={`rounded-lg border-2 border-dashed py-6 text-center text-xs transition-all duration-200 ${
        isOver
          ? 'border-blue-300 bg-blue-50 text-blue-400 scale-[1.01]'
          : 'border-gray-100 text-gray-300'
      }`}
    >
      {isOver ? 'Déposer ici' : 'Aucune règle — glisser pour déposer'}
    </div>
  );
}

function RuleSetSection({ ruleSet, rules, isDropTarget, onToggle, onNavigate, onDelete, onDuplicate, onAdd }: {
  ruleSet: RuleSet;
  rules: Rule[];
  isDropTarget: boolean;
  onToggle: (r: Rule) => void;
  onNavigate: (r: Rule) => void;
  onDelete: (r: Rule) => void;
  onDuplicate: (r: Rule) => void;
  onAdd: () => void;
}) {
  return (
    <div className={`mb-5 rounded-2xl border transition-all duration-200 overflow-hidden ${
      isDropTarget
        ? 'border-blue-200 shadow-lg shadow-blue-50 ring-2 ring-blue-100'
        : 'border-gray-100 shadow-sm'
    }`}>

      {/* Header */}
      <div className={`px-5 py-3.5 flex items-center justify-between transition-colors duration-200 border-b ${
        isDropTarget ? 'bg-blue-50 border-blue-100' : 'bg-gray-50/80 border-gray-100'
      }`}>
        <div className="flex items-center gap-2.5">
          <span className={`w-2 h-2 rounded-full transition-colors duration-200 ${
            ruleSet.enabled ? (isDropTarget ? 'bg-blue-400' : 'bg-blue-300') : 'bg-gray-300'
          }`} />
          <h2 className={`text-sm font-semibold transition-colors duration-200 ${
            isDropTarget ? 'text-blue-700' : 'text-gray-600'
          }`}>{ruleSet.name}</h2>

          {!ruleSet.enabled && (
            <span className="text-xs text-gray-300 italic">inactif</span>
          )}
          {ruleSet.conditions.length > 0 && (
            <span className="text-xs bg-gray-100 text-gray-400 rounded-full px-2 py-0.5 font-medium">
              {ruleSet.conditions.length} condition{ruleSet.conditions.length > 1 ? 's' : ''}
            </span>
          )}
          <span className="text-xs text-gray-300">
            {rules.length} règle{rules.length > 1 ? 's' : ''}
          </span>
        </div>

        <button
          onClick={onAdd}
          className={`text-xs font-medium transition-colors duration-150 ${
            isDropTarget ? 'text-blue-500 hover:text-blue-700' : 'text-gray-400 hover:text-blue-500'
          }`}
        >
          + Nouvelle règle
        </button>
      </div>

      {/* Rules */}
      <div className={`p-3 transition-colors duration-200 ${isDropTarget ? 'bg-blue-50/20' : 'bg-white'}`}>
        {rules.length === 0 ? (
          <EmptySetDropZone setId={ruleSet.id} isOver={isDropTarget} />
        ) : (
          <SortableContext items={rules.map(r => r.id)} strategy={verticalListSortingStrategy}>
            <ul className="space-y-1.5">
              {rules.map(rule => (
                <SortableRule
                  key={rule.id}
                  rule={rule}
                  onToggle={() => onToggle(rule)}
                  onNavigate={() => onNavigate(rule)}
                  onDelete={() => onDelete(rule)}
                  onDuplicate={() => onDuplicate(rule)}
                />
              ))}
            </ul>
          </SortableContext>
        )}
      </div>
    </div>
  );
}

function getTargetSetId(overId: UniqueIdentifier, ordered: Rule[]): number | null {
  const overRule = ordered.find(r => r.id === overId);
  if (overRule) return overRule.ruleSetId;
  if (typeof overId === 'string' && overId.startsWith('set-')) return Number(overId.slice(4));
  return null;
}

export function RulesListPage() {
  const navigate    = useNavigate();
  const queryClient = useQueryClient();

  const { data: rules, isLoading, error } = useQuery<Rule[]>({
    queryKey: ['rules'],
    queryFn:  getRules,
  });

  const { data: ruleSets = [] } = useQuery<RuleSet[]>({
    queryKey: ['rule-sets'],
    queryFn:  getRuleSets,
  });

  const [ordered, setOrdered]           = useState<Rule[]>([]);
  const [activeId, setActiveId]         = useState<UniqueIdentifier | null>(null);
  const [hoveredSetId, setHoveredSetId] = useState<number | null>(null);

  useEffect(() => { if (rules) setOrdered(rules); }, [rules]);

  const sensors  = useSensors(useSensor(PointerSensor));
  const activeRule = activeId != null ? ordered.find(r => r.id === activeId) ?? null : null;

  function handleDragStart(event: DragStartEvent) {
    setActiveId(event.active.id);
  }

  function handleDragOver(event: DragOverEvent) {
    const { over } = event;
    setHoveredSetId(over ? getTargetSetId(over.id, ordered) : null);
  }

  async function handleDragEnd(event: DragEndEvent) {
    setActiveId(null);
    setHoveredSetId(null);
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const sourceRule = ordered.find(r => r.id === active.id);
    if (!sourceRule) return;

    const targetSetId = getTargetSetId(over.id, ordered);
    if (targetSetId === null) return;

    if (targetSetId !== sourceRule.ruleSetId) {
      setOrdered(prev => prev.map(r => r.id === active.id ? { ...r, ruleSetId: targetSetId } : r));
      await updateRule(sourceRule.id, { ruleSetId: targetSetId });
      queryClient.invalidateQueries({ queryKey: ['rules'] });
      return;
    }

    const setRules  = ordered.filter(r => r.ruleSetId === sourceRule.ruleSetId);
    const from = setRules.findIndex(r => r.id === active.id);
    const to   = setRules.findIndex(r => r.id === over.id);
    if (from === -1 || to === -1) return;

    const reordered = arrayMove(setRules, from, to);
    setOrdered(prev => [
      ...prev.filter(r => r.ruleSetId !== sourceRule.ruleSetId),
      ...reordered,
    ]);

    const updates = reordered
      .map((rule, index) => ({ rule, priority: reordered.length - index }))
      .filter(({ rule, priority }) => rule.priority !== priority);

    await Promise.all(updates.map(({ rule, priority }) => updateRule(rule.id, { priority })));
    queryClient.invalidateQueries({ queryKey: ['rules'] });
  }

  async function toggleRule(rule: Rule) {
    setOrdered(prev => prev.map(r => r.id === rule.id ? { ...r, enabled: !r.enabled } : r));
    await updateRule(rule.id, { enabled: !rule.enabled });
    queryClient.invalidateQueries({ queryKey: ['rules'] });
  }

  async function handleDelete(rule: Rule) {
    setOrdered(prev => prev.filter(r => r.id !== rule.id));
    await deleteRule(rule.id);
    queryClient.invalidateQueries({ queryKey: ['rules'] });
  }

  async function handleDuplicate(rule: Rule) {
    const { id: _id, enabled: _e, priority: _p, ...payload } = rule;
    await createRule({ ...payload, name: `Copie de ${rule.name}` });
    queryClient.invalidateQueries({ queryKey: ['rules'] });
  }

  return (
    <div className="p-8">
      <div className="max-w-3xl mx-auto">
        <div className="mb-8">
          <h1 className="text-2xl font-bold text-gray-800">Règles</h1>
        </div>

        {isLoading && (
          <div className="rounded-2xl border border-gray-100 bg-white p-12 text-center text-gray-300 text-sm">
            Chargement…
          </div>
        )}
        {error && (
          <div className="rounded-2xl border border-red-100 bg-red-50 p-6 text-center text-red-400 text-sm">
            Erreur : {error.message}
          </div>
        )}
        {!isLoading && ruleSets.length === 0 && (
          <div className="rounded-2xl border border-gray-100 bg-white p-12 text-center text-sm text-gray-300">
            Aucun set de règles.{' '}
            <a href="/rule-sets" className="text-blue-400 hover:underline">Créez-en un</a> pour commencer.
          </div>
        )}

        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          modifiers={[restrictToVerticalAxis]}
          onDragStart={handleDragStart}
          onDragOver={handleDragOver}
          onDragEnd={handleDragEnd}
        >
          {ruleSets.map(rs => (
            <RuleSetSection
              key={rs.id}
              ruleSet={rs}
              rules={ordered.filter(r => r.ruleSetId === rs.id).sort((a, b) => b.priority - a.priority)}
              isDropTarget={activeId !== null && hoveredSetId === rs.id}
              onToggle={toggleRule}
              onNavigate={r => navigate(`/rules/${r.id}`)}
              onDelete={handleDelete}
              onDuplicate={handleDuplicate}
              onAdd={() => navigate(`/rules/new?setId=${rs.id}`)}
            />
          ))}

          <DragOverlay
            dropAnimation={{
              duration: 180,
              easing: 'cubic-bezier(0.18, 0.67, 0.6, 1.22)',
            }}
          >
            {activeRule && (
              <div style={{ transform: 'rotate(1.2deg) scale(1.02)', transformOrigin: 'center top' }}>
                <RuleCard
                  rule={activeRule}
                  isDragOverlay
                  onToggle={() => {}}
                  onNavigate={() => {}}
                  onDelete={() => {}}
                  onDuplicate={() => {}}
                />
              </div>
            )}
          </DragOverlay>
        </DndContext>
      </div>
    </div>
  );
}
