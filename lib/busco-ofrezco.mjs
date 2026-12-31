export const BUSCO_CATEGORIES = [
  'alimentos',
  'repuestos',
  'tecnologia',
  'hogar',
  'servicios',
  'transporte',
  'viviendas',
  'agricultura',
  'empleo',
  'ropa',
  'herramientas',
  'otros',
];

export const BUSCO_KINDS = ['busco', 'ofrezco'];
export const BUSCO_OPERATIONS = ['comprar', 'vender', 'intercambiar', 'regalar', 'prestar', 'contratar', 'trabajar'];

export function normalizeBuscoText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function scoreBuscoMatch(need, offer) {
  if (!need || !offer || need.kind === offer.kind) return 0;
  if (need.category !== offer.category) return 0;

  let score = 40;
  const needText = normalizeBuscoText(`${need.title || ''} ${need.description || ''}`);
  const offerText = normalizeBuscoText(`${offer.title || ''} ${offer.description || ''}`);
  const needWords = new Set(needText.split(' ').filter((word) => word.length > 2));
  const offerWords = new Set(offerText.split(' ').filter((word) => word.length > 2));
  const overlap = [...needWords].filter((word) => offerWords.has(word)).length;
  const union = new Set([...needWords, ...offerWords]).size;
  if (union) score += Math.round((overlap / union) * 35);

  if (need.province && offer.province && need.province === offer.province) score += 15;
  if (need.municipality && offer.municipality && need.municipality === offer.municipality) score += 10;

  return Math.min(100, score);
}

export const BUSCO_REPORT_STATUSES = ['pending', 'reviewed', 'dismissed', 'action_taken'];
