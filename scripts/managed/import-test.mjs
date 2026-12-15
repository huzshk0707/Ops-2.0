import assert from 'node:assert/strict';
export async function importTest({ q, work, prepare, approve, day, session }) {
  let row = 0;
  function source(kind, values, id = crypto.randomUUID(), expected = null) {
    return { kind, values, id, expected, verified: true, asOf: day, digest: 'f'.repeat(64), row: ++row };
  }
  const preview = (...rows) => prepare('canonical', { rows });
  async function commit(...rows) {
    const ticket = await preview(...rows);
    const saved = await approve(ticket);
    assert.equal(saved.saved, rows.length);
    assert.deepEqual(await work('receipt', { ticket: ticket.ticket }), saved);
    return ticket;
  }
  const property = source('property', {
    street_address: '12 Synthetic Street',
    city: 'Testville',
    state: 'KY',
    postal_code: '00000',
  });
  await assert.rejects(preview(property), { code: '42501' });
  await q('update ops_managed.reviewers set canonical=true');
  await assert.rejects(preview({ ...property, verified: false }));
  await assert.rejects(
    preview({ ...property, values: { ...property.values, verification_status: 'verified' } }),
  );
  await assert.rejects(preview(property, property));
  const unit = source('unit', {
    property_id: property.id,
    unit_code: 'EX-Z',
    unit_label: 'Room Z',
    unit_class: 'room',
  });
  await assert.rejects(preview(unit));
  await commit(property);
  await commit(unit);
  const person = source('person', {
    source_person_key: 'CI-PERSON',
    display_name: 'Example Resident',
    phone: '555-0101',
    email: 'example@example.invalid',
  });
  const conflict = source('person', person.values);
  await assert.rejects(commit(person, conflict), { code: '23505' });
  assert.equal((await q('select id from public.people where id=$1', [person.id])).length, 0);
  const first = await commit(person);
  await assert.rejects(preview({ ...person, id: crypto.randomUUID() }));
  const tenancy = source('tenancy', { unit_id: unit.id, move_in_date: '2025-01-01', status: 'active' });
  await commit(tenancy);
  await commit(source('party', { person_id: person.id, tenancy_id: tenancy.id, party_role: 'tenant' }));
  const lease = source('lease', {
    source_lease_key: 'CI-LEASE',
    tenancy_id: tenancy.id,
    unit_id: unit.id,
    lease_status: 'active',
    term_start: '2025-01-01',
    term_end: '2026-01-01',
  });
  await commit(lease);
  const rent = source('rent', {
    lease_id: lease.id,
    rent_kind: 'contracted',
    amount_usd: '900.00',
    billing_period: 'monthly',
    effective_from: '2025-01-01',
  });
  await assert.rejects(preview({ ...rent, values: { ...rent.values, amount_usd: '1.999' } }));
  await commit(rent);
  await assert.rejects(preview(source('rent', rent.values)));
  const expected = (await q('select updated_at::text v from public.people where id=$1', [person.id]))[0].v;
  const correction = source('person', { phone: '555-0102' }, person.id, expected);
  await assert.rejects(preview({ ...correction, values: { source_person_key: 'NEW' } }));
  const stale = await preview(source('person', { phone: '555-0103' }, person.id, expected));
  assert.equal(stale.body.rows[0].before.phone, '555-0101');
  await commit(correction);
  await assert.rejects(approve(stale), { code: '40001' });
  await assert.rejects(work('receipt', { ticket: first.ticket }), { code: '40001' });
  const { directory } = await session.snapshot();
  assert.equal(directory.people.find((p) => p.id === person.id).phone, '555-0102');
  assert.equal(directory.people.find((p) => p.id === person.id).email, person.values.email);
  assert.equal(directory.rents.find((r) => r.id === rent.id).amount_usd, '900.00');
  assert.equal(directory.units.find((u) => u.id === unit.id).propertyId, property.id);
  assert.equal(directory.leases.find((l) => l.id === lease.id).tenancy_id, tenancy.id);
  await q('update ops_managed.reviewers set canonical=false');
  console.log(
    '[workday] Canonical import, correction, contact and rent snapshot, identity, rollback, replay and stale denial passed',
  );
}
