import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ConclusionType, type Conclusion, type FormulaTerm, type RangeBracket } from '../api/types';
import { getDataSources, type DataSource } from '../api/datasources';

type Props = {
  conclusion: Conclusion;
  onChange: (c: Conclusion) => void;
  // Scope the field pickers to the rule's parent set data source.
  // Omit for legacy callers (all sources); null = no source.
  dataSourceId?: number | null;
};

const TABS = [
  { kind: ConclusionType.Fixed,    label: 'Fixe' },
  { kind: ConclusionType.Formula,  label: 'Formule' },
  { kind: ConclusionType.Range,    label: 'Palier' },
  { kind: ConclusionType.Modifier, label: 'Modificateur' },
];

const DEFAULTS: Record<ConclusionType, Conclusion['params']> = {
  [ConclusionType.Fixed]:    { kind: ConclusionType.Fixed,    amount: 0 },
  [ConclusionType.Formula]:  { kind: ConclusionType.Formula,  base: { kind: 'field', field: '' }, multipliers: [], additions: [] },
  [ConclusionType.Range]:    { kind: ConclusionType.Range,    field: '', brackets: [{ amount: 0 }] },
  [ConclusionType.Modifier]: { kind: ConclusionType.Modifier, operation: 'multiply', value: 1 },
};

function resolveTerm(term: FormulaTerm, amount: number): number {
  return term.kind === 'fixed' ? term.amount : amount;
}

// A <select> only renders a value that has a matching <option>. The field option
// list comes from the data source's introspected `properties`, so a rule that
// references a field absent from that list (e.g. a CRM field added later) would
// display blank — even though its value is loaded in state. Always surface the
// rule's current value as an option so the form faithfully reflects what's saved.
function withCurrentField(
  fields: { name: string; label: string }[],
  value: string,
): { name: string; label: string }[] {
  if (!value || fields.some(f => f.name === value)) return fields;
  return [...fields, { name: value, label: value }];
}

// Numeric fields across the (scoped) data sources, de-duplicated by name — the
// candidates for a numeric base/multiplier/range field. Id-like fields are
// excluded (they're not meaningful as commission inputs).
function numericFieldsOf(dataSources: DataSource[]): { name: string; label: string }[] {
  const seen = new Set<string>();
  return dataSources
    .flatMap(ds => ds.properties
      .filter(p => p.type === 'number' && p.name !== 'id' && !p.name.endsWith('_id') && !p.name.endsWith('.id'))
      .map(p => ({ name: p.name, label: `${ds.name} › ${p.label}` })))
    .filter(f => seen.has(f.name) ? false : (seen.add(f.name), true));
}

function computePreview(params: Conclusion['params'], amount: number): number {
  switch (params.kind) {
    case ConclusionType.Fixed:   return params.amount;
    case ConclusionType.Formula: {
      const base = resolveTerm(params.base, amount);
      const product = params.multipliers.reduce((acc, t) => acc * resolveTerm(t, amount), base);
      return params.additions.reduce((acc, t) => acc + resolveTerm(t, amount), product);
    }
    case ConclusionType.Range: {
      const b = params.brackets.find(b => (b.min == null || amount >= b.min) && (b.max == null || amount < b.max));
      return b?.amount ?? 0;
    }
    case ConclusionType.Modifier: {
      switch (params.operation) {
        case 'multiply': return amount * params.value;
        case 'add':      return amount + params.value;
        case 'subtract': return amount - params.value;
      }
    }
  }
}

function fmt(n: number) {
  return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(n);
}

function NumInput({ value, onChange, placeholder, suffix, className = '' }: {
  value: number;
  onChange: (v: number) => void;
  placeholder: string;
  suffix?: string;
  className?: string;
}) {
  return (
    <div className="flex items-center gap-2">
      <input
        type="text"
        inputMode="numeric"
        value={value || ''}
        placeholder={placeholder}
        onChange={e => {
          const val = e.target.value.replace(/\D/g, '');
          onChange(val ? parseInt(val) : 0);
        }}
        className={`border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-400 bg-gray-50 focus:bg-white transition-colors ${className}`}
      />
      {suffix && <span className="text-gray-400 text-sm shrink-0">{suffix}</span>}
    </div>
  );
}

