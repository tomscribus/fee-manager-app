import { useRef, useMemo, useState } from 'react';
import { useParams, useNavigate, Navigate, Link } from 'react-router-dom';
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import { commercialApi, type EnrichedItem, type EstimateLineItem, type OcrResult, InvoiceValidationError } from '../api/commercial';
import type { Statement, StatementStatus, FeeItem } from '../api/statements';
import { getMyBilling } from '../api/billing';
import { RefusalPanel, type RefusalPayload } from '../components/RefusalPanel';
import { periodLabel, installRange } from '../lib/period';


const STATUS_LABELS: Record<StatementStatus, string> = {
  generated: 'À valider',
  validated: 'À accepter',
  contested: 'Refusé',
  accepted:  'Accepté (contrôle de gestion)',
  approved:  'Facture à déposer',
  paying:    'En paiement',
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

function fmt(n: number) {
  return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
}

function fmtDate(s: string) {
  return new Date(s).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
}

// Libellé de la date d'éligibilité : PV/PAC = pose ; ITE = accord mairie / acompte.
function installDateLabel(kind: FeeItem['installDateKind']): string {
  return kind === 'mairie' ? 'Accord mairie' : kind === 'acompte' ? 'Acompte' : 'Pose';
}

export function MonEspaceStatementPage({ token }: { token: string }) {
  const { id }      = useParams<{ id: string }>();
  const navigate    = useNavigate();
  const queryClient = useQueryClient();
  const fileRef     = useRef<HTMLInputElement>(null);

  const isCurrent   = id === 'current' || isNaN(Number(id));
  const statementId = isCurrent ? 0 : Number(id);

  const { data: statement, isLoading } = useQuery<Statement | null>({
    queryKey:  isCurrent ? ['commercial-current', token] : ['commercial-statement', statementId],
    queryFn:   isCurrent ? () => commercialApi.current(token) : () => commercialApi.statement(token, statementId),
    enabled:   isCurrent || !isNaN(statementId),
    retry:     false,
    staleTime: isCurrent ? 0 : Infinity,
  });

  // Statut TVA du payé : pilote l'affichage (un non-assujetti 293 B facture en HT
  // seul → pas de TVA/TTC). Défaut = assujetti tant que pas chargé. Stable →
  // staleTime Infinity (la page Facturation invalide ['my-billing'] au save).
  const { data: billing } = useQuery({ queryKey: ['my-billing'], queryFn: getMyBilling, staleTime: Infinity });
  // Statut effectif : on PRIORISE le vatEligible du relevé (calculé par le backend :
  // figé au dépôt facture sinon live billing) → cohérent avec la vue admin et fiable
  // même si la requête billing n'a pas (encore) abouti. Repli sur le live, défaut assujetti.
  const vat = statement?.vatEligible ?? billing?.vat_eligible ?? true;

  // IBAN requis pour accepter (virement SEPA). Le BIC n'est PAS obligatoire (IBAN-only).
  const bankOk    = !!billing?.has_iban;
  const entityOk  = !!billing?.billing_name && billing.billing_name.trim() !== '';   // entité juridique
  const canAccept = bankOk && entityOk;

  const { data: enriched = [], isLoading: enrichLoading } = useQuery<EnrichedItem[]>({
    queryKey:  isCurrent ? ['commercial-current-enrich', token] : ['commercial-statement-enrich', statementId],
    queryFn:   isCurrent ? () => commercialApi.enrichCurrent(token) : () => commercialApi.enrichStatement(token, statementId),
    enabled:   !!statement && statement.items.length > 0,
    retry:     false,
    staleTime: isCurrent ? 0 : Infinity,
  });

  // estimate line items — single batch request
  const { data: estimateItemsMap = new Map<number, EstimateLineItem[]>() } = useQuery({
    queryKey:  isCurrent ? ['commercial-current-estimate-items', token] : ['commercial-statement-estimate-items', statementId, token],
    queryFn:   async () => {
      const raw = isCurrent
        ? await commercialApi.estimateItemsBatch(token)
        : await commercialApi.estimateItemsBatchById(token, statementId);
      return new Map(Object.entries(raw).map(([k, v]) => [Number(k), v as EstimateLineItem[]]));
    },
    enabled:   !!statement && statement.items.length > 0,
    staleTime: Infinity,
  });

  // rows = merge statement items + enriched data (by index)
  const rows = useMemo(() => {
    if (!statement) return [];
    return statement.items.map((item, i) => ({
      item,
      enriched:      enriched[i] ?? null,
      estimateItems: item.dealProjectId ? (estimateItemsMap.get(item.dealProjectId) ?? null) : null,
    }));
  }, [statement, enriched, estimateItemsMap]);

  const [ocrResult, setOcrResult] = useState<OcrResult | null>(null);

  // Accordéon : lignes dépliées (détail devis + calcul de la commission).
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  function toggleExpand(id: number) {
    setExpanded(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });
  }

  const totalHt = rows.reduce((s, r) => s + r.item.amount, 0);

  const invoiceMutation = useMutation({
    mutationFn: (file: File) => commercialApi.uploadInvoice(token, statement!.id, file),
    onSuccess: (data) => {
      setOcrResult(data.ocr);
      queryClient.invalidateQueries({ queryKey: isCurrent ? ['commercial-current', token] : ['commercial-statement', statementId] });
    },
    onError: (err) => {
      if (err instanceof InvoiceValidationError) setOcrResult(err.ocr);
    },
  });

  // Le commercial accepte son relevé VALIDÉ par l'admin (accord explicite).
  const validateMutation = useMutation({
    mutationFn: () => commercialApi.accept(token, statement!.id),
    onSuccess:  () => {
      queryClient.invalidateQueries({ queryKey: ['commercial-current', token] });
      navigate('/statements', { replace: true });
    },
  });

  // Le commercial refuse son relevé VALIDÉ avec un motif → contesté (l'admin révise).
  const [refusing, setRefusing] = useState(false);
  const refuseMutation = useMutation({
    mutationFn: (payload: RefusalPayload) => commercialApi.refuse(token, statement!.id, payload),
    onSuccess:  () => {
      setRefusing(false);
      // Le endpoint refuse renvoie le relevé SANS ses lignes : on invalide pour
      // refetcher la version complète (avec items) plutôt que d'écraser le cache.
      queryClient.invalidateQueries({ queryKey: ['commercial-current', token] });
      queryClient.invalidateQueries({ queryKey: ['commercial-statement', statementId] });
    },
  });

  const isValidated = statement?.status === 'validated';
  const isAccepted  = statement?.status === 'accepted';   // accepté, en attente du 2e contrôle DAF
  const isApproved  = statement?.status === 'approved';   // validé DAF → dépôt de la facture définitive
  const isContested = statement?.status === 'contested';

  // Note de commission (PDF) : document d'aide à l'édition de la facture — le
  // commercial y reproduit EXACTEMENT ces lignes/montants (vérifiés par l'OCR).
  // Vrai PDF téléchargeable (pdfmake, chargé à la demande).
  async function printAppelFacture() {
    if (!statement) return;
    try {
    const range = installRange(statement.items);
    const periode = periodLabel(range.min, range.max, statement.createdAt);
    const perimetre = [...new Set(rows.flatMap(r => r.item.categories ?? []))].join(', ');
    const num = String(statement.id).padStart(4, '0');
    // Intl fr-FR utilise une espace fine insécable (U+202F) absente de la police
    // pdfmake → on la normalise en espace normale pour le PDF.
    const money = (n: number) => fmt(n).replace(/[\u202f\u00a0]/g, ' ');

    // Détail de calcul PRÉCIS : nom de règle + montant produit / facteur appliqué.
    const calcDetail = (rd: { ruleName: string; commission: number; op?: 'multiply' | 'add' | 'subtract'; value?: number }[] | null | undefined) =>
      (rd ?? []).map(r =>
        r.op === 'multiply' ? `${r.ruleName} ×${r.value ?? 1}` :
        r.op === 'add'      ? `${r.ruleName} +${money(r.value ?? r.commission)}` :
        r.op === 'subtract' ? `${r.ruleName} −${money(r.value ?? Math.abs(r.commission))}` :
        `${r.ruleName} ${money(r.commission)}`,
      ).join('  ·  ');

    const NAVY = '#16243d', BLUE = '#2563eb', GREY = '#9ca3af';
    const body: unknown[][] = [[
      { text: 'N°', fillColor: NAVY, color: '#fff', bold: true },
      { text: 'ID client', fillColor: NAVY, color: '#fff', bold: true },
      { text: 'Nom client', fillColor: NAVY, color: '#fff', bold: true },
      { text: 'N° devis', fillColor: NAVY, color: '#fff', bold: true },
      { text: 'Désignation', fillColor: NAVY, color: '#fff', bold: true },
      { text: 'Commission HT', fillColor: NAVY, color: '#fff', bold: true, alignment: 'right' },
      ...(vat ? [{ text: 'Commission TTC', fillColor: NAVY, color: '#fff', bold: true, alignment: 'right' }] : []),
    ]];
    rows.forEach((r, i) => {
      const hint = calcDetail(r.item.rulesDetail);
      body.push([
        { text: String(i + 1), color: GREY },
        { text: r.item.contactId ? String(r.item.contactId) : '—', color: BLUE, bold: true },
        { text: r.enriched?.contactName || '—', bold: true, color: '#111827' },
        { text: r.item.dealProjectId != null ? String(r.item.dealProjectId) : '—', bold: true, color: '#111827' },
        { stack: [{ text: r.item.label }, ...(hint ? [{ text: hint, color: GREY, fontSize: 8, margin: [0, 2, 0, 0] }] : [])] },
        { text: money(r.item.amount), alignment: 'right', noWrap: true },
        ...(vat ? [{ text: money(r.item.amount * 1.2), alignment: 'right', noWrap: true }] : []),
      ]);
    });

    const docDefinition = {
      pageSize: 'A4',
      pageMargins: [40, 40, 40, 48],
      defaultStyle: { fontSize: 10, color: '#374151', lineHeight: 1.15 },
      content: [
        {
          columns: [
            {
              width: '*',
              stack: [
                // Émetteur = raison sociale renseignée par le payé (sinon son nom CRM).
                { text: billing?.billing_name || statement.commercialName, fontSize: 16, bold: true, color: '#111827' },
                ...(billing?.billing_name && billing.billing_name !== statement.commercialName
                  ? [{ text: statement.commercialName, color: '#6b7280', fontSize: 10, margin: [0, 2, 0, 0] }] : []),
                ...(perimetre ? [{ text: [{ text: 'Périmètre : ', color: '#6b7280' }, { text: perimetre, bold: true }], margin: [0, 6, 0, 0] }] : []),
              ],
            },
            {
              width: 'auto',
              stack: [
                { text: 'APPEL À FACTURE', fontSize: 17, bold: true, color: BLUE, alignment: 'right' },
                { text: `N° ${num}`, bold: true, alignment: 'right', margin: [0, 6, 0, 0], color: '#111827' },
                { text: `Date : ${fmtDate(statement.createdAt)}`, color: '#6b7280', alignment: 'right' },
                { text: `Période : ${periode}`, color: '#6b7280', alignment: 'right' },
              ],
            },
          ],
        },
        { canvas: [{ type: 'rect', x: 0, y: 0, w: 257, h: 3, color: BLUE }, { type: 'rect', x: 257, y: 0, w: 258, h: 3, color: '#f59e0b' }], margin: [0, 18, 0, 20] },
        { text: "À L'ATTENTION DE", fontSize: 9, color: GREY, characterSpacing: 1 },
        { text: 'AMG FACADES / GROUPE VERLAINE', bold: true, fontSize: 13, color: '#111827', margin: [0, 4, 0, 0] },
        { text: '76 AVENUE DE MARSEILLE\n26000 VALENCE', color: '#374151', margin: [0, 2, 0, 0] },
        {
          table: { widths: ['*'], body: [[{
            text: [{ text: 'Pour accepter ce relevé : ', bold: true }, { text: '1) éditez votre facture en y reportant exactement, pour chaque ligne, le N° de devis et le montant ci-dessous (ainsi que votre SIREN et n° de TVA) ; 2) déposez-la dans votre espace en ligne. La facture est contrôlée automatiquement, ligne par ligne, avant acceptation.' }],
            color: '#b91c1c', alignment: 'center', fontSize: 10,
          }]] },
          layout: { fillColor: () => '#fef2f2', hLineColor: () => '#fecaca', vLineColor: () => '#fecaca', hLineWidth: () => 1, vLineWidth: () => 1, paddingLeft: () => 14, paddingRight: () => 14, paddingTop: () => 10, paddingBottom: () => 10 },
          margin: [0, 22, 0, 22],
        },
        {
          table: { headerRows: 1, widths: vat ? ['auto', 'auto', 'auto', 'auto', '*', 'auto', 'auto'] : ['auto', 'auto', 'auto', 'auto', '*', 'auto'], body },
          layout: { hLineColor: () => '#eef0f3', vLineColor: () => '#eef0f3', hLineWidth: (i: number) => (i === 1 ? 0 : 0.8), vLineWidth: () => 0, paddingTop: () => 8, paddingBottom: () => 8, paddingLeft: () => 8, paddingRight: () => 8 },
        },
        {
          table: { widths: ['*', 'auto'], body: vat ? [
            [{ text: 'Total HT', alignment: 'right', bold: true }, { text: money(totalHt), alignment: 'right', bold: true, noWrap: true }],
            [{ text: 'TVA 20 %', alignment: 'right', bold: true }, { text: money(totalHt * 0.2), alignment: 'right', noWrap: true }],
            [{ text: 'TOTAL TTC', alignment: 'right', bold: true, fillColor: '#fef9c3', fontSize: 12, color: '#111827' }, { text: money(totalHt * 1.2), alignment: 'right', bold: true, fillColor: '#fef9c3', fontSize: 12, color: '#111827', noWrap: true }],
          ] : [
            [{ text: 'TOTAL HT', alignment: 'right', bold: true, fillColor: '#fef9c3', fontSize: 12, color: '#111827' }, { text: money(totalHt), alignment: 'right', bold: true, fillColor: '#fef9c3', fontSize: 12, color: '#111827', noWrap: true }],
          ] },
          layout: 'noBorders',
          margin: [0, 10, 0, 0],
        },
        ...(vat ? [] : [{ text: 'TVA non applicable, art. 293 B du CGI.', color: GREY, fontSize: 9, alignment: 'right', margin: [0, 6, 0, 0] }]),
      ],
    };

      // Import statique (interop stable) + polices déjà branchées dans ce module.
      const pdfMake = (await import('../lib/pdfMake')).default;
      pdfMake.createPdf(docDefinition).download(`appel-a-facture-${num}.pdf`);
    } catch (e) {
      console.error('[appel à facture] échec génération PDF :', e);
      alert('Impossible de générer le PDF : ' + ((e as Error)?.message ?? String(e)));
    }
  }

  if (!token) return <Navigate to="/statements" replace />;

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white border-b border-gray-200 px-6 py-4 flex items-center gap-3">
        <button onClick={() => navigate('/statements')} className="text-sm text-gray-400 hover:text-gray-600 transition-colors">
          ←
        </button>
        <span className="text-sm font-bold text-gray-800">Mon espace</span>
      </header>

      <div className="max-w-6xl mx-auto p-8">
        {isLoading && (
          <div className="bg-white rounded-2xl border border-gray-100 p-16 text-center text-gray-300 text-sm">
            Calcul en cours…
          </div>
        )}

        {!isLoading && !statement && (
          <div className="bg-white rounded-2xl border border-gray-100 p-16 text-center text-gray-400 text-sm">
            {isCurrent
              ? "Aucun relevé à valider pour le moment. Vous serez notifié dès qu'un relevé sera prêt."
              : 'Relevé introuvable.'}
          </div>
        )}

        {!isLoading && statement && (
          <div className="space-y-6">

            {/* Header */}
            <div className="flex items-start justify-between">
              <div>
                <h1 className="text-2xl font-bold text-gray-900">Relevé</h1>
                <p className="text-sm text-gray-400 mt-0.5">Créé le {fmtDate(statement.createdAt)}</p>
              </div>
              <div className="flex items-center gap-3">
                {/* Appel à facture : uniquement à l'étape de DÉPÔT de la facture (approved),
                    jamais à l'acceptation ni avant — le commercial ne facture pas encore. */}
                {isApproved && statement.items.length > 0 && (
                  <button
                    onClick={printAppelFacture}
                    className="text-sm font-medium px-4 py-2 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 transition-colors"
                  >
                    📄 Appel à facture
                  </button>
                )}
                <span className={`text-sm font-medium px-3 py-1 rounded-full ${STATUS_COLORS[statement.status]}`}>
                  {STATUS_LABELS[statement.status]}
                </span>
              </div>
            </div>

            {isValidated && (
              <div className="bg-amber-50 border border-amber-100 rounded-xl px-4 py-3 text-sm text-amber-700">
                Ce relevé a été validé par votre manager. Vérifiez les montants puis acceptez-le, ou refusez-le en indiquant un motif.
              </div>
            )}

            {isContested && (
              <div className="bg-red-50 border border-red-100 rounded-xl px-4 py-3 text-sm text-red-700">
                <p className="font-medium">Vous avez refusé ce relevé. Il est en attente de révision par votre manager.</p>
                {statement.disputeComment && (
                  <p className="mt-1 text-red-600">Motif transmis : « {statement.disputeComment} »</p>
                )}
              </div>
            )}

            {/* Stats */}
            <div className="grid grid-cols-3 gap-4">
              <div className="bg-white rounded-xl ring-1 ring-gray-100 p-5">
                <p className="text-xs font-medium text-gray-400 uppercase tracking-wide mb-1">Commissions</p>
                <p className="text-3xl font-bold text-gray-900 tabular-nums">{rows.length}</p>
              </div>
              <div className="bg-white rounded-xl ring-1 ring-gray-100 p-5">
                <p className="text-xs font-medium text-gray-400 uppercase tracking-wide mb-1">Total HT</p>
                <p className="text-3xl font-bold text-gray-900 tabular-nums">{fmt(totalHt)}</p>
              </div>
              <div className="bg-white rounded-xl ring-1 ring-blue-100 p-5">
                {vat ? (
                  <>
                    <p className="text-xs font-medium text-blue-400 uppercase tracking-wide mb-1">Total TTC</p>
                    <p className="text-3xl font-bold text-blue-600 tabular-nums">{fmt(totalHt * 1.2)}</p>
                  </>
                ) : (
                  <>
                    <p className="text-xs font-medium text-blue-400 uppercase tracking-wide mb-1">TVA</p>
                    <p className="text-lg font-semibold text-gray-500 mt-2 leading-tight">Non applicable<span className="block text-xs font-normal text-gray-400">non assujetti à la TVA</span></p>
                  </>
                )}
              </div>
            </div>

            {/* Table */}
            <div className="bg-white rounded-2xl shadow-sm ring-1 ring-gray-100 overflow-hidden">
              {statement.items.length === 0 ? (
                <div className="px-5 py-12 text-center text-gray-400 text-sm">Aucune commission calculée.</div>
              ) : (
                <table className="w-full text-sm border-collapse">
                  <thead>
                    <tr className="border-b border-gray-100">
                      <th className="px-5 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-gray-400 bg-gray-50/70">Client</th>
                      <th className="px-5 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-gray-400 bg-gray-50/70">Désignation</th>
                      <th className="px-5 py-3 text-right text-[11px] font-semibold uppercase tracking-wider text-gray-400 bg-gray-50/70">Commission</th>
                      <th className="px-4 py-3 bg-gray-50/70 w-10" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {rows.flatMap(row => {
                      const { item, enriched: e } = row;
                      const open = expanded.has(item.id);
                      const meta = [
                        e?.quoteRef ?? '',
                        e?.quoteDate ? fmtDate(e.quoteDate) : '',
                        item.installDate ? `${installDateLabel(item.installDateKind)} ${fmtDate(item.installDate)}` : '',
                      ].filter(Boolean).join(' · ');
                      // Identifiants CRM (devis, projet, contact) + catégorie d'activité.
                      const ids = [
                        item.dealProjectId != null ? `Devis #${item.dealProjectId}` : null,
                        item.crmProjectId  != null ? `Projet #${item.crmProjectId}` : null,
                        item.contactId     != null ? `Contact #${item.contactId}` : null,
                        item.categories && item.categories.length ? item.categories.join(', ') : null,
                      ].filter(Boolean).join('  ·  ');
                      return [
                        <tr
                          key={item.id}
                          onClick={() => toggleExpand(item.id)}
                          className="cursor-pointer hover:bg-blue-50/30 transition-colors"
                        >
                          <td className="px-5 py-3.5 align-top">
                            {enrichLoading ? (
                              <span className="inline-block w-28 h-4 bg-gray-100 rounded animate-pulse" />
                            ) : (
                              <>
                                <div className="font-medium text-gray-800">{e?.contactName || '—'}</div>
                                {e?.contactId ? <div className="text-xs text-gray-400 tabular-nums">#{String(e.contactId).padStart(5, '0')}</div> : null}
                              </>
                            )}
                          </td>
                          <td className="px-5 py-3.5 align-top">
                            <div className="text-gray-700">{item.label}</div>
                            {meta && <div className="text-xs text-gray-400 mt-0.5">{meta}</div>}
                            {ids && <div className="text-[11px] text-gray-300 mt-0.5 tabular-nums">{ids}</div>}
                          </td>
                          <td className="px-5 py-3.5 text-right align-top">
                            <div className="tabular-nums font-semibold text-gray-800">
                              {fmt(item.amount)}<span className="ml-0.5 text-[10px] font-normal text-gray-300">HT</span>
                              {item.adjustmentComment && (
                                <span title={`Ajusté (montant initial ${fmt(item.computedAmount ?? item.amount)}) — ${item.adjustmentComment}`} className="ml-1 text-amber-500 cursor-help">✎</span>
                              )}
                            </div>
                            {vat && <div className="tabular-nums text-xs text-gray-400">{fmt(item.amount * 1.2)} TTC</div>}
                          </td>
                          <td className="px-4 py-3.5 align-top text-gray-300">
                            <svg className={`w-4 h-4 transition-transform ${open ? 'rotate-90 text-gray-500' : ''}`} viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M7.293 14.707a1 1 0 010-1.414L10.586 10 7.293 6.707a1 1 0 011.414-1.414l4 4a1 1 0 010 1.414l-4 4a1 1 0 01-1.414 0z" clipRule="evenodd" /></svg>
                          </td>
                        </tr>,
                        open && (
                          <tr key={`d${item.id}`}>
                            <td colSpan={4} className="p-0">
                              <div className="px-6 py-4 bg-gray-50/60 border-t border-gray-100">
                                <div className="grid md:grid-cols-2 gap-4 items-start">
                                {/* Lignes du devis */}
                                <div className="bg-white rounded-xl ring-1 ring-gray-100 p-4">
                                  <p className="text-[11px] font-semibold text-gray-400 uppercase tracking-wide">Lignes du devis</p>
                                  {!row.estimateItems ? (
                                    <div className="space-y-1.5"><span className="block w-40 h-3 bg-gray-100 rounded animate-pulse" /><span className="block w-28 h-3 bg-gray-100 rounded animate-pulse" /></div>
                                  ) : row.estimateItems.length === 0 ? (
                                    <p className="text-sm text-gray-400">—</p>
                                  ) : (
                                    <div className="space-y-1">
                                      {row.estimateItems.map(li => (
                                        <div key={li.id} className="flex items-baseline justify-between gap-3 text-sm">
                                          <span className="text-gray-600 truncate" title={li.material_name || li.operation_type_name}>{li.material_name || li.operation_type_name || '—'}</span>
                                          <span className="tabular-nums text-gray-400 shrink-0">{fmt(li.total_ht)}</span>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                  {item.totalTtc != null && (
                                    <div className="flex items-baseline justify-between gap-3 text-sm mt-2.5 pt-2.5 border-t border-gray-100 font-medium">
                                      <span className="text-gray-500">Total devis</span>
                                      <span className="tabular-nums text-gray-700 shrink-0">{fmt(item.totalTtc)} TTC</span>
                                    </div>
                                  )}
                                </div>
                                {/* Calcul de la commission */}
                                <div className="bg-white rounded-xl ring-1 ring-gray-100 p-4">
                                  <p className="text-[11px] font-semibold text-gray-400 uppercase tracking-wide mb-2">Calcul de la commission</p>
                                  <div className="space-y-1 text-sm">
                                    {item.rulesDetail?.map(r => (
                                      <div key={r.ruleId} className="flex items-baseline justify-between gap-3">
                                        <span className="text-gray-600 truncate" title={r.ruleName}>{r.ruleName}</span>
                                        <span className="tabular-nums text-gray-400 shrink-0">
                                          {r.op === 'multiply' ? `× ${(r.value ?? 1).toLocaleString('fr-FR')}` : r.op === 'add' ? `+ ${fmt(r.value ?? r.commission)}` : r.op === 'subtract' ? `− ${fmt(r.value ?? Math.abs(r.commission))}` : fmt(r.commission)}
                                        </span>
                                      </div>
                                    ))}
                                    {item.adjustmentComment && (
                                      <div className="mt-2 pt-2 border-t border-amber-100 text-amber-700">
                                        <div className="flex items-baseline justify-between gap-3">
                                          <span>Montant initial calculé</span>
                                          <span className="tabular-nums line-through text-amber-400">{fmt(item.computedAmount ?? item.amount)}</span>
                                        </div>
                                        <p className="text-xs text-amber-600 mt-1">✎ Ajusté par le manager — {item.adjustmentComment}</p>
                                      </div>
                                    )}
                                    <div className="flex items-baseline justify-between gap-3 pt-1.5 mt-1.5 border-t border-gray-200">
                                      <span className="text-gray-500">Commission HT</span>
                                      <span className="tabular-nums font-semibold text-gray-800">{fmt(item.amount)}</span>
                                    </div>
                                    {vat && (
                                      <>
                                        <div className="flex items-baseline justify-between gap-3">
                                          <span className="text-gray-500">TVA 20 %</span>
                                          <span className="tabular-nums text-gray-500">{fmt(item.amount * 0.2)}</span>
                                        </div>
                                        <div className="flex items-baseline justify-between gap-3">
                                          <span className="text-gray-500">Commission TTC</span>
                                          <span className="tabular-nums font-semibold text-blue-600">{fmt(item.amount * 1.2)}</span>
                                        </div>
                                      </>
                                    )}
                                  </div>
                                </div>
                                </div>
                              </div>
                            </td>
                          </tr>
                        ),
                      ];
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="bg-gray-50 border-t border-gray-200">
                      <td colSpan={2} className="px-5 py-3.5 text-xs font-semibold text-gray-500 uppercase tracking-wide">Total</td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="tabular-nums font-bold text-gray-800">{fmt(totalHt)} <span className="text-[10px] font-normal text-gray-400">HT</span></div>
                        {vat && <div className="tabular-nums text-xs font-semibold text-blue-600">{fmt(totalHt * 1.2)} TTC</div>}
                      </td>
                      <td className="bg-gray-50" />
                    </tr>
                  </tfoot>
                </table>
              )}
            </div>

            {/* Dépôt de la facture DÉFINITIVE — seulement après le 2e contrôle du DAF ('approved') */}
            {isApproved && (
              <div className="bg-white rounded-2xl shadow-sm ring-1 ring-gray-100 p-5 space-y-4">
                <h2 className="text-sm font-semibold text-gray-700">Déposer votre facture définitive</h2>

                <div className="rounded-xl bg-blue-50 border border-blue-100 px-4 py-3 text-xs text-blue-800 leading-relaxed">
                  Votre relevé a été <span className="font-semibold">validé par le contrôle de gestion</span> : vous pouvez maintenant émettre et déposer votre facture <span className="font-semibold">définitive</span>. Éditez-la en reportant exactement les lignes et montants du relevé (bouton <span className="font-medium">« Appel à facture »</span> en haut) ; elle est contrôlée automatiquement, ligne par ligne.
                </div>

                {/* Facture rejetée par le contrôle de gestion (fichier effacé) → re-dépôt attendu. */}
                {!statement.invoicePath && statement.disputeComment && (
                  <div className="rounded-xl bg-red-50 border border-red-100 px-4 py-3 text-sm text-red-700">
                    <p className="font-medium">Votre facture a été refusée par le contrôle de gestion. Corrigez-la puis redéposez-la.</p>
                    <p className="mt-1 text-red-600">Motif : « {statement.disputeComment} »</p>
                  </div>
                )}

                {statement.invoicePath ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-gray-600 font-medium">{statement.invoicePath.split('/').pop()}</span>
                      {!statement.invoiceReviewedAt && (
                        <button onClick={() => fileRef.current?.click()} className="text-xs text-blue-500 hover:text-blue-700 transition-colors">
                          Remplacer
                        </button>
                      )}
                    </div>
                    {statement.invoiceReviewedAt ? (
                      <p className="text-sm text-emerald-700 bg-emerald-50 border border-emerald-100 rounded-lg px-3 py-2">
                        ✓ Facture validée par le contrôle de gestion — votre paiement va être mis en œuvre.
                      </p>
                    ) : (
                      <p className="text-sm text-blue-700 bg-blue-50 border border-blue-100 rounded-lg px-3 py-2">
                        Facture déposée — en attente de <span className="font-semibold">validation par le contrôle de gestion</span>.
                      </p>
                    )}
                  </div>
                ) : (
                  <div
                    onClick={() => fileRef.current?.click()}
                    className="border-2 border-dashed border-gray-200 rounded-xl p-8 text-center cursor-pointer hover:border-blue-300 hover:bg-blue-50/30 transition-colors"
                  >
                    <p className="text-sm text-gray-400">
                      {invoiceMutation.isPending ? 'Analyse en cours…' : 'Cliquer pour uploader votre facture (PDF)'}
                    </p>
                    <p className="text-xs text-gray-300 mt-1">Le montant HT doit correspondre à {fmt(statement.total)}</p>
                  </div>
                )}

                <input
                  ref={fileRef}
                  type="file"
                  accept=".pdf,.PDF"
                  className="hidden"
                  onChange={e => { const f = e.target.files?.[0]; if (f) invoiceMutation.mutate(f); e.target.value = ''; }}
                />

                {invoiceMutation.isError && (
                  <p className="text-sm text-red-600">{(invoiceMutation.error as Error).message}</p>
                )}

                {/* OCR : résultat du dépôt EN COURS (ocrResult, éphémère) OU, au reload, le dernier
                    dépôt RECALÉ persisté côté serveur (statement.pendingOcr) → l'écart ne disparaît
                    plus quand le commercial revient sur l'écran. */}
                {(ocrResult ?? statement.pendingOcr) && (() => {
                  const ocr = ocrResult ?? statement.pendingOcr!;
                  const persisted = !ocrResult && !!statement.pendingOcr;   // rechargé, pas un dépôt frais
                  // 3 états distincts : conforme / écarts réels / facture ILLISIBLE.
                  const state = ocr.match ? 'ok' : ocr.success ? 'mismatch' : 'unreadable';
                  const ui = {
                    ok:         { box: 'bg-green-50 border-green-200', icon: 'text-green-600', text: 'text-green-700', glyph: '✓', title: 'Facture conforme' },
                    mismatch:   { box: 'bg-red-50 border-red-200',     icon: 'text-red-500',   text: 'text-red-700',   glyph: '✗', title: 'Écarts détectés' },
                    unreadable: { box: 'bg-amber-50 border-amber-200', icon: 'text-amber-600', text: 'text-amber-700', glyph: '⚠', title: 'Lecture de la facture impossible' },
                  }[state];
                  return (
                    <div className={`rounded-xl border p-4 ${ui.box}`}>
                      <div className="flex items-center gap-2 mb-2">
                        <span className={`text-lg ${ui.icon}`}>{ui.glyph}</span>
                        <span className={`text-sm font-semibold ${ui.text}`}>{ui.title}</span>
                      </div>
                      {persisted && (
                        <p className="text-xs text-gray-500 mb-1.5">Votre dernière facture déposée a été recalée par le contrôle automatique. Corrigez-la puis redéposez-la ci-dessus.</p>
                      )}
                      {state === 'unreadable' && (
                        <p className="text-xs text-amber-700">
                          Le PDF n'a pas pu être analysé (scanné, protégé ou illisible). Vérifie le fichier et redépose-le — ta facture n'est pas remise en cause.
                        </p>
                      )}
                      {ocr.success && (
                        <div className="text-xs text-gray-600 space-y-0.5">
                          {ocr.invoiceTotals.totalHt !== null && (
                            <p>Total HT lu : <span className="font-medium tabular-nums">{fmt(ocr.invoiceTotals.totalHt)}</span></p>
                          )}
                          {ocr.invoiceTotals.totalTtc !== null && (
                            <p>Total TTC lu : <span className="font-medium tabular-nums">{fmt(ocr.invoiceTotals.totalTtc)}</span></p>
                          )}
                          {ocr.discrepancies.length > 0 && (
                            <ul className="mt-2 space-y-0.5 text-red-600">
                              {ocr.discrepancies.map((d, i) => <li key={i}>• {d}</li>)}
                            </ul>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            )}

            {/* Accepté : en attente du 2e contrôle DAF (rien à faire pour le commercial) */}
            {isAccepted && (
              <div className="rounded-2xl bg-blue-50 border border-blue-100 px-5 py-4 text-sm text-blue-800">
                ✅ Relevé accepté. En attente du <strong>contrôle de gestion</strong> — vous pourrez ensuite déposer votre facture définitive.
              </div>
            )}

            {/* Accept / refuse actions (commercial) */}
            {isValidated && (
              <div className="space-y-3">
                {!statement.invoicePath && (
                  <div className="flex items-start gap-2 px-4 py-3 rounded-xl bg-blue-50 text-blue-900 text-sm ring-1 ring-blue-200">
                    <span className="shrink-0">🧾</span>
                    <div className="space-y-1">
                      <p><strong>Vérifiez vos informations de facturation avant de déposer votre facture</strong> — elles déterminent votre paiement et sont <strong>figées au dépôt</strong>.</p>
                      <p className="text-xs text-blue-800">
                        Statut TVA actuel : <strong>{vat ? 'Assujetti — payé en TTC (HT + 20 %)' : 'Non assujetti à la TVA — payé en HT seul'}</strong>.
                        Si ce n'est pas correct, corrigez-le dans{' '}
                        <Link to="/facturation" className="underline font-medium hover:text-blue-950">Facturation</Link>{' '}avant le dépôt.
                      </p>
                    </div>
                  </div>
                )}
                {!canAccept && (
                  <div className="flex items-start gap-2 px-4 py-3 rounded-xl bg-amber-50 text-amber-800 text-sm ring-1 ring-amber-200">
                    <span className="shrink-0">⚠️</span>
                    <span>
                      Renseignez {!entityOk && <strong>votre entité juridique</strong>}{!entityOk && !bankOk ? ' et ' : ''}{!bankOk && <strong>votre IBAN</strong>} dans{' '}
                      <Link to="/facturation" className="underline font-medium hover:text-amber-900">Facturation</Link>{' '}
                      avant de pouvoir accepter ce relevé.
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between">
                  <div className="text-xs text-gray-400">
                    En acceptant, vous confirmez votre accord sur ce relevé. Le contrôle de gestion le vérifiera, puis vous déposerez votre facture définitive.
                  </div>
                  <div className="flex items-center gap-3">
                    {!refusing && (
                      <button
                        onClick={() => setRefusing(true)}
                        disabled={validateMutation.isPending}
                        className="text-sm font-medium px-5 py-2.5 rounded-xl transition-colors disabled:opacity-40 border border-red-200 text-red-600 hover:bg-red-50"
                      >
                        Refuser
                      </button>
                    )}
                    <button
                      onClick={() => validateMutation.mutate()}
                      disabled={validateMutation.isPending || !canAccept}
                      title={!canAccept ? 'Renseignez votre entité juridique et votre IBAN dans Facturation' : undefined}
                      className="text-sm font-medium px-5 py-2.5 rounded-xl transition-colors disabled:opacity-40 disabled:cursor-not-allowed bg-blue-600 hover:bg-blue-700 text-white"
                    >
                      {validateMutation.isPending ? '…' : 'Accepter le relevé'}
                    </button>
                  </div>
                </div>

                {refusing && (
                  <RefusalPanel
                    items={statement.items.map(i => ({ id: i.id, label: i.label, amount: i.amount }))}
                    onSubmit={(p) => refuseMutation.mutate(p)}
                    onCancel={() => setRefusing(false)}
                    isPending={refuseMutation.isPending}
                    error={refuseMutation.isError ? (refuseMutation.error as Error).message : null}
                  />
                )}
              </div>
            )}

            {validateMutation.isError && (
              <div className="bg-red-50 rounded-xl border border-red-100 p-3 text-sm text-red-600">
                {(validateMutation.error as Error).message}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
