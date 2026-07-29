import { useState, useMemo, type KeyboardEvent } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import { statementsApi, type Statement, type StatementStatus, type FeeItem } from '../api/statements';
import type { EstimateLineItem } from '../api/commercial';
import { useAuth } from '../hooks/useAuth';
import { PERM, can } from '../auth/perms';
import { RefusalPanel, type RefusalPayload } from '../components/RefusalPanel';

const EMPTY_EST: Record<string, EstimateLineItem[]> = {};

const STATUS_LABELS: Record<StatementStatus, string> = {
  generated: 'À valider',
  validated: 'Validé (à accepter)',
  contested: 'Contesté',
  accepted:  'Accepté (à contrôler)',
  approved:  'Approuvé — contrôle de gestion (facture attendue)',
  paying:    'À mettre en paiement',
  paid:      'Payé',
};

const STATUS_COLORS: Record<StatementStatus, string> = {
  generated: 'bg-gray-100 text-gray-600',
  validated: 'bg-amber-50 text-amber-700',
  contested: 'bg-red-50 text-red-600',
  accepted:  'bg-blue-50 text-blue-600',
  approved:  'bg-indigo-50 text-indigo-600',
  paying:    'bg-purple-50 text-purple-600',
  paid:      'bg-green-50 text-green-700',
};

// Transition « suivante » pilotée par le MANAGER via /status. Ne concerne plus que
// generated → validated : l'acceptation est faite par le commercial, la revalidation d'un
// contesté passe par /revalidate (routée), et le 2e contrôle + paiement sont réservés au DAF.
const NEXT_STATUS: Partial<Record<StatementStatus, { status: StatementStatus; label: string; color: string }>> = {
  generated: { status: 'validated',  label: 'Valider',              color: 'bg-amber-500 hover:bg-amber-600 text-white' },
};

function fmt(n: number) {
  return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
}

function fmtDate(s: string) {
  return new Date(s).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
}

// Montant avec centimes (pour le détail du calcul, façon simulateur).
function eur2(n: number) {
  return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
}

// Sous-ligne d'infos d'une commission : client + date de pose, puis les identifiants CRM
// (devis, projet, contact) et la catégorie d'activité — traçabilité manager & commercial.
// Fiche projet sur le CRM (crm.groupeverlaine.net) — ouvre la fiche contact/projet.
const crmProjectUrl = (idProject: number) => `https://crm.groupeverlaine.net/crm/contact.php?id_project=${idProject}`;

// Libellé de la date d'éligibilité affichée à droite du nom. PV/PAC = pose du projet ;
// ITE = accord mairie / acompte (jamais la pose). Null (anciennes lignes) → « Pose ».
function installDateLabel(kind: FeeItem['installDateKind']): string {
  switch (kind) {
    case 'mairie':  return 'Accord mairie';
    case 'acompte': return 'Acompte';
    default:        return 'Pose';
  }
}