function TermRow({ term, onChange, onRemove, numericFields, label }: {
  term: FormulaTerm;
  onChange: (t: FormulaTerm) => void;
  onRemove?: () => void;
  numericFields: { name: string; label: string }[];
  label: string;
}) {
  const [raw, setRaw] = useState(() => term.kind === 'fixed' && term.amount !== 0 ? String(term.amount) : '');

  function changeKind(kind: FormulaTerm['kind']) {
    setRaw('');
    if (kind === 'fixed') onChange({ kind: 'fixed', amount: 0 });
    else if (kind === 'field') onChange({ kind: 'field', field: '' });
    else onChange({ kind: 'range', field: '', brackets: [{ amount: 0 }] });
  }

  return (
    <div className="group">
      <div className="flex items-center gap-2">
        <span className="text-xs text-gray-400 shrink-0 w-4">{label}</span>
        <select
          value={term.kind}
          onChange={e => changeKind(e.target.value as FormulaTerm['kind'])}
          className="border border-gray-200 rounded-lg px-2 py-1.5 text-xs bg-gray-50 focus:outline-none focus:border-blue-400"
        >
          <option value="field">Champ numérique</option>
          <option value="fixed">Valeur fixe</option>
          <option value="range">Grille (palier)</option>
        </select>
        {term.kind === 'field' && (
          <select
            value={term.field}
            onChange={e => onChange({ kind: 'field', field: e.target.value })}
            className="flex-1 border border-gray-200 rounded-lg px-2 py-1.5 text-xs bg-gray-50 focus:outline-none focus:border-blue-400"
          >
            <option value="">— champ —</option>
            {withCurrentField(numericFields, term.field).map(f => <option key={f.name} value={f.name}>{f.label}</option>)}
          </select>
        )}
        {term.kind === 'range' && (
          <select
            value={term.field}
            onChange={e => onChange({ ...term, field: e.target.value })}
            className="flex-1 border border-gray-200 rounded-lg px-2 py-1.5 text-xs bg-gray-50 focus:outline-none focus:border-blue-400"
          >
            <option value="">— champ évalué (ex: prix/m²) —</option>
            {withCurrentField(numericFields, term.field).map(f => <option key={f.name} value={f.name}>{f.label}</option>)}
          </select>
        )}
        {term.kind === 'fixed' && (
          <input
            type="text"
            inputMode="decimal"
            value={raw}
            placeholder="ex: -500, 0.1319"
            onChange={e => {
              const s = e.target.value;
              setRaw(s);
              const n = parseFloat(s);
              if (!isNaN(n)) onChange({ kind: 'fixed', amount: n });
            }}
            onBlur={() => {
              const n = parseFloat(raw);
              if (isNaN(n)) { setRaw(''); onChange({ kind: 'fixed', amount: 0 }); }
            }}
            className="flex-1 border border-gray-200 rounded-lg px-2 py-1.5 text-xs bg-gray-50 focus:outline-none focus:border-blue-400 font-mono"
          />
        )}
        {onRemove && (
          <button onClick={onRemove} className="text-gray-300 hover:text-red-400 transition-colors opacity-0 group-hover:opacity-100">✕</button>
        )}
      </div>
      {term.kind === 'range' && (
        <div className="mt-2 ml-6">
          <BracketsTable brackets={term.brackets} onChange={brackets => onChange({ ...term, brackets })} />
        </div>
      )}
    </div>
  );
}

