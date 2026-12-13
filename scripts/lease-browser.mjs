import assert from 'node:assert/strict';
import { fixture } from './phase3-tests/lease-template-fixture.cjs';
export async function leaseFlow(page, dir, version) {
  const frame = page.frameLocator('iframe[title="Lease tools"]');
  const field = (id) => frame.locator('#' + id);
  const click = (name) => frame.getByRole('button', { name, exact: true }).click();
  const download = async (name, trigger) => {
    const [file] = await Promise.all([page.waitForEvent('download', { timeout: 12000 }), trigger()]);
    await file.saveAs(dir + '/' + version + '-' + name);
    console.log(version, name, file.suggestedFilename());
  };
  await frame.locator('[data-case-id]').first().waitFor();
  await frame.getByRole('button', { name: /EX-002/ }).click();
  await field('ops-renewals-detail').getByText('Whole property', { exact: true }).waitFor();
  await frame.getByRole('button', { name: /EX-001/ }).click();
  await field('tracker-message').fill('Sent the renewal for signature');
  await field('tracker-save').click();
  await field('tracker-feedback')
    .filter({ hasText: /verified/ })
    .waitFor();
  await click('Renewal PDF');
  await field('renewal-unit').selectOption('demo-u0');
  await field('renewal-start').fill('2027-01-01');
  await field('renewal-end').fill('2027-12-31');
  await field('renewal-rent').fill('1200.00');
  await field('renewal-pets').fill('None');
  for (let i = 0; i < 5; i++) await field('renewal-utility-' + i).selectOption('Tenant');
  for (let i = 0; i < 7; i++) await field('renewal-appliance-' + i).selectOption('No');
  await field('renewal-verified').check();
  await click('Review renewal inputs');
  await field('renewal-download-pdf').waitFor();
  await click('Renewal Watch');
  await click('Renewal PDF');
  await download('renewal.pdf', () => field('renewal-download-pdf').click());
  await field('renewal-rent').fill('1201');
  assert.equal(await field('renewal-output').isVisible(), false);
  await field('renewal-prepare-full').click();
  await click('View all');
  const { state } = await fixture();
  state.unitId = 'demo-u0';
  const restored = await field('newlease-download').evaluate((el, state) => {
    const draft = el.ownerDocument.defaultView.OpsLeaseDraft;
    draft.restore(state);
    return draft.getState();
  }, state);
  assert.equal(restored.unitId, 'demo-u0');
  assert.deepEqual(restored.conditions, state.conditions);
  assert.equal(await field('newlease-download').isDisabled(), true);
  await download('condition.pdf', () => field('newlease-condition-preview').click());
  await click('Suggest original room positions');
  await download('page8.pdf', () => click('Preview original Page 8'));
  await click('Deposit packet');
  for (const [id, value] of Object.entries({
    address: '100 Fictional Road, Example City, KY 40000',
    security: '1000',
    rent: '1025',
    pets: '1',
    'move-in': '2027-02-20',
    greeting: 'Example',
    sender: 'Demo Staff',
  }))
    await field('deposit-' + id).fill(value);
  await frame.locator('[data-signer=name]').fill('Example Applicant');
  await frame.locator('[data-signer=email]').fill('applicant@example.invalid');
  await field('deposit-approved').check();
  await field('deposit-review').click();
  await download('packet.zip', () => field('deposit-packet').click());
  assert.equal(await field('newlease-download').isDisabled(), true);
}
