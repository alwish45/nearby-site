// claim.html: claiming a listing on the website, with every answer from the
// server faked (nothing here reaches the real one).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openPage, SITE } from './site.mjs';
import { closeBrowser } from './helpers.mjs';
after(closeBrowser);

const ID = '11111111-1111-4111-8111-111111111111', ID2 = '22222222-2222-4222-8222-222222222222';
const CLAIM = { id: '33333333-3333-4333-8333-333333333333', status: 'pending', verify_code: 'nearby-abc123', proven_at: null };
const base = over => ({
  business_preview: () => ({ name: 'Joe’s Bar', city: 'SLC', claimed: false }),
  businesses: () => [{ website: 'https://www.joesbar.com/menu', phone: '801-555-0100' }],
  otp: () => ({}), verify: () => ({ access_token: 'tok', expires_in: 3600 }),
  request_business_claim: () => CLAIM, ...over,
});
const open = (over, path = `claim.html?b=${ID}`) => openPage(path, { handlers: base(over) });
async function signIn(p, email = 'joe@gmail.com') {
  await p.page.waitForSelector('#f-start');
  await p.page.fill('#c-name', 'Joe'); await p.page.fill('#c-email', email);
  await p.page.click('#f-start button[type=submit]');
  await p.page.fill('#c-code', '123 456'); await p.page.click('#f-code button[type=submit]');
}
const text = p => p.page.textContent('#claimstep');
const waitText = (p, re) => p.page.waitForFunction(r => new RegExp(r).test(document.getElementById('claimstep').textContent), re);

test('claim: a work email is approved straight away', async () => {
  const p = await open({ request_business_claim: () => ({ ...CLAIM, status: 'approved' }) });
  await signIn(p, 'Joe@JoesBar.com');
  await waitText(p, 'is yours');
  assert.deepEqual(p.calls('otp')[0].body, { email: 'joe@joesbar.com', create_user: true });
  assert.deepEqual(p.calls('verify')[0].body, { type: 'email', email: 'joe@joesbar.com', token: '123456' });
  assert.equal(p.calls('request_business_claim')[0].body.target, ID);
  assert.match(await text(p), /sign in with joe@joesbar\.com/);
  await p.close();
});

test('claim: Gmail, then a code read at the business’s address', async () => {
  let wrong = true;
  const p = await open({ 'verify-claim': b => (b.email ? { sent: true, email: b.email } : wrong ? (wrong = false, { approved: false, message: 'That code isn’t right.' }) : { approved: true }) });
  await signIn(p);
  await p.page.fill('#w-local', 'Info'); await p.page.click('#f-work button');
  await p.page.fill('#w-code', '000000'); await p.page.click('#f-workcode button');
  await waitText(p, 'isn’t right');
  await p.page.fill('#w-code', '654321'); await p.page.click('#f-workcode button');
  await waitText(p, 'is yours');
  assert.deepEqual(p.calls('verify-claim').map(c => c.body), [{ claim_id: CLAIM.id, email: 'info@joesbar.com' }, { claim_id: CLAIM.id, email_code: '000000' }, { claim_id: CLAIM.id, email_code: '654321' }]);
  await p.close();
});

test('claim: a chain’s address is proven, but a person still looks', async () => {
  const p = await open({ 'verify-claim': b => (b.email ? { sent: true, email: b.email } : { approved: false, proven: true }) });
  await signIn(p);
  await p.page.fill('#w-local', 'sam@joesbar.com'); await p.page.click('#f-work button');
  await p.page.fill('#w-code', '654321'); await p.page.click('#f-workcode button');
  await waitText(p, 'Email confirmed');
  assert.equal(p.calls('verify-claim')[0].body.email, 'sam@joesbar.com');
  await p.close();
});

test('claim: no website of their own means no code offers, and no phone means no promised call', async () => {
  for (const website of [null, 'https://facebook.com/joesbar', 'https://joesbar.square.site']) {
    const p = await open({ businesses: () => [{ website, phone: null }] });
    await p.page.waitForSelector('#f-start'); await p.page.fill('#c-phone', '801-555-0199'); // their own number is never the one we call
    await signIn(p);
    await waitText(p, 'We’ll check it’s you');
    assert.equal(await p.page.locator('#f-work, #f-web').count(), 0);
    assert.doesNotMatch(await text(p), /We’ll call/);
    await p.close();
  }
});

test('claim: a reload carries on, and another listing is never claimed unasked', async () => {
  const p = await open({});
  await signIn(p); await p.page.waitForSelector('#f-work');
  await p.page.reload(); await p.page.waitForSelector('#f-work');
  assert.equal(p.calls('otp').length, 1);
  assert.equal(p.calls('request_business_claim').length, 2);
  await p.page.goto(`${SITE}/claim.html?b=${ID2}`); await p.page.waitForSelector('#f-start');
  assert.equal(p.calls('request_business_claim').length, 2);
  assert.equal(await p.page.inputValue('#c-email'), 'joe@gmail.com');
  await p.page.click('#f-start button[type=submit]'); await p.page.waitForSelector('#f-work');
  assert.equal(p.calls('otp').length, 1); // still signed in
  assert.equal(p.calls('request_business_claim')[2].body.target, ID2);
  await p.close();
});

test('claim: mistakes and failures are said, and nothing is lost', async () => {
  let down = true;
  const p = await open({ otp: () => (down ? { __status: 429, __body: {} } : {}), verify: () => ({ __status: 403, __body: { msg: 'expired' } }) });
  await p.page.waitForSelector('#f-start');
  await p.page.fill('#c-name', 'Joe'); await p.page.fill('#c-email', 'joe@gmail.com'); await p.page.fill('#c-phone', '555');
  await p.page.click('#f-start button[type=submit]'); await waitText(p, 'area code');
  await p.page.fill('#c-phone', ''); await p.page.click('#f-start button[type=submit]'); await waitText(p, 'Wait a minute');
  down = false; await p.page.click('#f-start button[type=submit]');
  await p.page.fill('#c-code', '111111'); await p.page.click('#f-code button[type=submit]'); await waitText(p, 'didn’t work');
  assert.equal(p.calls('request_business_claim').length, 0);
  await p.close();
  const q = await open({ 'verify-claim': () => ({ __status: 401, __body: { error: 'Please sign in again.' } }) });
  await signIn(q); await q.page.fill('#w-local', 'info'); await q.page.click('#f-work button');
  await q.page.waitForSelector('#f-start'); await waitText(q, 'signed out');
  assert.equal(await q.page.inputValue('#c-name'), 'Joe');
  await q.close();
});

test('HQ: a claim is rejected through the function (nobody can write to the table)', () => {
  const hq = readFileSync(new URL('../hq-tools.html', import.meta.url), 'utf8');
  assert.match(hq, /rpc\('review_business_claim', \{ claim_id: c\.claim_id, approve: false, notes: reason \}\)/);
  assert.doesNotMatch(hq, /from\('business_claims'\)\s*\.update/);
});
