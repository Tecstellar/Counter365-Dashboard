type Row = Record<string, any>;

const timeOf = (r: Row) => new Date(r.created_at || r.date).getTime();

/** Browser-cached responses for these shops that the server has no copy of. */
export function findStranded(local: Row[], server: Row[], shopIds: Set<string>, before: number): Row[] {
  const sameAs = (a: Row) => (b: Row) =>
    a.id === b.id ||
    (a.shop_id === b.shop_id && (Math.abs(timeOf(a) - timeOf(b)) < 1000 || Boolean(a.notes && a.notes === b.notes)));
  const out: Row[] = [];
  for (const r of local) {
    if (!r?.id || !shopIds.has(r.shop_id) || !(timeOf(r) < before)) continue;
    if (!server.some(sameAs(r)) && !out.some(sameAs(r))) out.push(r);
  }
  return out;
}
