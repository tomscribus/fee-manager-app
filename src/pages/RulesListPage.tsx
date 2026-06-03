import { useState, useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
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
import { getRules, updateRule, deleteRule } from '../api/rules';
import { ConclusionType } from '../api/types';
import type { CreateRulePayload, Conclusion } from '../api/types';

type Rule = CreateRulePayload & { id: number; enabled: boolean; priority: number; parentRuleId?: number | null };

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
  }
}

function SortableRule({ rule, parentName, onToggle, onNavigate, onDelete }: {
  rule: Rule;
  parentName?: string;
  onToggle: () => void;
  onNavigate: () => void;
  onDelete: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: rule.id });
  const [confirming, setConfirming] = useState(false);
  const confirmRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!confirming) return;
    function onClickOutside(e: MouseEvent) {
      if (confirmRef.current && !confirmRef.current.contains(e.target as Node)) {
        setConfirming(false);
      }
    }
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, [confirming]);

  return (
    <li
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform ? { ...transform, x: 0, scaleX: 1 } : null),
        transition: transition ? 'transform 200ms cubic-bezier(0.25, 1, 0.5, 1)' : undefined,
        willChange: transform ? 'transform' : undefined,
      }}
      className={`bg-white rounded-xl border p-4 shadow-sm flex items-center gap-4 group ${
        isDragging
          ? 'shadow-xl border-blue-300 ring-1 ring-blue-200 opacity-95 cursor-grabbing z-50'
          : rule.enabled
            ? 'border-gray-200 hover:border-blue-300 hover:shadow-md transition-shadow'
            : 'border-gray-100 opacity-60 transition-shadow'
      }`}
    >
      {/* Drag handle */}
      <button
        {...attributes}
        {...listeners}
        className="cursor-grab active:cursor-grabbing text-gray-300 hover:text-gray-400 shrink-0 select-none text-lg"
        onClick={e => e.stopPropagation()}
      >
        ⠿
      </button>

      {/* Main content */}
      <div className="flex-1 min-w-0 cursor-pointer" onClick={onNavigate}>
        <p className="font-medium text-gray-800 truncate">{rule.name}</p>
        <p className="text-xs text-gray-400 mt-0.5 truncate">
          {parentName && <><span className="text-gray-300">↳ {parentName}</span><span className="mx-1.5">·</span></>}
          {rule.conditions.length} condition{rule.conditions.length > 1 ? 's' : ''}
          <span className="mx-1.5">·</span>
          <span className="text-blue-500">{conclusionSummary(rule.conclusion ?? null)}</span>
        </p>
      </div>

      {/* Toggle */}
      <button
        onClick={e => { e.stopPropagation(); onToggle(); }}
        className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none ${
          rule.enabled ? 'bg-blue-500' : 'bg-gray-200'
        }`}
        title={rule.enabled ? 'Désactiver' : 'Activer'}
      >
        <span className={`inline-block h-4 w-4 rounded-full bg-white shadow transform transition-transform duration-200 ${
          rule.enabled ? 'translate-x-4' : 'translate-x-0'
        }`} />
      </button>

      {/* Delete */}
      <div ref={confirmRef} className="relative shrink-0">
        {confirming ? (
          <div className="flex items-center gap-1.5" onClick={e => e.stopPropagation()}>
            <span className="text-xs text-gray-500">Supprimer ?</span>
            <button
              onClick={() => { onDelete(); setConfirming(false); }}
              className="text-xs font-medium text-red-500 hover:text-red-700 transition-colors"
            >
              Oui
            </button>
            <button
              onClick={() => setConfirming(false)}
              className="text-xs text-gray-400 hover:text-gray-600 transition-colors"
            >
              Non
            </button>
          </div>
        ) : (
          <button
            onClick={e => { e.stopPropagation(); setConfirming(true); }}
            className="text-gray-200 hover:text-red-400 transition-colors text-base leading-none"
            title="Supprimer"
          >
            ✕
          </button>
        )}
      </div>

      <span className="text-gray-300 cursor-pointer" onClick={onNavigate}>›</span>
    </li>
  );
}

export function RulesListPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const sensors = useSensors(useSensor(PointerSensor));

  const { data: rules, isLoading, error } = useQuery<Rule[]>({
    queryKey: ['rules'],
    queryFn: getRules,
  });

  const [ordered, setOrdered] = useState<Rule[]>([]);

  useEffect(() => {
    if (rules) setOrdered(rules);
  }, [rules]);

  async function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const from = ordered.findIndex(r => r.id === active.id);
    const to   = ordered.findIndex(r => r.id === over.id);
    const reordered = arrayMove(ordered, from, to);

    setOrdered(reordered);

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

  return (
    <div className="p-8">
      <div className="max-w-3xl mx-auto">
        <div className="flex items-center justify-between mb-6">
          <h1 className="text-2xl font-bold text-gray-800">Règles</h1>
          <button
            onClick={() => navigate('/rules/new')}
            className="bg-blue-500 hover:bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
          >
            + Nouvelle règle
          </button>
        </div>

        {isLoading && (
          <div className="bg-white rounded-xl border border-gray-200 p-12 text-center text-gray-400 text-sm">
            Chargement...
          </div>
        )}

        {error && (
          <div className="bg-white rounded-xl border border-red-200 p-6 text-center text-red-500 text-sm">
            Erreur : {error.message}
          </div>
        )}

        {!isLoading && ordered.length === 0 && (
          <div className="bg-white rounded-xl border border-gray-200 p-12 text-center text-gray-400 text-sm">
            Aucune règle. Créez-en une !
          </div>
        )}

        {ordered.length > 0 && (
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd} modifiers={[restrictToVerticalAxis, restrictToParentElement]}>
            <SortableContext items={ordered.map(r => r.id)} strategy={verticalListSortingStrategy}>
              <ul className="space-y-2">
                {ordered.map(rule => (
                  <SortableRule
                    key={rule.id}
                    rule={rule}
                    parentName={rule.parentRuleId ? ordered.find(r => r.id === rule.parentRuleId)?.name : undefined}
                    onToggle={() => toggleRule(rule)}
                    onNavigate={() => navigate(`/rules/${rule.id}`)}
                    onDelete={() => handleDelete(rule)}
                  />
                ))}
              </ul>
            </SortableContext>
          </DndContext>
        )}
      </div>
    </div>
  );
}
