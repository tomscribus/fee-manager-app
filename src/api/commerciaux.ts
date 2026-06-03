export type CrmUser = {
  id:        number;
  user_name: string;
  id_profil: number;
};

export type CommerciauxResponse = {
  data: CrmUser[];
};

export async function getCommerciaux(): Promise<CommerciauxResponse> {
  const res = await fetch('/api/commerciaux');
  if (!res.ok) throw new Error('Erreur chargement commerciaux');
  return res.json();
}
