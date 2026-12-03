/** Tags the API accepts for a guest, with the label staff read. */
export const GUEST_TAGS: readonly string[] = [
  'vip',
  'family',
  'honeymoon',
  'business',
  'regular',
  'pet friendly',
  'accessibility needs',
  'loyalty member',
  'early check-in',
  'late checkout',
];

const TAG_LABELS: Record<string, string> = {
  vip: 'VIP',
  family: 'Familia',
  honeymoon: 'Luna de miel',
  business: 'Negocios',
  regular: 'Regular',
  'pet friendly': 'Mascotas',
  'accessibility needs': 'Accesibilidad',
  'loyalty member': 'Miembro fidelidad',
  'early check-in': 'Check-in temprano',
  'late checkout': 'Check-out tardío',
};

export function tagLabel(tag: string): string {
  return TAG_LABELS[tag] ?? tag;
}
