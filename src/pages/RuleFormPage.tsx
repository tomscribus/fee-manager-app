import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { getRules, createRule, updateRule, lintRulesWhatIf, type LintWarning } from '../api/rules';
import { getRuleSets } from '../api/rule-sets';
import { RuleForm } from '../components/RuleForm';
import { ConfirmDialog } from '../components/ConfirmDialog';
import type { CreateRulePayload } from '../api/types';

type Rule = CreateRulePayload & { id: number; enabled: boolean; priority: number };

const NEW_ID = -1; // id temporaire pour le lint « et-si » d'une création.

export function RuleFormPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const isEdit  = id !== 'new';
  const ruleId  = isEdit ? Number(id) : null;
  const defaultRuleSetId = !isEdit && searchParams.get('setId') ? Number(searchParams.get('setId')) : undefined;
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const { data: rules } = useQuery<Rule[]>({ queryKey: ['rules'], queryFn: getRules });
  const { data: ruleSets = [] } = useQuery<{ id: number; name: string }[]>({ queryKey: ['rule-sets'], queryFn: getRuleSets });
  const setNameById = (sid: number) => ruleSets.find(s => s.id === sid)?.name ?? `Groupe ${sid}`;

  const rule = rules?.find(r => r.id === ruleId);

  // Confirmation avant save, avec lint « et-si » sur l'état projeté.
  const [pending, setPending]   = useState<{ payload: CreateRulePayload; warnings: LintWarning[] } | null>(null);

  const mutation = useMutation({
    mutationFn: (payload: CreateRulePayload) =>
      isEdit && ruleId ? updateRule(ruleId, payload) : createRule(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['rules'] });
      queryClient.invalidateQueries({ queryKey: ['rules-lint'] });
      navigate('/');
    },
  });

  async function onSubmit(payload: CreateRulePayload) {
    const affectedId = isEdit && ruleId ? ruleId : NEW_ID;
    const base = rules ?? [];
    const projected: Rule[] = isEdit && ruleId
      ? base.map(r => r.id === ruleId ? { ...r, ...payload, id: ruleId } : r)
      : [...base, { ...payload, id: NEW_ID, enabled: payload.enabled ?? true, priority: payload.priority ?? 0 }];
    let warnings: LintWarning[] = [];
    try {
      warnings = (await lintRulesWhatIf(projected)).filter(w => w.ruleA.id === affectedId || w.ruleB.id === affectedId);
    } catch { /* lint best-effort */ }
    setPending({ payload, warnings });
  }

  if (isEdit && !rule) {
    return <div className="p-8 text-gray-500 text-sm">Chargement...</div>;
  }

  return (
    <>
      <RuleForm
        initialValues={rule}
        defaultRuleSetId={defaultRuleSetId}
        onSubmit={onSubmit}
        onBack={() => navigate('/')}
        isEdit={isEdit}
        isPending={mutation.isPending}
        error={mutation.error}
      />
      <ConfirmDialog
        open={pending !== null}
        title={isEdit ? 'Enregistrer les modifications' : 'Créer la règle'}
        message={isEdit ? <>Enregistrer les changements de cette règle ?</> : <>Créer cette règle ?</>}
        warnings={pending?.warnings}
        setName={setNameById}
        confirmLabel="Enregistrer"
        busy={mutation.isPending}
        onConfirm={() => pending && mutation.mutate(pending.payload)}
        onCancel={() => { if (!mutation.isPending) setPending(null); }}
      />
    </>
  );
}
