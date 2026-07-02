export enum ConditionType {
  FieldEq       = 'field_eq',
  FieldNeq      = 'field_neq',
  FieldGt       = 'field_gt',
  FieldGte      = 'field_gte',
  FieldLt       = 'field_lt',
  FieldLte      = 'field_lte',
  FieldContains = 'field_contains',
  FieldIn       = 'field_in',
  FieldExists   = 'field_exists',
}

export enum ConclusionType {
  Fixed    = 'fixed',
  Formula  = 'formula',
  Range    = 'range',
  Modifier = 'modifier',
}

export type FormulaTerm =
  | { kind: 'fixed'; amount: number }
  | { kind: 'field'; field: string }
  | { kind: 'range'; field: string; brackets: RangeBracket[] };

export type Condition = {
  type:         ConditionType;
  params:       { field: string; value?: string | number | boolean | null; values?: (string | number | boolean)[] };
  dataSourceId: number;
};

export type RangeBracket = {
  min?:   number;
  max?:   number;
  amount: number;
};

export type Conclusion = {
  params:
    | { kind: ConclusionType.Fixed;    amount: number }
    | { kind: ConclusionType.Formula;  base: FormulaTerm; multipliers: FormulaTerm[]; additions: FormulaTerm[] }
    | { kind: ConclusionType.Range;    field: string; brackets: RangeBracket[] }
    | { kind: ConclusionType.Modifier; operation: 'multiply' | 'add' | 'subtract'; value: number };
  // 'sum' = applique la conclusion à chaque ligne remplissant les conditions-ligne et somme.
  aggregate?: 'sum';
};

export type RuleSetMode = 'cumulative' | 'exclusive';

export type RuleSet = {
  id:           number;
  name:         string;
  enabled:      boolean;
  // 'cumulative' (défaut) = s'additionne ; 'exclusive' = court-circuite le reste pour le
  // devis dès qu'il produit. `priority` ordonne les exclusifs (plus grand = 1er évalué).
  mode:         RuleSetMode;
  priority:     number;
  dataSourceId: number | null;
  conditions:   Condition[];
};

export type CreateRuleSetPayload = {
  name:          string;
  enabled?:      boolean;
  mode?:         RuleSetMode;
  priority?:     number;
  dataSourceId?: number | null;
  conditions:    Condition[];
};

export type ConditionMode = 'each_any_line' | 'all_same_line';

export type CreateRulePayload = {
  name:           string;
  priority?:      number;
  enabled?:       boolean;
  ruleSetId:      number;
  conditionMode?: ConditionMode;
  conditions:     Condition[];
  conclusion:     Conclusion;
};
