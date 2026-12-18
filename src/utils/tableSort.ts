export type SortDir = 'asc' | 'desc';

export interface TableSortState<K extends string = string> {
  key: K;
  dir: SortDir;
}

export function nextSortState<K extends string>(
  current: TableSortState<K> | null,
  key: K,
  defaultDir: SortDir = 'desc'
): TableSortState<K> {
  if (current && current.key === key) {
    return { key, dir: current.dir === 'asc' ? 'desc' : 'asc' };
  }
  return { key, dir: defaultDir };
}

function toComparable(val: unknown): { missing: boolean; num?: number; str?: string } {
  if (val === null || val === undefined) return { missing: true };
  if (val instanceof Date) {
    const t = val.getTime();
    return isNaN(t) ? { missing: true } : { missing: false, num: t };
  }
  if (typeof val === 'number') {
    return isNaN(val) ? { missing: true } : { missing: false, num: val };
  }
  if (typeof val === 'boolean') {
    return { missing: false, num: val ? 1 : 0 };
  }
  const s = String(val).trim();
  if (!s || s === '—' || s === '-') return { missing: true };
  return { missing: false, str: s.toLowerCase() };
}

export function sortByAccessors<T, K extends string>(
  items: readonly T[],
  sort: TableSortState<K> | null,
  accessors: Partial<Record<K, (item: T) => unknown>>
): T[] {
  if (!sort) return [...items];
  const getter = accessors[sort.key];
  if (!getter) return [...items];

  const mult = sort.dir === 'asc' ? 1 : -1;
  return [...items].sort((a, b) => {
    const ca = toComparable(getter(a));
    const cb = toComparable(getter(b));

    if (ca.missing && cb.missing) return 0;
    if (ca.missing) return 1;
    if (cb.missing) return -1;

    if (ca.num !== undefined && cb.num !== undefined) {
      if (ca.num === cb.num) return 0;
      return ca.num < cb.num ? -1 * mult : 1 * mult;
    }

    const sa = ca.str ?? '';
    const sb = cb.str ?? '';
    return sa.localeCompare(sb, undefined, { numeric: true, sensitivity: 'base' }) * mult;
  });
}
