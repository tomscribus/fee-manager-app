export type SaleItem = {
  id: number;
  description: string;
  quantity: number;
  unitPrice: number;
  taxRate: number;
  total: number;
};

export type Sale = {
  id: number;
  number: string;
  date: string;
  dueDate: string;
  status: 'draft' | 'sent' | 'paid' | 'overdue' | 'cancelled';
  currency: string;
  subtotal: number;
  taxAmount: number;
  total: number;
  items: SaleItem[];
  sales: { id: number; name: string; region: string };
};

export async function getSales(): Promise<Sale[]> {
  const res = await fetch('/api/sales');
  if (!res.ok) throw new Error('Erreur lors du chargement des ventes');
  return res.json();
}
