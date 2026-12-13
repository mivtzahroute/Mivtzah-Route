import { SavedAddress } from '../types/app';

export const DIETARY_OPTIONS = [
  'Gluten-Free',
  'Sugar-Free',
  'Nut-Free',
  'Dairy-Free',
  'Vegetarian / Vegan',
  'Cholov Yisroel',
] as const;

export type DietaryOption = (typeof DIETARY_OPTIONS)[number];

export type TriFilterMode = 'any' | 'only' | 'exclude';

export interface ContactTraitFilter {
  mezuzah: TriFilterMode;
  tefillin: TriFilterMode;
  dietary: Partial<Record<DietaryOption, TriFilterMode>>;
}

export const EMPTY_TRAIT_FILTER: ContactTraitFilter = {
  mezuzah: 'any',
  tefillin: 'any',
  dietary: {},
};

export function hasMitzvahTrait(addr: SavedAddress, key: 'Mezuzah' | 'Tefillin'): boolean {
  const val = addr.customFieldValues?.[key];
  return Boolean(val && val.toLowerCase() !== 'no' && val.toLowerCase() !== 'false');
}

export function getDietaryTraits(addr: SavedAddress): DietaryOption[] {
  const raw = addr.customFieldValues?.Dietary;
  if (!raw) return [];
  const parts = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return DIETARY_OPTIONS.filter((opt) => parts.includes(opt));
}

export function withToggledMitzvahTrait(
  existing: Record<string, string> | undefined,
  key: 'Mezuzah' | 'Tefillin'
): Record<string, string> {
  const next: Record<string, string> = { ...(existing || {}) };
  const currentVal = next[key];
  const isSet = Boolean(
    currentVal && currentVal.toLowerCase() !== 'no' && currentVal.toLowerCase() !== 'false'
  );
  if (isSet) {
    delete next[key];
  } else {
    next[key] = 'Yes';
  }
  return next;
}

export function withToggledDietaryTrait(
  existing: Record<string, string> | undefined,
  option: DietaryOption
): Record<string, string> {
  const next: Record<string, string> = { ...(existing || {}) };
  const raw = next.Dietary || '';
  const current = new Set(
    raw
      .split(',')
      .map((s) => s.trim())
      .filter((s) => DIETARY_OPTIONS.includes(s as DietaryOption))
  );
  if (current.has(option)) {
    current.delete(option);
  } else {
    current.add(option);
  }
  const ordered = DIETARY_OPTIONS.filter((opt) => current.has(opt));
  if (ordered.length > 0) {
    next.Dietary = ordered.join(', ');
  } else {
    delete next.Dietary;
  }
  return next;
}

export function withSetDietaryTraits(
  existing: Record<string, string> | undefined,
  options: DietaryOption[]
): Record<string, string> {
  const next: Record<string, string> = { ...(existing || {}) };
  const ordered = DIETARY_OPTIONS.filter((opt) => options.includes(opt));
  if (ordered.length > 0) {
    next.Dietary = ordered.join(', ');
  } else {
    delete next.Dietary;
  }
  return next;
}

export function matchesContactTraitFilter(
  addr: SavedAddress,
  filter: ContactTraitFilter
): boolean {
  if (filter.mezuzah === 'only' && !hasMitzvahTrait(addr, 'Mezuzah')) return false;
  if (filter.mezuzah === 'exclude' && hasMitzvahTrait(addr, 'Mezuzah')) return false;

  if (filter.tefillin === 'only' && !hasMitzvahTrait(addr, 'Tefillin')) return false;
  if (filter.tefillin === 'exclude' && hasMitzvahTrait(addr, 'Tefillin')) return false;

  const dietSet = new Set(getDietaryTraits(addr));
  for (const opt of DIETARY_OPTIONS) {
    const mode = filter.dietary[opt];
    if (mode === 'only' && !dietSet.has(opt)) return false;
    if (mode === 'exclude' && dietSet.has(opt)) return false;
  }

  return true;
}

export function hasActiveTraitFilters(filter: ContactTraitFilter): boolean {
  if (filter.mezuzah !== 'any' || filter.tefillin !== 'any') return true;
  return DIETARY_OPTIONS.some((opt) => filter.dietary[opt] && filter.dietary[opt] !== 'any');
}
