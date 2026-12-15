// Adapter for the uninstalled ops_directory_snapshot candidate.
import {
  mapSupabaseProperty,
  mapSupabaseUnit,
  type RawSupabasePropertyRow,
  type RawSupabaseUnitRow,
} from '../services/supabaseMappers';
import type { Directory } from '../notices/directory';
import { normalize, type Form } from './propertyModel';

type Snapshot = Required<Omit<Directory, 'properties' | 'units' | 'aliases' | 'rents'>> & {
  properties: RawSupabasePropertyRow[];
  units: RawSupabaseUnitRow[];
  propertyAliases: { property_id: string; alias: string }[];
  unitAliases: { unit_id: string; alias: string }[];
};
export function fromSnapshot(data: Snapshot): Directory {
  const {
    properties,
    units,
    propertyAliases,
    unitAliases,
    addressees,
    parties,
    people,
    leases,
    tenancies,
    bookings,
  } = data;
  function check(condition: unknown) {
    if (!condition) throw Error('Incomplete directory. Refresh and verify the linked records.');
  }
  for (const rows of [
    properties,
    units,
    propertyAliases,
    unitAliases,
    addressees,
    parties,
    people,
    leases,
    tenancies,
    bookings,
  ])
    check(Array.isArray(rows));
  function ids(rows: { id: string }[]) {
    const keys = new Set(rows.map((r) => r.id));
    check(keys.size === rows.length && rows.every((r) => !!r.id));
    return keys;
  }
  const p = ids(properties),
    u = ids(units),
    persons = ids(people),
    groups = ids(tenancies);
  ids(leases.map(l=>({id:l.id??""})));
  check(units.every((r) => p.has(r.property_id) && !p.has(r.id)));
  check(
    addressees.every((r) => p.has(r.property_id)) &&
      new Set(addressees.map((r) => r.property_id)).size === addressees.length,
  );
  check(tenancies.every((t) => u.has(t.unit_id)) && bookings.every((b) => u.has(b.unit_id)));
  check(parties.every((a) => groups.has(a.tenancy_id) && persons.has(a.person_id)));
  check(
    leases.every(
      (l) =>
        u.has(l.unit_id) &&
        (!l.tenancy_id || tenancies.some((t) => t.id === l.tenancy_id && t.unit_id === l.unit_id)),
    ),
  );
  const aliases: Record<string, string[]> = Object.create(null);
  for (const r of propertyAliases) {
    check(p.has(r.property_id));
    (aliases[r.property_id] ??= []).push(r.alias);
  }
  for (const r of unitAliases) {
    check(u.has(r.unit_id));
    (aliases[r.unit_id] ??= []).push(r.alias);
  }
  return {
    properties: properties.map(mapSupabaseProperty),
    units: units.map(mapSupabaseUnit),
    aliases,
    addressees,
    parties,
    people,
    leases,
    tenancies,
    bookings,
  };
}
export function propertyRequest(id: string | null, version: string | null, input: Form) {
  if (!!id !== !!version) throw Error('Reopen the property before saving.');
  return { p_id: id, p_expected_updated_at: version, p_data: normalize(input) };
}
