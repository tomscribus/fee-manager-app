import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { getMyBilling, updateMyBilling } from '../api/billing';
import { normalizeIban } from '../lib/iban';   // validation client (miroir serveur)

export function MyBillingPage() {
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({ queryKey: ['my-billing'], queryFn: getMyBilling });

  const [vat,         setVat]         = useState(true);
  const [iban,        setIban]        = useState('');
  const [bic,         setBic]         = useState('');
  const [billingName, setBillingName] = useState('');
  const [saved,       setSaved]       = useState(false);
  const [formErr,     setFormErr]     = useState<string | null>(null);

  useEffect(() => {
    if (data) {
      setVat(data.vat_eligible);
      setBic(data.bic ?? '');
      setBillingName(data.billing_name ?? '');
    }
  }, [data]);

  const mutation = useMutation({
    mutationFn: () => updateMyBilling({
      vat_eligible: vat,
      iban:         iban.trim() === '' ? undefined : iban.trim(),  // vide = inchangé (masqué)
      bic:          bic.trim(),
      billing_name: billingName.trim(),
    }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['my-billing'] });
      setIban(''); setFormErr(null); setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    },
    onError: (e: Error) => { setFormErr(e.message); setSaved(false); },
  });

  if (isLoading) return <div className="p-8 text-gray-500">Chargement…</div>;
  if (error)     return <div className="p-8 text-red-600">Erreur : {(error as Error).message}</div>;

  // Invalide seulement si on a saisi quelque chose (vide = inchangé, autorisé).
  const ibanInvalid = iban.trim() !== '' && normalizeIban(iban) === null;

  return (
    <div className="p-8 max-w-xl">
      <header className="mb-6">
        <h1 className="text-xl font-bold text-gray-800">Mes infos de facturation</h1>
        <p className="text-sm text-gray-500 mt-1">
          Coordonnées utilisées pour le paiement de vos commissions et l'appel à facture.
        </p>
      </header>

      <div className="bg-white border border-gray-200 rounded-xl p-6 space-y-6">
        {/* TVA */}
        <div>
          <span className="block text-sm font-medium text-gray-700 mb-2">TVA</span>
          <label className="inline-flex items-center gap-2 text-sm text-gray-700">
            <input type="checkbox" checked={vat} onChange={e => setVat(e.target.checked)} />
            Je suis assujetti à la TVA
          </label>
          <p className="text-xs text-gray-400 mt-1.5">
            Décochez si vous n'êtes pas assujetti à la TVA → vous facturez en HT.
          </p>
        </div>

        {/* IBAN */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1.5">IBAN</label>
          <input
            value={iban}
            onChange={e => setIban(e.target.value.toUpperCase())}
            placeholder={data?.has_iban ? `•••• ${data.iban_last4}  (laisser vide pour conserver)` : 'FR76 …'}
            className={`w-full px-3 py-2 text-sm font-mono border rounded-lg focus:outline-none focus:ring-2 ${data?.has_iban ? 'placeholder:text-gray-900' : ''} ${ibanInvalid ? 'border-red-300 focus:ring-red-100 focus:border-red-400' : 'border-gray-200 focus:ring-blue-100 focus:border-blue-300'}`}
          />
          {ibanInvalid
            ? <p className="text-xs text-red-600 mt-1.5">IBAN invalide (vérifiez le pays, la longueur et la clé de contrôle).</p>
            : <p className="text-xs text-gray-400 mt-1.5">
                {data?.has_iban ? 'Ne remplissez ce champ que pour remplacer l\'IBAN actuel.' : 'Mis en majuscules automatiquement.'}
              </p>}
        </div>

        {/* BIC */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1.5">
            BIC / SWIFT <span className="text-gray-400 font-normal">(optionnel, requis pour les virements SEPA)</span>
          </label>
          <input
            value={bic}
            onChange={e => setBic(e.target.value)}
            placeholder="Ex : SOGEFRPP"
            className="w-full px-3 py-2 text-sm font-mono border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-300"
          />
          <p className="text-xs text-gray-400 mt-1.5">Disponible sur votre relevé de compte ou sur le site de votre banque.</p>
        </div>

        {/* Raison sociale */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1.5">
            Nom de l'entité qui facture <span className="text-gray-400 font-normal">(raison sociale émettant la facture)</span>
          </label>
          <input
            value={billingName}
            onChange={e => setBillingName(e.target.value)}
            placeholder="Ex : Ma Société SARL / Mon nom (auto-entrepreneur)"
            className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-300"
          />
          <p className="text-xs text-gray-400 mt-1.5">Apparaît comme émetteur sur votre appel à facture.</p>
        </div>

        <div className="flex items-center gap-3 pt-1">
          <button
            onClick={() => mutation.mutate()}
            disabled={mutation.isPending || ibanInvalid}
            className="px-4 py-2 text-sm font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50"
          >
            Enregistrer
          </button>
          {saved   && <span className="text-sm text-emerald-600">✓ Enregistré</span>}
          {formErr && <span className="text-sm text-red-600">{formErr}</span>}
        </div>
      </div>
    </div>
  );
}
