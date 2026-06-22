import { apiFetch, authHeaders, API_ORIGIN } from './http';

export type CrmUser = {
  id:           number;
  user_name:    string;
  id_profil:    number;
  id_affiliate: number;         // affiliate de sa team (info) ; > 0 = membre d'un affilié
  owned_affiliate_id?: number;  // affiliate dont CE crmuser est propriétaire (agence) → touche le zone/lead
};

export type CommerciauxResponse = {
  data: CrmUser[];
};

export async function getCommerciaux(): Promise<CommerciauxResponse> {
  const res = await apiFetch(`${API_ORIGIN}/api/commerciaux`, { headers: authHeaders() });
  if (!res.ok) throw new Error('Erreur chargement commerciaux');
  return res.json();
}
