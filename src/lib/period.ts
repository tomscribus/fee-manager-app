// Libellé de PÉRIODE d'un relevé = du plus ancien au plus récent des dates de POSE
// (les devis du relevé sont déjà filtrés « posés » côté CRM, donc installDate est réel).
// Repli : si aucune date de pose, on retombe sur le mois de génération (createdAt).

export function periodLabel(
  minInstall: string | null | undefined,
  maxInstall: string | null | undefined,
  createdAt: string,
): string {
  if (!minInstall || !maxInstall) {
    return new Date(createdAt).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  }
  const a = new Date(minInstall);
  const b = new Date(maxInstall);
  // Même jour → une seule date.
  if (minInstall.slice(0, 10) === maxInstall.slice(0, 10)) {
    return a.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
  }
  // Même mois → un seul libellé de mois (« juin 2026 »).
  if (a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth()) {
    return a.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  }
  // À cheval → plage « 12 avr. → 28 juin 2026 ».
  const from = a.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' });
  const to   = b.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
  return `${from} → ${to}`;
}

// Min/max des dates de pose d'une liste de lignes (pour le détail/PDF qui ont items[]).
export function installRange(
  items: { installDate: string | null }[],
): { min: string | null; max: string | null } {
  const dates = items.map(i => i.installDate).filter((d): d is string => !!d).sort();
  return { min: dates[0] ?? null, max: dates[dates.length - 1] ?? null };
}
