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
  Fixed   = 'fixed',
  Formula = 'formula',
  Range   = 'range',
}

export type FormulaTerm =
  | { kind: 'fixed'; amount: number }
  | { kind: 'field'; field: string };

export type Condition = {
  type:            ConditionType;
  params:          { field: string; value?: string | number | boolean | null; values?: (string | number | boolean)[] };
  dataSourceId:    number;
  logicalOperator: 'and' | 'or';
};

export type RangeBracket = {
  min?:   number;
  max?:   number;
  amount: number;
};

export type Conclusion = {
  params:
    | { kind: ConclusionType.Fixed;   amount: number }
    | { kind: ConclusionType.Formula; base: FormulaTerm; multipliers: FormulaTerm[]; additions: FormulaTerm[] }
    | { kind: ConclusionType.Range;   field: string; brackets: RangeBracket[] };
};

export type CreateRulePayload = {
  name:            string;
  priority?:       number;
  enabled?:        boolean;
  parentRuleId?:   number | null;
  conclusionMode?: 'replace' | 'add' | 'multiply' | 'divide';
  conditions:      Condition[];
  conclusion:      Conclusion;
};
