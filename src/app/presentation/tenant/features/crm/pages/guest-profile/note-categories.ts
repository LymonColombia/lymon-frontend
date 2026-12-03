import { CrmGuestNoteCategory } from '@/domain/tenant/crm/crm-guest.model';

export interface NoteCategoryMeta {
  id: CrmGuestNoteCategory;
  label: string;
  /** Colour class from the design: gen, pref, beh, inc. */
  cls: string;
  placeholder: string;
}

export const NOTE_MAX_LENGTH = 280;

export const NOTE_CATEGORIES: readonly NoteCategoryMeta[] = [
  { id: 'general', label: 'General', cls: 'gen', placeholder: 'Algo que el equipo deba saber' },
  { id: 'preference', label: 'Preferencial', cls: 'pref', placeholder: 'Ej.: prefiere piso alto, almohada firme' },
  { id: 'behavior', label: 'Comportamiento', cls: 'beh', placeholder: 'Ej.: muy amable con el equipo' },
  { id: 'incident', label: 'Incidente', cls: 'inc', placeholder: 'Qué pasó, cuándo y qué se hizo' },
];

export function noteCategory(id: CrmGuestNoteCategory): NoteCategoryMeta {
  return NOTE_CATEGORIES.find((c) => c.id === id) ?? NOTE_CATEGORIES[0];
}
