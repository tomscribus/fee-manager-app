import { authHeaders, API_ORIGIN } from './http';

export type CrmUser = {
  id:        number;
  user_name: string;
  id_profil: number;
};

export type CommerciauxResponse = {
  data: CrmUser[];
};

export async function getCommerciaux(): Promise<CommerciauxResponse> {
  const res = await fetch(`${API_ORIGIN}/api/commerciaux`, { headers: authHeaders() });
  if (!res.ok) throw new Error('Erreur chargement commerciaux');
  return res.json();
}
