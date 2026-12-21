// Adapted from Oaktown-ops d1c01a3. Only tenants of the selected unit can be suggested.
export function current(value) {
  return /^(?:Active|Current(?:\s*[-–]\s*month[ -]to[ -]month)?|Ending soon)$/i.test(
    String(value ?? '').trim(),
  );
}

const comparable = (value) => value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
const missing = 'Tenant names incomplete · Verify in Portfolio';

/** @param {string} unitId @param {Partial<import("../directory").Directory>} [data] */
export function fromUnit(unitId, { tenancies = [], parties = [], people = [] } = {}) {
  const active = tenancies.filter((t) => t.unit_id === unitId && current(t.status));
  if (!active.length) return { name: '', reason: 'No current tenancy linked to this unit' };
  if (active.length !== 1) return { name: '', reason: 'More than one current tenancy · Check Portfolio' };
  const ids = new Set(
    parties
      .filter(
        (p) => p.tenancy_id === active[0].id && p.party_role?.trim().toLowerCase() === 'tenant' && !p.to_date,
      )
      .map((p) => p.person_id),
  );
  if (!ids.size) return { name: '', reason: 'No tenant linked to this tenancy' };
  const linked = people.filter((p) => ids.has(p.id));
  if (linked.length !== ids.size || new Set(linked.map((p) => p.id)).size !== ids.size)
    return { name: '', reason: missing };
  const names = linked.map((p) => p.display_name);
  if (
    names.some(
      (name) =>
        typeof name !== 'string' ||
        /[\r\n]/.test(name) ||
        !/\p{L}/u.test(name) ||
        /^(unknown|unnamed|tenant name required|all occupants|n\/a|tbd|vacant)$/i.test(comparable(name)),
    )
  )
    return { name: '', reason: missing };
  // Compare normalized forms only. Preserve the actual display text in the notice.
  const name = names.join(' and ');
  if (new Set(names.map(comparable)).size !== ids.size || name.length > 2000)
    return { name: '', reason: 'Ambiguous tenant names · Check Portfolio' };
  return { name, reason: 'Current tenancy · Verify before use' };
}
