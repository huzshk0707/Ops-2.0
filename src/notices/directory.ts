import type { PropertyRecord, UnitRecord } from '../types/ops';
import { newNotice, type Batch } from './batch';
import { fromUnit } from './v1/notice-recipient';
import { lookup } from './v1/notice-contact';

export interface Directory {
  properties: Pick<
    PropertyRecord,
    'id' | 'streetAddress' | 'city' | 'state' | 'postalCode' | 'landlordEntity'
  >[];
  units: Pick<UnitRecord, 'id' | 'propertyId' | 'unitCode' | 'unitLabel' | 'unitClass' | 'occupancyStatus'>[];
  addressees?: { property_id: string; notice_addressee_text: string }[];
  tenancies?: { id: string; unit_id: string; status: string }[];
  parties?: { tenancy_id: string; person_id: string; party_role: string; to_date?: string }[];
  people?: { id: string; display_name: string; email?: string }[];
  leases?: { unit_id: string; tenancy_id: string }[];
  aliases?: Record<string, string[]>;
}

export const fictionalDirectory: Directory = {
  properties: ['100 Oakview Terrace', '210 Maple Crest', '325 Cedar Lane', '400 Willow Court'].map(
    (streetAddress, i) => ({
      id: 'demo-p' + i,
      streetAddress,
      city: 'Example City',
      state: 'KY',
      postalCode: '40001',
      landlordEntity: 'Example Homes LLC dba Example Rentals',
    }),
  ),
  units: ['204', '205', '3B', '1A', 'MAIN'].map((unitLabel, i) => ({
    id: 'demo-u' + i,
    propertyId: 'demo-p' + Math.max(0, i - 1),
    unitCode: 'EX-' + unitLabel,
    unitLabel,
    unitClass: 'Residential',
    occupancyStatus: null,
  })),
  aliases: { 'demo-p0': ['Oakview'], 'demo-u2': ['Maple 3B'] },
  tenancies: [{ id: 'demo-t', unit_id: 'demo-u0', status: 'Current' }],
  parties: [{ tenancy_id: 'demo-t', person_id: 'demo-person', party_role: 'Tenant' }],
  people: [{ id: 'demo-person', display_name: 'Morgan Ellis (Fictional)', email: 'morgan@example.invalid' }],
  leases: [{ unit_id: 'demo-u0', tenancy_id: 'demo-t' }],
  addressees: [{ property_id: 'demo-p1', notice_addressee_text: 'Avery Morgan (Fictional)' }],
};

export function emailLookup(data: Directory, source: string | undefined, tenant: string) {
  if (!data.leases || !data.people || !data.parties)
    return { emails: [], message: 'Linked lease contacts unavailable. Verify the email separately.' };
  return lookup(
    { ...data, units: data.units.map((u) => ({ id: u.id, property_id: u.propertyId })) },
    source,
    tenant,
  );
}
export function directoryItems(data: Directory) {
  const props = new Map(data.properties.map((p) => [p.id, p]));
  return data.units
    .flatMap((u) => {
      const p = props.get(u.propertyId);
      if (!p) return [];
      const label = u.unitLabel?.trim() ?? '';
      const unitDisplay = /^main$/i.test(label) ? '' : /^\d+[A-Za-z]?$/.test(label) ? 'Unit ' + label : label;
      const street = [p.streetAddress, unitDisplay].filter(Boolean).join(' ');
      const cityline = p.city && p.state && p.postalCode ? `${p.city}, ${p.state} ${p.postalCode}` : '';
      const sole = data.units.filter((x) => x.propertyId === p.id).length === 1;
      const addressee =
        sole && data.addressees?.find((a) => a.property_id === p.id)?.notice_addressee_text.trim();
      const linked = fromUnit(u.id, data);
      const tenant = addressee || linked.name;
      return [
        {
          unit: { id: u.id, unit_code: u.unitCode },
          unitDisplay,
          prop: {
            id: p.id,
            street_address: p.streetAddress,
            city: p.city,
            state: p.state,
            postal_code: p.postalCode,
          },
          propertyAliases: data.aliases?.[p.id] ?? [],
          unitAliases: data.aliases?.[u.id] ?? [],
          search: [
            street,
            p.city,
            p.state,
            p.postalCode,
            u.unitCode,
            u.unitClass,
            u.occupancyStatus,
            ...(data.aliases?.[p.id] ?? []),
            ...(data.aliases?.[u.id] ?? []),
          ]
            .join(' ')
            .toLowerCase(),
          tenant,
          source: addressee
            ? 'Address addressee · verify'
            : data.tenancies
              ? linked.reason
              : 'Enter recipient manually',
          street,
          cityline,
          owner: p.landlordEntity ?? '',
          sole,
        },
      ];
    })
    .sort((a, b) => a.street.localeCompare(b.street, 'en', { numeric: true }));
}
export type Item = ReturnType<typeof directoryItems>[number];
export function search(items: Item[], text: string) {
  const query = text.trim().toLowerCase();
  const explicit = query.match(/(?:^|\s)((?:unit|lot)\s+\d+[a-z]?)(?=\s|$)/);
  return items.filter(
    (i) =>
      (!explicit || i.unitDisplay.toLowerCase() === explicit[1]) &&
      query.split(/\s+/).every((word) => i.search.includes(word)),
  );
}
export function addUnits(batch: Batch, items: Item[]): Batch {
  const properties = new Map(batch.properties.map((p) => [p.id, p]));
  const updated = items.map((item) => {
    const { street, cityline, owner, tenant, unit, prop, sole } = item;
    properties.set(unit.id, { id: unit.id, street, cityline, owner });
    const old =
      batch.notices.find((n) => n.sourcePropertyId === unit.id) ??
      (sole ? batch.notices.find((n) => n.sourcePropertyId === prop.id) : undefined);
    // Re-selecting a unit must not overwrite a reviewed mailing correction.
    return {
      ...(old ?? newNotice()),
      sourcePropertyId: unit.id,
      tenant: old?.tenant || tenant,
      owner: old?.owner || owner,
      street: old?.street || street,
      cityline: old?.cityline || cityline,
    };
  });
  const notices = [...updated, ...batch.notices.filter((n) => !updated.some((x) => x.id === n.id))];
  if (!items.length || new Set(items.map((x) => x.unit.id)).size !== items.length)
    throw Error('Select distinct units.');
  if (notices.length > 250 || properties.size > 1000)
    throw Error('Batch limit reached. Export your drafts first.');
  return { notices, properties: [...properties.values()], selected: updated[0].id };
}
