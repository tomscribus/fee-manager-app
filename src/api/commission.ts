export type RuleResult = {
  ruleId:     number;
  ruleName:   string;
  commission: number;
};

export type ItemCommission = {
  data:       Record<string, unknown>;
  commission: number;
  rules:      RuleResult[];
};

export type RuleSummary = {
  ruleId:          number;
  ruleName:        string;
  totalCommission: number;
  matchCount:      number;
};

export type CommercialCommissionResult = {
  commercialId: number;
  items:        ItemCommission[];
  byRule:       RuleSummary[];
  grandTotal:   number;
};

export async function getCommercialCommission(commercialId: number): Promise<CommercialCommissionResult> {
  const res = await fetch(`/api/engine/commercial/${commercialId}`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error((err as { error: string }).error ?? 'Erreur calcul commission');
  }
  return res.json();
}