function FeeLineMeta({ item }: { item: FeeItem }) {
  // Chaque « part » est un nœud (le projet est un LIEN vers le CRM, le reste du texte).
  const parts: React.ReactNode[] = [];
  if (item.dealProjectId != null) parts.push(<>Devis #{item.dealProjectId}</>);
  if (item.crmProjectId != null) parts.push(
    <a
      href={crmProjectUrl(item.crmProjectId)}
      target="_blank"
      rel="noreferrer"
      onClick={e => e.stopPropagation()}
      className="text-blue-400 hover:text-blue-600 hover:underline"
      title="Ouvrir le projet sur le CRM"
    >Projet #{item.crmProjectId} ↗</a>,
  );
  if (item.contactId != null) parts.push(<>Contact #{item.contactId}</>);
  if (item.categories && item.categories.length) parts.push(<>{item.categories.join(', ')}</>);
  return (
    <>
      {(item.contactName || item.installDate) && (
        <span className="block text-xs text-gray-400 mt-0.5">
          {item.contactName}{item.contactName && item.installDate ? ' · ' : ''}{item.installDate ? `${installDateLabel(item.installDateKind)} ${fmtDate(item.installDate)}` : ''}
        </span>
      )}
      {parts.length > 0 && (
        <span className="block text-[11px] text-gray-300 mt-0.5 tabular-nums">
          {parts.map((p, i) => <span key={i}>{i > 0 ? '  ·  ' : ''}{p}</span>)}
        </span>
      )}
      {item.disputeComment && (
        <span className="block text-[11px] font-medium text-red-600 mt-1">
          ⚠ Contesté par le commercial{item.disputeAmount != null ? ` — propose ${fmt(item.disputeAmount)} HT` : ''} : « {item.disputeComment} »
        </span>
      )}
    </>
  );
}

// Reconstitue les étapes du calcul d'une ligne (règles → HT → TVA → TTC),
// comme le « Détail des calculs » du simulateur.
function buildSteps(item: FeeItem, vat: boolean): string[] {
  const steps: string[] = [];
  const rules = item.rulesDetail ?? [];
  if (rules.length > 0) {
    for (const r of rules) {
      let detail: string;
      if (r.op === 'multiply')      detail = `× ${(r.value ?? 1).toLocaleString('fr-FR')} → ${eur2(r.commission)}`;
      else if (r.op === 'add')      detail = `+ ${eur2(r.value ?? r.commission)}`;
      else if (r.op === 'subtract') detail = `− ${eur2(r.value ?? Math.abs(r.commission))}`;
      else if (r.terms && r.terms.length) {
        // Règle productrice à formule : on montre les termes résolus
        // (« 60 × 16 = 960 »). Générique — aucune unité métier en dur.
        const nf = (n: number) => n.toLocaleString('fr-FR', { maximumFractionDigits: 2 });
        const factors = r.terms.filter(t => t.role !== 'addition').map(t => nf(t.value));
        const adds    = r.terms.filter(t => t.role === 'addition').map(t => nf(t.value));
        const expr = factors.join(' × ') + adds.map(a => ` + ${a}`).join('');
        detail = `${expr} = ${eur2(r.commission)}`;
      }
      else                          detail = eur2(r.commission);
      steps.push(`${r.ruleName} : ${detail}`);
    }
    steps.push(`Commission HT : ${eur2(item.amount)}`);
  } else {
    steps.push(`Commission libre saisie : ${eur2(item.amount)} HT`);
  }
  if (vat) {
    steps.push(`TVA 20% : ${eur2(item.amount * 0.2)}`);
    steps.push(`Commission TTC : ${eur2(item.amount * 1.2)}`);
  } else {
    steps.push(`Non assujetti à la TVA → payé en HT : ${eur2(item.amount)}`);
  }
  return steps;
}

// Panneau déroulant : à gauche les lignes du devis (postes produits, pour
// vérifier la commission), à droite le détail du calcul en étapes numérotées.
function CalcDetail({ item, vat, estimateItems, canEdit, isEditing, isPending, onStartEdit, onSave, onCancel }: {
  item: FeeItem;
  vat: boolean;
  estimateItems?: EstimateLineItem[];
  canEdit: boolean;
  isEditing: boolean;
  isPending: boolean;
  onStartEdit: () => void;
  onSave: (amount: number, comment: string) => void;
  onCancel: () => void;
}) {
  const steps = buildSteps(item, vat);
  const hasLines = !!estimateItems && estimateItems.length > 0;
  return (
    <div className="px-5 py-4 bg-blue-50/40 border-t border-blue-100/60">
      <div className={hasLines ? 'grid md:grid-cols-2 gap-4 items-start' : ''}>
        {hasLines && (
          <div className="bg-white rounded-xl ring-1 ring-gray-100 p-4">
            <p className="text-[11px] font-semibold text-gray-400 uppercase tracking-wide">Lignes du devis</p>
            <div className="space-y-1">
              {estimateItems!.map(li => (
                <div key={li.id} className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="text-gray-600 truncate" title={li.material_name || li.operation_type_name}>{li.material_name || li.operation_type_name || '—'}</span>
                  <span className="tabular-nums text-gray-400 shrink-0">{fmt(li.total_ht)}</span>
                </div>
              ))}
            </div>
            {item.totalTtc != null && (
              <div className="flex items-baseline justify-between gap-3 text-sm mt-2.5 pt-2.5 border-t border-gray-100 font-medium">
                <span className="text-gray-500">Total devis</span>
                <span className="tabular-nums text-gray-700 shrink-0">{fmt(item.totalTtc)} TTC</span>
              </div>
            )}
          </div>
        )}
        <div className="bg-white rounded-xl ring-1 ring-gray-100 p-4">
          <p className="text-[11px] font-semibold text-gray-400 uppercase tracking-wide mb-2.5">Détail du calcul</p>
          <ol className="space-y-1.5">
            {steps.map((s, i) => (
              <li key={i} className="flex items-center gap-2.5 text-sm text-gray-700">
                <span className="shrink-0 w-5 h-5 rounded-full bg-blue-600 text-white text-[11px] font-semibold flex items-center justify-center tabular-nums">{i + 1}</span>
                <span>{s}</span>
              </li>
            ))}
          </ol>
          {isEditing ? (
            <FeeItemEditForm item={item} isPending={isPending} onSave={onSave} onCancel={onCancel} />
          ) : (
            <>
              {item.adjustmentComment && (
                <p className="mt-2.5 text-xs text-amber-600">✎ Ajusté (origine {eur2(item.computedAmount ?? item.amount)}) — {item.adjustmentComment}</p>
              )}
              {canEdit && (
                <button onClick={onStartEdit} className="mt-2.5 text-xs font-medium text-blue-500 hover:text-blue-700 transition-colors">
                  ✎ Modifier le montant
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// Formulaire de surcharge (montant HT + justification), affiché DANS le panneau
// « Détail du calcul » (même section que le recap des règles).
function FeeItemEditForm({ item, isPending, onSave, onCancel }: {
  item: FeeItem;
  isPending: boolean;
  onSave: (amount: number, comment: string) => void;
  onCancel: () => void;
}) {
  const [amount, setAmount]   = useState(String(item.amount));
  const [comment, setComment] = useState(item.adjustmentComment ?? '');
  const amt   = Number(amount.replace(',', '.'));
  const valid = Number.isFinite(amt) && comment.trim().length > 0;
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && valid) onSave(amt, comment.trim());
    if (e.key === 'Escape') onCancel();
  };
  return (
    <div className="mt-3 pt-3 border-t border-gray-100">
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1">
          <label className="text-[11px] font-medium text-gray-400 uppercase tracking-wide">Montant HT</label>
          <div className="relative">
            <input
              type="text"
              inputMode="decimal"
              value={amount}
              autoFocus
              onChange={e => setAmount(e.target.value)}
              onKeyDown={onKey}
              className="w-32 h-9 rounded-lg border border-gray-200 bg-white pl-3 pr-7 text-sm tabular-nums shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 transition-all"
            />
            <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 text-sm">€</span>
          </div>
        </div>
        <div className="flex flex-col gap-1 flex-1 min-w-48">
          <label className="text-[11px] font-medium text-gray-400 uppercase tracking-wide">Justification</label>
          <input
            type="text"
            value={comment}
            onChange={e => setComment(e.target.value)}
            onKeyDown={onKey}
            placeholder="Raison de l'ajustement…"
            className="w-full h-9 rounded-lg border border-gray-200 bg-white px-3 text-sm shadow-sm placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 transition-all"
          />
        </div>
        <button
          disabled={!valid || isPending}
          onClick={() => onSave(amt, comment.trim())}
          className="h-9 px-4 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white shadow-sm disabled:opacity-40 disabled:cursor-default transition-colors"
        >
          {isPending ? '…' : 'Enregistrer'}
        </button>
        <button onClick={onCancel} className="h-9 px-3 text-sm text-gray-400 hover:text-gray-600 transition-colors">Annuler</button>
      </div>
      <p className="mt-2 text-[11px] text-gray-400">
        Montant calculé par le moteur : <span className="tabular-nums">{fmt(item.computedAmount ?? item.amount)}</span> — conservé comme référence.
      </p>
    </div>
  );
}

// Chevron d'ouverture d'accordéon.
function ExpandChevron({ open }: { open: boolean }) {
  return (
    <svg className={`w-3.5 h-3.5 shrink-0 transition-transform ${open ? 'rotate-90 text-gray-500' : 'text-gray-300'}`} viewBox="0 0 20 20" fill="currentColor">
      <path fillRule="evenodd" d="M7.293 14.707a1 1 0 010-1.414L10.586 10 7.293 6.707a1 1 0 011.414-1.414l4 4a1 1 0 010 1.414l-4 4a1 1 0 01-1.414 0z" clipRule="evenodd" />
    </svg>
  );
}


function AddFeeItemForm({ statementId, onDone }: { statementId: number; onDone: () => void }) {
  const queryClient = useQueryClient();
  const [label, setLabel]   = useState('');
  const [amount, setAmount] = useState('');

  const mutation = useMutation({
    mutationFn: () => statementsApi.addFeeItem(statementId, label, Number(amount)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['statement', statementId] });
      setLabel(''); setAmount(''); onDone();
    },
  });

  const valid = label.trim().length > 0 && Number(amount) !== 0;

  return (
    <div className="flex items-center gap-2 bg-gray-50 rounded-xl px-4 py-3">
      <input
        placeholder="Libellé (ex: Bonus Q1)"
        value={label}
        onChange={e => setLabel(e.target.value)}
        className="flex-1 border border-gray-200 rounded-lg px-3 py-1.5 text-sm bg-white focus:outline-none focus:border-blue-400 transition-colors"
      />
      <input
        type="number"
        placeholder="Montant €"
        value={amount}
        onChange={e => setAmount(e.target.value)}
        className="w-32 border border-gray-200 rounded-lg px-3 py-1.5 text-sm bg-white focus:outline-none focus:border-blue-400 transition-colors"
      />
      <button
        onClick={() => mutation.mutate()}
        disabled={!valid || mutation.isPending}
        className="bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-sm font-medium px-3 py-1.5 rounded-lg transition-colors"
      >
        Ajouter
      </button>
      <button onClick={onDone} className="text-sm text-gray-400 hover:text-gray-600 px-1 transition-colors">
        Annuler
      </button>
    </div>
  );
}

export function StatementDetailPage() {
  const { id }      = useParams<{ id: string }>();
  const navigate    = useNavigate();
  const queryClient = useQueryClient();
  const statementId = Number(id);

  const { identity } = useAuth();
  // 2e contrôle DAF (approuver/refuser) + déblocage facture OCR = permission fees.control.
  const canControl = can(identity?.perms, PERM.CONTROL);
  // Purge manuelle (outil pilote) = permission dédiée fees.purge.
  const canPurge = can(identity?.perms, PERM.PURGE);

  const [showAddItem,  setShowAddItem]  = useState(false);
  const [editingItemId, setEditingItemId] = useState<number | null>(null);
  const [actionErr,    setActionErr]    = useState<string | null>(null);   // erreurs valider/éditer
  const [dafRefusing,  setDafRefusing]  = useState(false);   // panneau de refus DAF (par ligne)

  const { data: statement, isLoading } = useQuery<Statement>({
    queryKey: ['statement', statementId],
    queryFn:  () => statementsApi.get(statementId),
    enabled:  !isNaN(statementId),
  });

  // Noms clients résolus en live depuis le CRM (les fee_items ne stockent pas le
  // nom — seulement contact_id). Même mécanisme que la vue commercial (/enrich).
  const { data: enriched = [] } = useQuery({
    queryKey: ['statement-enrich', statementId],
    queryFn:  () => statementsApi.enrich(statementId),
    enabled:  !!statement && statement.items.length > 0,
  });
  const contactNameById = useMemo(() => {
    const m = new Map<number, string>();
    for (const e of enriched) if (e.contactId != null && e.contactName) m.set(e.contactId, e.contactName);
    return m;
  }, [enriched]);

  // Lignes des devis (postes produits) par project_id — pour vérifier les commissions.
  const { data: estimateItemsRaw = EMPTY_EST } = useQuery({
    queryKey: ['statement-estimate-items', statementId],
    queryFn:  () => statementsApi.estimateItems(statementId),
    enabled:  !!statement && statement.items.length > 0,
  });
  const estimateItemsByProject = useMemo(() => {
    const m = new Map<number, EstimateLineItem[]>();
    for (const [k, v] of Object.entries(estimateItemsRaw)) m.set(Number(k), v);
    return m;
  }, [estimateItemsRaw]);

  const { dealGroups, globalFeeItems, manualFeeItems } = useMemo(() => {
    if (!statement) return { dealGroups: [], globalFeeItems: [] as FeeItem[], manualFeeItems: [] as FeeItem[] };
    const dealMap = new Map<number, { dealName: string; items: FeeItem[] }>();
    const globalFeeItems: FeeItem[] = [];
    const manualFeeItems: FeeItem[] = [];
    for (const raw of statement.items) {
      // Injecte le nom client résolu (live) si le fee_item ne le stocke pas.
      const item: FeeItem = raw.contactName || raw.contactId == null
        ? raw
        : { ...raw, contactName: contactNameById.get(raw.contactId) ?? null };
      if (item.type === 'manual') {
        manualFeeItems.push(item);
      } else if (item.dealProjectId !== null) {
        if (!dealMap.has(item.dealProjectId)) {
          dealMap.set(item.dealProjectId, { dealName: item.dealName ?? `Deal #${item.dealProjectId}`, items: [] });
        }
        dealMap.get(item.dealProjectId)!.items.push(item);
      } else {
        globalFeeItems.push(item);
      }
    }
    return { dealGroups: Array.from(dealMap.entries()).map(([id, v]) => ({ dealProjectId: id, ...v })), globalFeeItems, manualFeeItems };
  }, [statement, contactNameById]);

  const statusMutation = useMutation({
    mutationFn: (status: StatementStatus) => statementsApi.updateStatus(statementId, status),
    onSuccess: () => { setActionErr(null); queryClient.invalidateQueries({ queryKey: ['statement', statementId] }); },
    onError: (e: Error) => setActionErr(e.message),   // sinon « Valider » échouait en SILENCE
  });

  // DAF débloque une facture recalée par l'OCR (bypass) : la facture garée devient officielle.
  const forceValidateMutation = useMutation({
    mutationFn: (reason: string) => statementsApi.forceValidateInvoice(statementId, reason),
    onSuccess: () => { setActionErr(null); queryClient.invalidateQueries({ queryKey: ['statement', statementId] }); },
    onError: (e: Error) => setActionErr(e.message),
  });

  const invalidate = () => { setActionErr(null); queryClient.invalidateQueries({ queryKey: ['statement', statementId] }); };
  // Manager revalide un contesté (routé selon l'origine : commercial → validated, daf → accepted).
  const revalidateMutation = useMutation({
    mutationFn: () => statementsApi.revalidate(statementId),
    onSuccess: invalidate, onError: (e: Error) => setActionErr(e.message),
  });
  // DAF, 2e contrôle : valide (→ approved) / refuse (→ contested[daf]).
  const approveMutation = useMutation({
    mutationFn: () => statementsApi.approve(statementId),
    onSuccess: invalidate, onError: (e: Error) => setActionErr(e.message),
  });
  const dafRefuseMutation = useMutation({
    mutationFn: (payload: RefusalPayload) => statementsApi.dafRefuse(statementId, payload),
    onSuccess: () => { setDafRefusing(false); invalidate(); }, onError: (e: Error) => setActionErr(e.message),
  });
  // Revue de la facture déposée (dernière garde avant export SEPA) : valider / rejeter.
  const approveInvoiceMutation = useMutation({
    mutationFn: () => statementsApi.approveInvoice(statementId),
    onSuccess: invalidate, onError: (e: Error) => setActionErr(e.message),
  });
  const rejectInvoiceMutation = useMutation({
    mutationFn: (comment: string) => statementsApi.rejectInvoice(statementId, comment),
    onSuccess: invalidate, onError: (e: Error) => setActionErr(e.message),
  });
  // Purge manuelle (outil pilote) : supprime le relevé + ses fees, puis retour à la liste.
  const purgeMutation = useMutation({
    mutationFn: () => statementsApi.purge(statementId),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['statements'] }); navigate('/statements'); },
    onError: (e: Error) => setActionErr(e.message),
  });

  // Admin surcharge le montant d'une ligne (avec justification) sur un relevé à valider.
  const editItemMutation = useMutation({
    mutationFn: ({ itemId, amount, comment }: { itemId: number; amount: number; comment: string }) =>
      statementsApi.editFeeItem(statementId, itemId, amount, comment),
    onSuccess: () => {
      setActionErr(null);
      queryClient.invalidateQueries({ queryKey: ['statement', statementId] });
      setEditingItemId(null);
    },
    onError: (e: Error) => setActionErr(e.message),   // édition de montant qui échouait en silence
  });

  // Supprime une ligne (relevé éditable) → le devis redevient « en attente » (live).
  const deleteItemMutation = useMutation({
    mutationFn: (itemId: number) => statementsApi.deleteFeeItem(statementId, itemId),
    onSuccess: () => { setActionErr(null); queryClient.invalidateQueries({ queryKey: ['statement', statementId] }); },
    onError: (e: Error) => setActionErr(e.message),
  });

  // Coche « lu/vérifié » par ligne (aide à la revue). Mise à jour optimiste pour
  // une coche instantanée, sans attendre le réseau.
  const reviewMutation = useMutation({
    mutationFn: ({ itemId, reviewed }: { itemId: number; reviewed: boolean }) =>
      statementsApi.setItemReviewed(statementId, itemId, reviewed),
    onMutate: async ({ itemId, reviewed }) => {
      await queryClient.cancelQueries({ queryKey: ['statement', statementId] });
      const prev = queryClient.getQueryData<Statement>(['statement', statementId]);
      if (prev) {
        queryClient.setQueryData<Statement>(['statement', statementId], {
          ...prev,
          items: prev.items.map(it => (it.id === itemId ? { ...it, reviewed } : it)),
        });
      }
      return { prev };
    },
    onError: (_e, _v, ctx) => { if (ctx?.prev) queryClient.setQueryData(['statement', statementId], ctx.prev); },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['statement', statementId] }),
  });

  // Actions MANAGER (éditer/supprimer/ajouter une ligne, valider, revalider) = permission
  // fees.statements.manage, ET seulement tant que le relevé est À VALIDER ou contesté. Un
  // fee controller (fees.control seul) n'a PAS cette permission → il ne voit pas ces actions
  // (le back les refusait déjà en 403 ; on aligne le front pour ne pas les afficher).
  const canManageStmt = can(identity?.perms, PERM.STATEMENTS);
  const canEdit = canManageStmt && (statement?.status === 'generated' || statement?.status === 'contested');
  // Cocher « vérifié » : le manager pendant sa revue (canEdit) OU le fee controller à son 2e
  // contrôle (relevé 'accepted' + permission control). Les coches sont réinitialisées à chaque étape.
  const canReview = canEdit || (statement?.status === 'accepted' && canControl);
  // colSpan du détail replié = colonnes visibles : libellé + montant (+ édition si canEdit)
  // (+ vérifié si canReview). La colonne « Vérifié » disparaît quand il n'y a pas de
  // validation à faire (fee payer, ou statut non-actionnable) → pas de colonne vide.
  const detailColSpan = 2 + (canEdit ? 1 : 0) + (canReview ? 1 : 0);
  const nextStep = statement ? NEXT_STATUS[statement.status] : undefined;
  // Toutes les lignes doivent être vérifiées avant de pouvoir valider/revalider/approuver.
  const allReviewed = !!statement && statement.items.length > 0 && statement.items.every(i => i.reviewed);

  const allItems = statement?.items ?? [];
  const [expanded, setExpanded] = useState<Set<number>>(new Set());

  function toggleExpand(itemId: number) {
    setExpanded(prev => { const n = new Set(prev); n.has(itemId) ? n.delete(itemId) : n.add(itemId); return n; });
  }

  // Coche « vérifié » : quand on VALIDE une ligne (reviewed → true), on referme
  // automatiquement son panneau déplié (revue terminée → on passe à la suivante).
  function toggleReviewed(item: FeeItem) {
    const next = !item.reviewed;
    reviewMutation.mutate({ itemId: item.id, reviewed: next });
    if (next) setExpanded(prev => { const n = new Set(prev); n.delete(item.id); return n; });
  }

  // Lance l'édition d'une ligne : on déplie son panneau (le formulaire de
  // surcharge vit DANS le « Détail du calcul ») et on passe en mode édition.
  function startEdit(itemId: number) {
    setExpanded(prev => new Set(prev).add(itemId));
    setEditingItemId(itemId);
  }

  const totalHt = allItems.reduce((s, i) => s + i.amount, 0);
  // Statut TVA effectif du payé (figé au dépôt facture, sinon live) → TTC vs HT.
  const vat     = statement?.vatEligible ?? true;
  const totalTtc = vat ? totalHt * 1.2 : totalHt;

  return (
    <div className="p-8">
      <div className="max-w-4xl mx-auto">

        <div className="flex items-center justify-between mb-6">
          <button
            onClick={() => navigate('/statements')}
            className="flex items-center gap-1.5 text-sm text-gray-400 hover:text-gray-600 transition-colors"
          >
            ← Statements
          </button>
          {/* Purge manuelle (outil PILOTE) — permission dédiée fees.purge, tout statut. */}
          {canPurge && statement && (
            <button
              onClick={() => {
                if (window.confirm(`Purger définitivement le relevé de ${statement.commercialName} (#${statement.id}) et TOUTES ses lignes de commission ?\n\nCette action est irréversible.`))
                  purgeMutation.mutate();
              }}
              disabled={purgeMutation.isPending}
              className="text-xs font-medium px-3 py-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 transition-colors disabled:opacity-40"
              title="Supprimer ce relevé et toutes ses fees (outil pilote)"
            >
              {purgeMutation.isPending ? '…' : '🗑 Purger le relevé'}
            </button>
          )}
        </div>

        {actionErr && (
          <div className="mb-4 flex items-start gap-2 px-4 py-3 rounded-lg bg-red-50 text-red-700 text-sm">
            <span className="flex-1">{actionErr}</span>
            <button onClick={() => setActionErr(null)} className="text-red-400 hover:text-red-600" aria-label="Fermer">✕</button>
          </div>
        )}

        {isLoading && (
          <div className="bg-white rounded-2xl border border-gray-100 p-16 text-center text-gray-300 text-sm">
            Chargement…
          </div>
        )}

        {!isLoading && statement && (
          <>
            {/* Header */}
            <div className="flex items-start justify-between mb-6">
              <div>
                <h1 className="text-2xl font-bold text-gray-900">{statement.commercialName}</h1>
                <p className="text-sm text-gray-400 mt-0.5">Créé le {fmtDate(statement.createdAt)}</p>
              </div>
              <div className="flex items-center gap-3">
                {/* Statut TVA du payé : figé après dépôt facture, sinon live. */}
                <span
                  title={statement.vatEligible === undefined
                    ? '' : (statement.invoicePath ? 'Figé au dépôt de la facture' : 'Statut live (modifiable tant que la facture n\'est pas déposée)')}
                  className={`text-xs font-medium px-3 py-1 rounded-full ${vat ? 'text-emerald-600 bg-emerald-50' : 'text-amber-700 bg-amber-50'}`}
                >
                  {vat ? 'Assujetti TVA' : 'Non assujetti à la TVA'}{statement.invoicePath ? ' · figé' : ''}
                </span>
                <span className={`text-sm font-medium px-3 py-1 rounded-full ${STATUS_COLORS[statement.status]}`}>
                  {statement.status === 'approved' && statement.invoicePath
                    ? (statement.invoiceReviewedAt ? 'Approuvé — prêt à payer' : 'Facture à valider')
                    : STATUS_LABELS[statement.status]}
                </span>
              </div>
            </div>

            {/* Motif de refus — origine commercial OU DAF (2e contrôle) */}
            {statement.status === 'contested' && (
              <div className="bg-red-50 border border-red-100 rounded-xl px-4 py-3 mb-6 text-sm text-red-700">
                <p className="font-medium">{statement.contestedBy === 'daf' ? 'Le contrôleur de gestion a refusé ce relevé au 2e contrôle.' : 'Le commercial a refusé ce relevé.'}</p>
                {statement.disputeComment && <p className="mt-1 text-red-600">Motif : « {statement.disputeComment} »</p>}
                <p className="mt-1 text-xs text-red-500">
                  {statement.contestedBy === 'daf'
                    ? 'Corrigez les lignes si besoin puis « Revalider » : le relevé repart directement en « accepté » (le commercial n\'est pas re-sollicité).'
                    : 'Corrigez les lignes si besoin puis « Revalider » pour le renvoyer au commercial.'}
                </p>
              </div>
            )}

            {/* Stats */}
            <div className="grid grid-cols-3 gap-4 mb-8">
              <div className="bg-white rounded-xl ring-1 ring-gray-100 p-5">
                <p className="text-xs font-medium text-gray-400 uppercase tracking-wide mb-1">Lignes</p>
                <p className="text-3xl font-bold text-gray-900 tabular-nums">{allItems.length}</p>
              </div>
              <div className="bg-white rounded-xl ring-1 ring-gray-100 p-5">
                <p className="text-xs font-medium text-gray-400 uppercase tracking-wide mb-1">Total HT</p>
                <p className="text-3xl font-bold text-gray-900 tabular-nums">{fmt(totalHt)}</p>
              </div>
              <div className="bg-white rounded-xl ring-1 ring-blue-100 p-5">
                <p className="text-xs font-medium text-blue-400 uppercase tracking-wide mb-1">{vat ? 'Total TTC' : 'À payer (HT)'}</p>
                <p className="text-3xl font-bold text-blue-600 tabular-nums">{fmt(totalTtc)}</p>
                <p className="text-[11px] text-gray-400 mt-1">{vat ? 'Assujetti TVA (20 %)' : 'Non assujetti à la TVA'}</p>
              </div>
            </div>

            {/* Fee items — organised by section */}
            <div className="bg-white rounded-2xl shadow-sm ring-1 ring-gray-100 overflow-hidden mb-4">
              <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
                <span className="flex items-baseline gap-2">
                  <span className="text-xs font-semibold text-gray-400 uppercase tracking-wide">Lignes de commission</span>
                  {canReview && statement.items.length > 0 && (
                    <span className="text-[11px] font-medium text-gray-400">
                      <span className={`font-semibold ${statement.items.every(i => i.reviewed) ? 'text-emerald-600' : 'text-gray-500'}`}>{statement.items.filter(i => i.reviewed).length}</span>/{statement.items.length} vérifiées
                    </span>
                  )}
                </span>
                {canEdit && !showAddItem && (
                  <button
                    onClick={() => setShowAddItem(true)}
                    className="text-xs text-blue-500 hover:text-blue-700 font-medium transition-colors"
                  >
                    + Ajouter manuellement
                  </button>
                )}
              </div>

              {showAddItem && (
                <div className="px-4 py-3 border-b border-gray-100">
                  <AddFeeItemForm statementId={statementId} onDone={() => setShowAddItem(false)} />
                </div>
              )}

              {statement.items.length === 0 && !showAddItem && (
                <div className="px-5 py-10 text-center text-gray-400 text-sm">Aucun fee item.</div>
              )}
              {(statement.items.length > 0 || showAddItem) && (
                <>
                  {/* — Commissions par devis — */}
                  {dealGroups.length > 0 && (
                    <>
                      <div className="px-5 py-2.5 bg-gray-50 border-b border-gray-100 flex items-center justify-between">
                        <span className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Commissions par devis</span>
                        {canReview && <span className="text-[10px] font-medium text-gray-400 uppercase tracking-wide">Vérifié</span>}
                      </div>
                      <table className="w-full text-sm border-collapse">
                        <tbody>
                          {dealGroups.flatMap(group =>
                            group.items.flatMap(item => [
                              <tr
                                key={item.id}
                                className="border-b border-gray-50 last:border-0 hover:bg-gray-50 transition-colors"
                              >
                                <td className="px-5 py-3.5 text-gray-700 cursor-pointer select-none" onClick={() => toggleExpand(item.id)}>
                                  <span className="inline-flex items-start gap-2">
                                    <span className="mt-0.5"><ExpandChevron open={expanded.has(item.id)} /></span>
                                    <span>
                                      <span className="block">{item.label}</span>
                                      <FeeLineMeta item={item} />
                                    </span>
                                  </span>
                                </td>
                                <td className="px-5 py-3.5 text-right">
                                  <div className="tabular-nums font-semibold text-gray-800">
                                    {fmt(item.amount)}<span className="ml-0.5 text-[10px] font-normal text-gray-300">HT</span>
                                    {item.adjustmentComment && (
                                      <span title={`Ajusté (origine ${fmt(item.computedAmount ?? item.amount)}) — ${item.adjustmentComment}`} className="ml-1 text-amber-500 cursor-help">✎</span>
                                    )}
                                  </div>
                                  {vat && <div className="tabular-nums text-xs text-gray-400">{fmt(item.amount * 1.2)} TTC</div>}
                                </td>
                                {canEdit && (
                                  <td className="px-4 py-3.5 text-right w-20" onClick={e => e.stopPropagation()}>
                                    <button onClick={() => startEdit(item.id)} className="text-gray-300 hover:text-blue-500 transition-colors" title="Modifier le montant">✎</button>
                                    <button
                                      onClick={() => { if (window.confirm(`Supprimer cette ligne (${item.label}) ?\n\nElle repartira dans les commissions « en attente ».`)) deleteItemMutation.mutate(item.id); }}
                                      disabled={deleteItemMutation.isPending}
                                      className="ml-2 text-gray-300 hover:text-red-500 transition-colors disabled:opacity-40"
                                      title="Supprimer la ligne (repart en attente)"
                                    >🗑</button>
                                  </td>
                                )}
                                {canReview && (
                                <td className="px-4 py-3.5 text-center w-12" onClick={e => e.stopPropagation()}>
                                  <button
                                    onClick={() => toggleReviewed(item)}
                                    title={item.reviewed ? 'Vérifié — cliquer pour décocher' : 'Marquer comme lu / vérifié'}
                                    className={`shrink-0 w-5 h-5 inline-flex items-center justify-center rounded-full text-[11px] leading-none transition-colors ${item.reviewed ? 'bg-emerald-500 text-white' : 'border border-gray-300 text-transparent hover:border-emerald-400'}`}
                                  >✓</button>
                                </td>
                                )}
                              </tr>,
                              expanded.has(item.id) && (
                                <tr key={`d${item.id}`}>
                                  <td colSpan={detailColSpan} className="p-0"><CalcDetail item={item} vat={vat} estimateItems={item.dealProjectId != null ? estimateItemsByProject.get(item.dealProjectId) : undefined} canEdit={canEdit} isEditing={editingItemId === item.id} isPending={editItemMutation.isPending} onStartEdit={() => startEdit(item.id)} onSave={(amount, comment) => editItemMutation.mutate({ itemId: item.id, amount, comment })} onCancel={() => setEditingItemId(null)} /></td>
                                </tr>
                              ),
                            ])
                          )}
                        </tbody>
                      </table>
                    </>
                  )}

                  {/* — Commissions globales — */}
                  {globalFeeItems.length > 0 && (
                    <>
                      <div className="px-5 py-2.5 bg-gray-50 border-b border-gray-100 border-t border-gray-100">
                        <span className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Commissions globales</span>
                      </div>
                      <table className="w-full text-sm border-collapse">
                        <tbody>
                          {globalFeeItems.flatMap(item => [
                            <tr
                              key={item.id}
                              className="border-b border-gray-50 last:border-0 hover:bg-gray-50 transition-colors"
                            >
                              <td className="px-5 py-3.5 text-gray-700 cursor-pointer select-none" onClick={() => toggleExpand(item.id)}>
                                <span className="inline-flex items-start gap-2">
                                  <span className="mt-0.5"><ExpandChevron open={expanded.has(item.id)} /></span>
                                  <span>
                                    <span className="block">{item.label}</span>
                                    <FeeLineMeta item={item} />
                                  </span>
                                </span>
                              </td>
                              <td className="px-5 py-3.5 text-right">
                                <div className="tabular-nums font-semibold text-gray-800">{fmt(item.amount)}<span className="ml-0.5 text-[10px] font-normal text-gray-300">HT</span></div>
                                {vat && <div className="tabular-nums text-xs text-gray-400">{fmt(item.amount * 1.2)} TTC</div>}
                              </td>
                              {canEdit && (
                                <td className="px-4 py-3.5 text-right w-20" onClick={e => e.stopPropagation()}>
                                  <button onClick={() => startEdit(item.id)} className="text-gray-300 hover:text-blue-500 transition-colors" title="Modifier le montant">✎</button>
                                  <button
                                    onClick={() => { if (window.confirm(`Supprimer cette ligne (${item.label}) ?\n\nElle repartira dans les commissions « en attente ».`)) deleteItemMutation.mutate(item.id); }}
                                    disabled={deleteItemMutation.isPending}
                                    className="ml-2 text-gray-300 hover:text-red-500 transition-colors disabled:opacity-40"
                                    title="Supprimer la ligne (repart en attente)"
                                  >🗑</button>
                                </td>
                              )}
                              {canReview && (
                              <td className="px-4 py-3.5 text-center w-12" onClick={e => e.stopPropagation()}>
                                <button
                                  onClick={() => toggleReviewed(item)}
                                  title={item.reviewed ? 'Vérifié — cliquer pour décocher' : 'Marquer comme lu / vérifié'}
                                  className={`shrink-0 w-5 h-5 inline-flex items-center justify-center rounded-full text-[11px] leading-none transition-colors ${item.reviewed ? 'bg-emerald-500 text-white' : 'border border-gray-300 text-transparent hover:border-emerald-400'}`}
                                >✓</button>
                              </td>
                              )}
                            </tr>,
                            expanded.has(item.id) && (
                              <tr key={`d${item.id}`}>
                                <td colSpan={detailColSpan} className="p-0"><CalcDetail item={item} vat={vat} estimateItems={item.dealProjectId != null ? estimateItemsByProject.get(item.dealProjectId) : undefined} canEdit={canEdit} isEditing={editingItemId === item.id} isPending={editItemMutation.isPending} onStartEdit={() => startEdit(item.id)} onSave={(amount, comment) => editItemMutation.mutate({ itemId: item.id, amount, comment })} onCancel={() => setEditingItemId(null)} /></td>
                              </tr>
                            ),
                          ])}
                        </tbody>
                      </table>
                    </>
                  )}

                  {/* — Items manuels — */}
                  {manualFeeItems.length > 0 && (
                    <>
                      <div className="px-5 py-2.5 bg-gray-50 border-b border-gray-100 border-t border-gray-100">
                        <span className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Items manuels</span>
                      </div>
                      <table className="w-full text-sm border-collapse">
                        <tbody>
                          {manualFeeItems.flatMap(item => [
                            <tr
                              key={item.id}
                              className="border-b border-gray-50 last:border-0 hover:bg-gray-50 transition-colors"
                            >
                              <td className="px-5 py-3.5 text-gray-700 cursor-pointer select-none" onClick={() => toggleExpand(item.id)}>
                                <span className="inline-flex items-start gap-2">
                                  <span className="mt-0.5"><ExpandChevron open={expanded.has(item.id)} /></span>
                                  <span>
                                    <span className="block">{item.label}</span>
                                    <FeeLineMeta item={item} />
                                  </span>
                                </span>
                              </td>
                              <td className="px-5 py-3.5 text-right">
                                <div className={`tabular-nums font-semibold ${item.amount < 0 ? 'text-red-600' : 'text-gray-700'}`}>
                                  {fmt(item.amount)}<span className="ml-0.5 text-[10px] font-normal text-gray-300">HT</span>
                                </div>
                                {vat && <div className="tabular-nums text-xs text-gray-400">{fmt(item.amount * 1.2)} TTC</div>}
                              </td>
                              {canEdit && (
                                <td className="px-4 py-3.5 text-right w-20" onClick={e => e.stopPropagation()}>
                                  <button onClick={() => startEdit(item.id)} className="text-gray-300 hover:text-blue-500 transition-colors" title="Modifier le montant">✎</button>
                                  <button
                                    onClick={() => { if (window.confirm(`Supprimer cette ligne (${item.label}) ?\n\nElle repartira dans les commissions « en attente ».`)) deleteItemMutation.mutate(item.id); }}
                                    disabled={deleteItemMutation.isPending}
                                    className="ml-2 text-gray-300 hover:text-red-500 transition-colors disabled:opacity-40"
                                    title="Supprimer la ligne (repart en attente)"
                                  >🗑</button>
                                </td>
                              )}
                              {canReview && (
                              <td className="px-4 py-3.5 text-center w-12" onClick={e => e.stopPropagation()}>
                                <button
                                  onClick={() => toggleReviewed(item)}
                                  title={item.reviewed ? 'Vérifié — cliquer pour décocher' : 'Marquer comme lu / vérifié'}
                                  className={`shrink-0 w-5 h-5 inline-flex items-center justify-center rounded-full text-[11px] leading-none transition-colors ${item.reviewed ? 'bg-emerald-500 text-white' : 'border border-gray-300 text-transparent hover:border-emerald-400'}`}
                                >✓</button>
                              </td>
                              )}
                            </tr>,
                            expanded.has(item.id) && (
                              <tr key={`d${item.id}`}>
                                <td colSpan={detailColSpan} className="p-0"><CalcDetail item={item} vat={vat} estimateItems={item.dealProjectId != null ? estimateItemsByProject.get(item.dealProjectId) : undefined} canEdit={canEdit} isEditing={editingItemId === item.id} isPending={editItemMutation.isPending} onStartEdit={() => startEdit(item.id)} onSave={(amount, comment) => editItemMutation.mutate({ itemId: item.id, amount, comment })} onCancel={() => setEditingItemId(null)} /></td>
                              </tr>
                            ),
                          ])}
                        </tbody>
                      </table>
                    </>
                  )}

                  {/* — Total — */}
                  <div className="flex items-center justify-between px-5 py-3.5 bg-gray-50 border-t border-gray-100">
                    <span className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Total</span>
                    <span className="flex items-baseline gap-5">
                      <span className="text-sm tabular-nums text-gray-500">{fmt(totalHt)} <span className="text-[10px] text-gray-400">HT</span></span>
                      {vat && <span className="text-sm font-bold text-blue-600 tabular-nums">{fmt(totalHt * 1.2)} <span className="text-[10px] font-normal text-gray-400">TTC</span></span>}
                    </span>
                  </div>
                </>
              )}
            </div>

            {/* Facture — visible SEULEMENT quand elle est pertinente : à partir de 'approved'
                (dépôt attendu/fait), ou si une facture / un pending existe déjà. Avant le 2e
                contrôle DAF, la facture n'est pas encore attendue → on n'affiche pas ce bloc. */}
            {(statement.invoicePath || statement.pendingInvoicePath || statement.status === 'approved' || statement.status === 'paying' || statement.status === 'paid') && (
            <div className="bg-white rounded-2xl shadow-sm ring-1 ring-gray-100 p-5 mb-4">
              <h2 className="text-sm font-semibold text-gray-700 mb-3">Facture</h2>
              {/* Admin: consultation — la facture est déposée par le bénéficiaire. */}
              {statement.invoicePath ? (
                <div className="space-y-3">
                  <button
                    onClick={async () => {
                      const w = window.open('', '_blank');
                      try {
                        const url = await statementsApi.invoiceUrl(statementId);
                        if (w) w.location.href = url; else window.open(url, '_blank');
                      } catch {
                        w?.close();
                        alert("Impossible d'ouvrir la facture.");
                      }
                    }}
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-600 hover:text-blue-800 transition-colors"
                  >
                    📄 {statement.invoicePath.split('/').pop()} <span className="text-xs text-gray-400">— ouvrir</span>
                  </button>

                  {/* Dernière garde : le contrôle de gestion valide (ou rejette) la facture déposée
                      avant qu'elle devienne exportable en SEPA. */}
                  {statement.status === 'approved' && canControl && (
                    statement.invoiceReviewedAt ? (
                      <p className="text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                        ✓ Facture validée — prête à être mise en paiement.
                      </p>
                    ) : (
                      <div className="flex items-center gap-3 pt-1">
                        <button
                          onClick={() => approveInvoiceMutation.mutate()}
                          disabled={approveInvoiceMutation.isPending}
                          className="text-sm font-medium px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white transition-colors disabled:opacity-40"
                        >
                          {approveInvoiceMutation.isPending ? '…' : '✓ Valider la facture'}
                        </button>
                        <button
                          onClick={() => {
                            const comment = window.prompt('Rejeter cette facture (elle sera effacée, le bénéficiaire devra la re-déposer).\n\nMotif (optionnel, communiqué au bénéficiaire) :') ?? '';
                            rejectInvoiceMutation.mutate(comment.trim());
                          }}
                          disabled={rejectInvoiceMutation.isPending}
                          className="text-sm font-medium px-4 py-2 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 transition-colors disabled:opacity-40"
                        >
                          {rejectInvoiceMutation.isPending ? '…' : '✗ Refuser la facture'}
                        </button>
                      </div>
                    )
                  )}
                </div>
              ) : statement.pendingInvoicePath ? (
                /* Facture RECALÉE par l'OCR, garée en attente : le DAF (canPay) peut la débloquer. */
                <div className="space-y-3">
                  <div className="flex items-start gap-2 text-sm bg-amber-50 border border-amber-200 rounded-lg px-3 py-2.5">
                    <span className="leading-none">⚠️</span>
                    <div>
                      <p className="font-medium text-amber-800">Facture déposée, recalée par le contrôle automatique.</p>
                      <p className="text-xs text-amber-600 mt-0.5">En attente de contrôle manuel par le contrôleur de gestion.</p>
                      {statement.pendingOcr?.discrepancies?.length ? (
                        <ul className="mt-1.5 text-xs text-amber-700 list-disc list-inside space-y-0.5">
                          {statement.pendingOcr.discrepancies.map((d, i) => <li key={i}>{d}</li>)}
                        </ul>
                      ) : null}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      onClick={async () => {
                        const w = window.open('', '_blank');
                        try {
                          const url = await statementsApi.invoiceUrl(statementId, { pending: true });
                          if (w) w.location.href = url; else window.open(url, '_blank');
                        } catch {
                          w?.close();
                          alert("Impossible d'ouvrir la facture.");
                        }
                      }}
                      className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-600 hover:text-blue-800 transition-colors"
                    >
                      📄 Voir la facture recalée
                    </button>
                    {canControl && (
                      <button
                        onClick={() => {
                          const reason = window.prompt('Débloquer cette facture malgré le contrôle automatique.\n\nMotif (obligatoire, tracé en audit) — ex. « PDF scanné illisible, montants vérifiés à la main » :');
                          if (reason && reason.trim()) forceValidateMutation.mutate(reason.trim());
                        }}
                        disabled={forceValidateMutation.isPending}
                        className="text-sm font-medium px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white transition-colors disabled:opacity-40"
                      >
                        {forceValidateMutation.isPending ? '…' : '✓ Valider la facture quand même'}
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <p className="text-sm text-gray-400 italic">Aucune facture déposée</p>
              )}
            </div>
            )}

            {/* Actions */}
            <div className="flex items-center justify-between gap-3">
              <div className="text-xs text-gray-400">
                {statement.status === 'accepted' && !canControl && <span>En attente du contrôle de gestion</span>}
                {statement.status === 'approved' && !statement.invoicePath && <span className="text-amber-500">En attente du dépôt de la facture définitive par le commercial</span>}
              </div>
              <div className="flex items-center gap-2">
                {/* Manager : valider (generated → validated) */}
                {canManageStmt && nextStep && (
                  <button
                    onClick={() => statusMutation.mutate(nextStep.status)}
                    disabled={statusMutation.isPending || !allReviewed}
                    title={!allReviewed ? 'Vérifiez toutes les lignes avant de valider' : undefined}
                    className={`text-sm font-medium px-5 py-2.5 rounded-xl transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${nextStep.color}`}
                  >
                    {statusMutation.isPending ? '…' : nextStep.label}
                  </button>
                )}
                {/* Manager : revalider un contesté (routé selon l'origine par le back) */}
                {canManageStmt && statement.status === 'contested' && (
                  <button
                    onClick={() => revalidateMutation.mutate()}
                    disabled={revalidateMutation.isPending || !allReviewed}
                    title={!allReviewed ? 'Vérifiez toutes les lignes avant de revalider' : undefined}
                    className="text-sm font-medium px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    {revalidateMutation.isPending ? '…' : 'Revalider'}
                  </button>
                )}
                {/* DAF : 2e contrôle sur un relevé accepté */}
                {statement.status === 'accepted' && canControl && !dafRefusing && (
                  <>
                    <button
                      onClick={() => setDafRefusing(true)}
                      disabled={dafRefuseMutation.isPending}
                      className="text-sm font-medium px-4 py-2.5 rounded-xl border border-red-200 text-red-600 hover:bg-red-50 transition-colors disabled:opacity-40"
                    >Refuser</button>
                    <button
                      onClick={() => approveMutation.mutate()}
                      disabled={approveMutation.isPending || !allReviewed}
                      title={!allReviewed ? 'Vérifiez toutes les lignes avant de valider' : undefined}
                      className="text-sm font-medium px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                    >{approveMutation.isPending ? '…' : 'Valider'}</button>
                  </>
                )}
              </div>
            </div>
            {/* DAF : panneau de refus DÉTAILLÉ (par ligne), même mode que le commercial. */}
            {statement.status === 'accepted' && canControl && dafRefusing && (
              <div className="mt-3">
                <RefusalPanel
                  items={statement.items.map(i => ({ id: i.id, label: i.label, amount: i.amount }))}
                  onSubmit={(p) => dafRefuseMutation.mutate(p)}
                  onCancel={() => setDafRefusing(false)}
                  isPending={dafRefuseMutation.isPending}
                  error={dafRefuseMutation.isError ? (dafRefuseMutation.error as Error).message : null}
                />
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
