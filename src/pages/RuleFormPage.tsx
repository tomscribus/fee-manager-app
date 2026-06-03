import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { getRules, createRule, updateRule } from '../api/rules';
import { RuleForm } from '../components/RuleForm';
import type { CreateRulePayload } from '../api/types';

type Rule = CreateRulePayload & { id: number; enabled: boolean; priority: number };

export function RuleFormPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const isEdit  = id !== 'new';
  const ruleId  = isEdit ? Number(id) : null;
  const defaultRuleSetId = !isEdit && searchParams.get('setId') ? Number(searchParams.get('setId')) : undefined;
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const { data: rules } = useQuery<Rule[]>({
    queryKey: ['rules'],
    queryFn: getRules,
    enabled: isEdit,
  });

  const rule = rules?.find(r => r.id === ruleId);

  const mutation = useMutation({
    mutationFn: (payload: CreateRulePayload) =>
      isEdit && ruleId ? updateRule(ruleId, payload) : createRule(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['rules'] });
      navigate('/');
    },
  });

  if (isEdit && !rule) {
    return <div className="p-8 text-gray-500 text-sm">Chargement...</div>;
  }

  return (
    <RuleForm
      initialValues={rule}
      defaultRuleSetId={defaultRuleSetId}
      onSubmit={mutation.mutate}
      onBack={() => navigate('/')}
      isEdit={isEdit}
      isPending={mutation.isPending}
      error={mutation.error}
    />
  );
}
