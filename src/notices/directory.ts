import type { PropertyRecord, UnitRecord } from '../types/ops';
import { newNotice, type Batch } from './batch';
import { isValidIsoDate, toEasternLocalDate } from '../domain/v1Parity';
import { current, fromUnit } from './v1/notice-recipient';
import { lookup } from './v1/notice-contact';

export interface Directory {
  properties: (Pick<
    PropertyRecord,
    'id' | 'streetAddress' | 'city' | 'state' | 'postalCode' | 'landlordEntity'
  > &
    Partial<PropertyRecord>)[];
  units: (Pick<UnitRecord, 'id' | 'propertyId' | 'unitCode' | 'unitLabel' | 'unitClass' | 'occupancyStatus'> &
    Partial<UnitRecord>)[];
  addressees?: { property_id: string; notice_addressee_text: string }[];
  tenancies?: {
    id: string;
    unit_id: string;
    status: string;
    move_in_date?: string | null;
    move_out_date?: string | null;
  }[];
  parties?: {
    tenancy_id: string;
    person_id: string;
    party_role: string;
    from_date?: string | null;
    to_date?: string | null;
  }[];
  people?: {
    id: string;
    display_name: string;
    email?: string | null;
    phone?: string | null;
    contact_verification?: string;
  }[];
  rents?: {
    id: string;
    lease_id: string;
    amount_usd: string;
    billing_period: string;
    effective_from: string | null;
    effective_to: string | null;
    rent_kind: string;
    verification_status: string;
  }[];
  leases?: {
    unit_id: string;
    tenancy_id: string | null;
    id?: string;
    lease_label?: string;
    source_lease_key?: string;
    lease_status?: string;
    term_start?: string;
    term_end?: string;
    verification_status?: string;
  }[];
  bookings?: {
    unit_id: string;
    source_booking_key?: string;
    booking_label?: string;
    status?: string;
    check_in?: string;
    check_out?: string;
  }[];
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
  people: [
    {
      id: 'demo-person',
      display_name: 'Morgan Ellis (Fictional)',
      email: 'morgan@example.invalid',
      contact_verification: 'verified',
    },
  ],
  leases: [{ unit_id: 'demo-u0', tenancy_id: 'demo-t' }],
  addressees: [{ property_id: 'demo-p1', notice_addressee_text: 'Avery Morgan (Fictional)' }],
};

// The staff snapshot already bounds move-in, move-out and party start dates in
// Eastern time. Apply the same bounds to dated records supplied by other adapters.
// Only pass the name links the notice needs. Never use property-wide mailing history.
export function staffNoticeDirectory(
  data: Directory,
  day = toEasternLocalDate(new Date().toISOString()),
): Directory {
  const covers = (start?: string | null, end?: string | null) =>
    (!start || (isValidIsoDate(start) && start <= day)) && (!end || (isValidIsoDate(end) && end > day));
  const tenancies = data.tenancies
    ?.filter((t) => current(t.status) && covers(t.move_in_date, t.move_out_date))
    .map(({ id, unit_id, status }) => ({ id, unit_id, status }));
  const active = new Set(tenancies?.map((t) => t.id));
  const parties = data.parties
    ?.filter(
      (p) =>
        active.has(p.tenancy_id) &&
        p.party_role?.trim().toLowerCase() === 'tenant' &&
        covers(p.from_date, p.to_date),
    )
    .map(({ tenancy_id, person_id, party_role }) => ({ tenancy_id, person_id, party_role }));
  const tenants = new Set(parties?.map((p) => p.person_id));
  return {
    properties: data.properties,
    units: data.units,
    aliases: data.aliases,
    tenancies,
    parties,
    people: data.people
      ?.filter((p) => tenants.has(p.id))
      .map(({ id, display_name }) => ({ id, display_name })),
  };
}

export function emailLookup(data: Directory, source: string | undefined, tenant: string) {
  if (!data.leases || !data.people || !data.parties)
    return { emails: [], message: 'Linked lease contacts unavailable. Verify the email separately.' };
  const matches = data.units.filter((u) => u.id === source || u.propertyId === source);
  const active = data.tenancies?.filter(
    (t) =>
      t.unit_id === matches[0]?.id && /^(Current( - month to month)?|Ending soon)$/i.test(t.status.trim()),
  );
  if (matches.length !== 1 || active?.length !== 1)
    return { emails: [], message: 'Verify the current tenancy in Portfolio.' };
  const parties = data.parties.filter(
    (p) => p.tenancy_id === active[0].id && !p.to_date && p.party_role.toLowerCase() === 'tenant',
  );
  const people = data.people.filter((p) => parties.some((a) => a.person_id === p.id));
  if (
    people.length !== parties.length ||
    people.some((p) => p.contact_verification !== 'verified') ||
    new Set(people.map((p) => p.display_name.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase()))
      .size !== people.length
  )
    return { emails: [], message: 'Contact missing, ambiguous or unverified. Check Portfolio.' };
  return lookup(
    { ...data, parties, people, units: data.units.map((u) => ({ id: u.id, property_id: u.propertyId })) },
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
      const entries = data.addressees?.filter((a) => a.property_id === p.id) ?? [];
      const addressee = sole && entries.length === 1 && entries[0].notice_addressee_text.trim();
      const linked = fromUnit(u.id, data);
      const tenant = sole && entries.length > 1 ? '' : addressee || linked.name;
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
export function linkedUnit(items: Item[], id?: string) {
  if (!id) return;
  return items.find((i) => i.unit.id === id) ?? items.find((i) => i.sole && i.prop.id === id);
}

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