function FormulaEditor({ params, onChange, dataSources }: {
  params: Extract<Conclusion['params'], { kind: ConclusionType.Formula }>;
  onChange: (p: Extract<Conclusion['params'], { kind: ConclusionType.Formula }>) => void;
  dataSources: DataSource[];
}) {
  const numericFields = numericFieldsOf(dataSources);

  function updateMultiplier(i: number, t: FormulaTerm) {
    const multipliers = params.multipliers.map((m, idx) => idx === i ? t : m);
    onChange({ ...params, multipliers });
  }
  function updateAddition(i: number, t: FormulaTerm) {
    const additions = params.additions.map((a, idx) => idx === i ? t : a);
    onChange({ ...params, additions });
  }

  return (
    <div className="space-y-3">
      <div className="space-y-2">
        <p className="text-xs font-medium text-gray-500">Base</p>
        <TermRow term={params.base} onChange={base => onChange({ ...params, base })} numericFields={numericFields} label="" />
      </div>

      <div className="space-y-2">
        <p className="text-xs font-medium text-gray-500">× Multiplicateurs</p>
        {params.multipliers.map((m, i) => (
          <TermRow key={i} term={m} label="×" onChange={t => updateMultiplier(i, t)}
            onRemove={() => onChange({ ...params, multipliers: params.multipliers.filter((_, j) => j !== i) })}
            numericFields={numericFields} />
        ))}
        <button
          onClick={() => onChange({ ...params, multipliers: [...params.multipliers, { kind: 'fixed', amount: 1 }] })}
          className="text-xs text-blue-500 hover:text-blue-700 transition-colors"
        >+ Ajouter un multiplicateur</button>
      </div>

      <div className="space-y-2">
        <p className="text-xs font-medium text-gray-500">+ Additions</p>
        {params.additions.map((a, i) => (
          <TermRow key={i} term={a} label="+" onChange={t => updateAddition(i, t)}
            onRemove={() => onChange({ ...params, additions: params.additions.filter((_, j) => j !== i) })}
            numericFields={numericFields} />
        ))}
        <button
          onClick={() => onChange({ ...params, additions: [...params.additions, { kind: 'fixed', amount: 0 }] })}
          className="text-xs text-blue-500 hover:text-blue-700 transition-colors"
        >+ Ajouter une addition</button>
      </div>
    </div>
  );
}

// Editable bracket grid (Min ≥ / Max < / Montant), shared by the Range
// conclusion and the `range` formula term.
function BracketsTable({ brackets, onChange }: { brackets: RangeBracket[]; onChange: (b: RangeBracket[]) => void }) {
  const update = (i: number, b: RangeBracket) => onChange(brackets.map((x, j) => (j === i ? b : x)));
  return (
    <div>
      <div className="grid grid-cols-[1fr_1fr_1fr_1.5rem] gap-1.5 px-1">
        <span className="text-xs text-gray-400 text-center">Min (≥)</span>
        <span className="text-xs text-gray-400 text-center">Max (&lt;)</span>
        <span className="text-xs text-gray-400 text-center">Montant</span>
        <span />
      </div>
      <div className="space-y-1.5">
        {brackets.map((b, i) => (
          <div key={i} className="grid grid-cols-[1fr_1fr_1fr_1.5rem] gap-1.5 items-center">
            <input type="number" placeholder="—" value={b.min ?? ''}
              onChange={e => update(i, { ...b, min: e.target.value !== '' ? Number(e.target.value) : undefined })}
              className="border border-gray-200 rounded-lg px-2 py-1.5 text-sm text-center bg-gray-50 focus:outline-none focus:border-blue-400" />
            <input type="number" placeholder="—" value={b.max ?? ''}
              onChange={e => update(i, { ...b, max: e.target.value !== '' ? Number(e.target.value) : undefined })}
              className="border border-gray-200 rounded-lg px-2 py-1.5 text-sm text-center bg-gray-50 focus:outline-none focus:border-blue-400" />
            <input type="number" placeholder="0" value={b.amount || ''}
              onChange={e => update(i, { ...b, amount: Number(e.target.value) || 0 })}
              className="border border-gray-200 rounded-lg px-2 py-1.5 text-sm text-center bg-gray-50 focus:outline-none focus:border-blue-400" />
            <button onClick={() => onChange(brackets.filter((_, j) => j !== i))} disabled={brackets.length <= 1}
              className="text-gray-300 hover:text-red-400 transition-colors disabled:opacity-0 text-base leading-none">✕</button>
          </div>
        ))}
      </div>
      <button onClick={() => onChange([...brackets, { amount: 0 }])}
        className="mt-2 text-xs text-blue-500 hover:text-blue-700 transition-colors">+ Ajouter une tranche</button>
    </div>
  );
}

function RangeEditor({ params, onChange, dataSources }: {
  params: Extract<Conclusion['params'], { kind: ConclusionType.Range }>;
  onChange: (p: Extract<Conclusion['params'], { kind: ConclusionType.Range }>) => void;
  dataSources: DataSource[];
}) {
  const numericFields = numericFieldsOf(dataSources);

  return (
    <div className="space-y-4">
      <div>
        <p className="text-xs font-medium text-gray-500 mb-1.5">Champ évalué</p>
        <select
          value={params.field}
          onChange={e => onChange({ ...params, field: e.target.value })}
          className="w-full border border-gray-200 rounded-lg px-2 py-1.5 text-sm bg-gray-50 focus:outline-none focus:border-blue-400"
        >
          <option value="">— champ —</option>
          {withCurrentField(numericFields, params.field).map(f => <option key={f.name} value={f.name}>{f.label}</option>)}
        </select>
      </div>

      <div>
        <p className="text-xs font-medium text-gray-500 mb-1.5">Tranches</p>
        <BracketsTable brackets={params.brackets} onChange={brackets => onChange({ ...params, brackets })} />
      </div>
    </div>
  );
}

function ModifierEditor({ params, onChange }: {
  params: Extract<Conclusion['params'], { kind: ConclusionType.Modifier }>;
  onChange: (p: Extract<Conclusion['params'], { kind: ConclusionType.Modifier }>) => void;
}) {
  const [raw, setRaw] = useState(() => params.value !== 0 ? String(params.value) : '');

  const OPERATIONS = [
    { op: 'multiply' as const, label: '×' },
    { op: 'add'      as const, label: '+' },
    { op: 'subtract' as const, label: '−' },
  ];

  return (
    <div className="space-y-4">
      <div>
        <p className="text-xs font-medium text-gray-500 mb-2">Opération</p>
        <div className="flex gap-2">
          {OPERATIONS.map(({ op, label }) => (
            <button
              key={op}
              onClick={() => onChange({ ...params, operation: op })}
              className={`w-10 h-10 rounded-lg border text-base font-semibold transition-colors ${
                params.operation === op
                  ? 'border-blue-500 bg-blue-50 text-blue-600'
                  : 'border-gray-200 text-gray-400 hover:border-gray-300 hover:text-gray-600'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div>
        <p className="text-xs font-medium text-gray-500 mb-1.5">
          {params.operation === 'multiply' ? 'Coefficient' : 'Montant'}
        </p>
        <div className="flex items-center gap-2">
          <input
            type="text"
            inputMode="decimal"
            value={raw}
            placeholder={params.operation === 'multiply' ? 'ex: 1.2' : 'ex: 200'}
            onChange={e => {
              const s = e.target.value;
              setRaw(s);
              const n = parseFloat(s);
              if (!isNaN(n)) onChange({ ...params, value: n });
            }}
            onBlur={() => {
              const n = parseFloat(raw);
              if (isNaN(n)) { setRaw(''); onChange({ ...params, value: 0 }); }
            }}
            className="w-32 border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-400 bg-gray-50 focus:bg-white transition-colors font-mono"
          />
          {params.operation !== 'multiply' && <span className="text-gray-400 text-sm">€</span>}
        </div>
      </div>
    </div>
  );
}

export function ConclusionForm({ conclusion, onChange, dataSourceId }: Props) {
  const [previewAmount, setPreviewAmount] = useState(10000);
  const { data: allDataSources = [] } = useQuery<DataSource[]>({
    queryKey: ['data-sources'],
    queryFn: getDataSources,
  });

  const dataSources = dataSourceId !== undefined
    ? allDataSources.filter(d => d.id === dataSourceId)
    : allDataSources;

  const kind        = conclusion.params.kind;
  const needsAmount = kind === ConclusionType.Formula || kind === ConclusionType.Modifier;
  const commission  = computePreview(conclusion.params, previewAmount);

  return (
    <div>
      {/* Type tabs */}
      <div className="grid grid-cols-4 border-b border-gray-100">
        {TABS.map(tab => (
          <button
            key={tab.kind}
            onClick={() => onChange({ params: DEFAULTS[tab.kind], ...(tab.kind !== ConclusionType.Modifier && conclusion.aggregate ? { aggregate: conclusion.aggregate } : {}) })}
            className={`py-3 text-sm font-medium transition-colors border-b-2 -mb-px ${
              kind === tab.kind
                ? 'border-blue-500 text-blue-600'
                : 'border-transparent text-gray-400 hover:text-gray-600'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Inputs */}
      <div className="p-5 space-y-4">
        {kind === ConclusionType.Fixed && (
          <NumInput
            value={(conclusion.params as { amount: number }).amount}
            onChange={v => onChange({ ...conclusion, params: { kind: ConclusionType.Fixed, amount: v } })}
            placeholder="Montant"
            suffix="€"
            className="w-full"
          />
        )}

        {kind === ConclusionType.Formula && (
          <FormulaEditor
            params={conclusion.params as Extract<Conclusion['params'], { kind: ConclusionType.Formula }>}
            onChange={params => onChange({ ...conclusion, params })}
            dataSources={dataSources}
          />
        )}

        {kind === ConclusionType.Range && (
          <RangeEditor
            params={conclusion.params as Extract<Conclusion['params'], { kind: ConclusionType.Range }>}
            onChange={params => onChange({ ...conclusion, params })}
            dataSources={dataSources}
          />
        )}

        {kind === ConclusionType.Modifier && (
          <ModifierEditor
            params={conclusion.params as Extract<Conclusion['params'], { kind: ConclusionType.Modifier }>}
            onChange={params => onChange({ ...conclusion, params })}
          />
        )}

        {/* Agrégation par ligne (conclusions productrices seulement) */}
        {kind !== ConclusionType.Modifier && (
          <div className="mt-2 pt-4 border-t border-gray-100">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={conclusion.aggregate === 'sum'}
                onChange={e => onChange({ ...conclusion, aggregate: e.target.checked ? 'sum' : undefined })}
                className="mt-0.5"
              />
              <span className="text-sm text-gray-700">
                Appliquer à <b>chaque ligne</b> qui remplit les conditions et <b>sommer</b>
                <span className="block text-xs text-gray-400 mt-0.5">
                  Ex. « 150 × quantité » par ligne split → Σ sur toutes les lignes split. Nécessite ≥1 condition sur un champ <code>lines.*</code> (sinon calcul sur une seule ligne).
                </span>
              </span>
            </label>
          </div>
        )}

        {/* Preview */}
        <div className="mt-2 pt-4 border-t border-gray-100">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-widest mb-3">Aperçu</p>
          <div className="flex items-center gap-3">
            {needsAmount && (
              <>
                <span className="text-sm text-gray-400 shrink-0">
                  {kind === ConclusionType.Modifier ? 'Commission de' : 'Pour'}
                </span>
                <NumInput
                  value={previewAmount}
                  onChange={setPreviewAmount}
                  placeholder="Montant"
                  className="w-32"
                />
                <span className="text-sm text-gray-400 shrink-0">€ →</span>
              </>
            )}
            {!needsAmount && <span className="text-sm text-gray-400">Commission →</span>}
            <span className="text-lg font-semibold text-blue-600">{fmt(commission)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
