import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
process.env.NODE_ENV = 'test';
process.env.APP_SECRET = randomBytes(48).toString('hex');
process.env.APP_ORIGIN = 'http://localhost:5173';
process.env.LOG_LEVEL = 'silent';
let mongo, app, models, owner, adminOne, adminTwo, cashier, brothers;
const password = 'A long private passphrase 42';
function actor(response) {
  assert.ok(response.body.csrfToken, JSON.stringify(response.body));
  return { cookie: response.headers['set-cookie'][0].split(';')[0], csrf: response.body.csrfToken, user: response.body.user };
}
function call(who, method, url, body, headers = {}) {
  let req = request(app)[method](url).set('Origin', process.env.APP_ORIGIN);
  if (who) req = req.set('Cookie', who.cookie).set('X-CSRF-Token', who.csrf);
  for (const [key, value] of Object.entries(headers)) req = req.set(key, value);
  return ['get', 'head'].includes(method) ? req : req.send(body ?? {});
}
function input(overrides = {}) {
  return { type: 'in', amount: '100.25', title: 'Customer payment', memberId: brothers?.[0]?.id, ...overrides };
}
async function create(who, data = input()) {
  return call(who, 'post', '/api/entries', data, { 'Idempotency-Key': randomUUID() });
}
async function addBrother(who, name) {
  const response = await call(who, 'post', '/api/team/members', { name });
  assert.equal(response.status, 201, response.text);
  return response.body.member;
}
before(async () => {
  mongo = await MongoMemoryServer.create({ instance: { storageEngine: 'wiredTiger' } });
  process.env.MONGODB_URI = mongo.getUri('cashbook_test');
  models = await import('../src/models/index.js');
  const { connectDatabase } = await import('../src/config/database.js');
  await connectDatabase();
  app = (await import('../src/app.js')).createApp();
  owner = actor(await call(null, 'post', '/api/auth/register', {
    name: 'Ayesha Khan', email: 'owner@example.com', password, currency: 'PKR', timezone: 'Asia/Karachi',
  }));
  brothers = [
    await addBrother(owner, 'Ayesha Khan'),
    await addBrother(owner, 'Hamza Ali'),
    await addBrother(owner, 'Bilal Khan'),
  ];
  const firstAdmin = await call(owner, 'post', '/api/team/accounts', { name: 'Hamza Admin', email: 'hamza@example.com', password, role: 'admin' });
  assert.equal(firstAdmin.status, 201, firstAdmin.text);
  const secondAdmin = await call(owner, 'post', '/api/team/accounts', { name: 'Bilal Admin', email: 'bilal@example.com', password, role: 'admin' });
  assert.equal(secondAdmin.status, 201, secondAdmin.text);
  adminOne = actor(await call(null, 'post', '/api/auth/login', { email: 'hamza@example.com', password }));
  adminTwo = actor(await call(null, 'post', '/api/auth/login', { email: 'bilal@example.com', password }));
  const cashierAccount = await call(owner, 'post', '/api/team/accounts', { name: 'Usman Cashier', email: 'cashier@example.com', password, role: 'cashier' });
  assert.equal(cashierAccount.status, 201, cashierAccount.text);
  cashier = actor(await call(null, 'post', '/api/auth/login', { email: 'cashier@example.com', password }));
}, { timeout: 180000 });
beforeEach(async () => {
  await models.RateBucket.deleteMany({});
  await models.Entry.deleteMany({});
  await models.AuditEvent.deleteMany({});
  await models.ActivityLog.deleteMany({});
  await models.WorkspaceSetting.deleteMany({});
});
after(async () => {
  await mongoose.disconnect();
  if (mongo) await mongo.stop();
});

test('first registration creates the only Super Admin and public registration closes', async () => {
  assert.equal(owner.user.role, 'super_admin');
  const blocked = await call(null, 'post', '/api/auth/register', { name: 'Another person', email: 'another@example.com', password });
  assert.equal(blocked.status, 403);
  assert.equal(blocked.body.error.code, 'REGISTRATION_CLOSED');
  assert.equal((await call(null, 'get', '/api/auth/setup-status')).body.registrationOpen, false);
});

test('brothers are stored separately from login accounts and are reusable in dropdown data', async () => {
  const memberResponse = await call(adminOne, 'get', '/api/team/members');
  assert.equal(memberResponse.status, 200);
  assert.deepEqual(memberResponse.body.members.map((member) => member.name).sort(), ['Ayesha Khan', 'Bilal Khan', 'Hamza Ali']);
  assert.equal(memberResponse.body.members.some((member) => member.email || member.role), false);
  const brother = await models.Brother.findById(brothers[1].id).lean();
  assert.equal(brother.name, 'Hamza Ali');
  assert.equal(brother.workspaceId, 'family');
  const accounts = await call(owner, 'get', '/api/team/accounts');
  assert.equal(accounts.body.accounts.filter((account) => account.role === 'admin').length, 2);
  assert.equal(accounts.body.accounts.filter((account) => account.role === 'super_admin').length, 1);
});

test('all admins can see shared entries and overview totals can be filtered by brother', async () => {
  const ownerEntry = await create(owner, input({ amount: '100.25', title: 'Owner cash in', memberId: brothers[0].id }));
  const adminEntry = await create(adminOne, input({ type: 'out', amount: '20', title: 'Brother expense', memberId: brothers[1].id }));
  assert.equal(ownerEntry.status, 201, ownerEntry.text);
  assert.equal(adminEntry.status, 201, adminEntry.text);
  const list = await call(adminTwo, 'get', '/api/entries');
  assert.equal(list.status, 200);
  assert.equal(list.body.items.length, 2);
  assert.deepEqual(new Set(list.body.items.map((entry) => entry.memberName)), new Set(['Ayesha Khan', 'Hamza Ali']));
  const dashboard = await call(adminTwo, 'get', '/api/dashboard');
  assert.equal(dashboard.body.period.inMinor, 10025);
  assert.equal(dashboard.body.period.outMinor, 2000);
  assert.equal(dashboard.body.balanceMinor, 8025);
  assert.equal(dashboard.body.members.length, 3);
  const filtered = await call(adminTwo, 'get', `/api/dashboard?memberId=${brothers[1].id}`);
  assert.equal(filtered.body.period.inMinor, 0);
  assert.equal(filtered.body.period.outMinor, 2000);
  const memberEntries = await call(adminTwo, 'get', `/api/entries?memberId=${brothers[1].id}`);
  assert.equal(memberEntries.body.items.length, 1);
  assert.equal(memberEntries.body.items[0].memberName, 'Hamza Ali');
});

test('only Super Admin can create login accounts, while Admin can add brothers', async () => {
  const denied = await call(adminOne, 'post', '/api/team/accounts', { name: 'Not allowed', email: 'not-allowed@example.com', password, role: 'admin' });
  assert.equal(denied.status, 403);
  const added = await call(adminOne, 'post', '/api/team/members', { name: 'New Brother' });
  assert.equal(added.status, 201, added.text);
  const stored = await models.Brother.findById(added.body.member.id).lean();
  assert.equal(stored.name, 'New Brother');
  assert.equal((await call(adminTwo, 'get', '/api/team/members')).body.members.some((member) => member.name === 'New Brother'), true);
});

test('admins can review, edit and delete entries created by other users', async () => {
  const created = await create(owner, input({ memberId: brothers[0].id }));
  const entry = created.body.entry;
  const edit = await call(adminOne, 'patch', `/api/entries/${entry.id}`, {
    ...input({ amount: '150', title: 'Reviewed by Admin', memberId: brothers[1].id }), version: 1,
  });
  assert.equal(edit.status, 200, edit.text);
  assert.equal(edit.body.entry.amountMinor, 15000);
  assert.equal(edit.body.entry.memberName, 'Hamza Ali');
  const remove = await call(adminTwo, 'delete', `/api/entries/${entry.id}`);
  assert.equal(remove.status, 200);
  assert.equal((await call(owner, 'get', '/api/entries')).body.items.length, 0);
  const trash = await call(owner, 'get', '/api/trash');
  assert.equal(trash.status, 200);
  assert.equal(trash.body.items.length, 1);
  assert.equal(trash.body.items[0].status, 'trashed');
  const restored = await call(owner, 'patch', `/api/trash/${entry.id}/restore`);
  assert.equal(restored.status, 200, restored.text);
  assert.equal(restored.body.restored, true);
  assert.equal((await call(owner, 'get', '/api/entries')).body.items.length, 1);
});

test('entry creation uses server date and requires a saved brother', async () => {
  const response = await create(owner, input({ memberId: brothers[0].id }));
  assert.equal(response.status, 201, response.text);
  assert.equal(response.body.entry.title, 'Customer payment');
  assert.equal(response.body.entry.occurredOn, new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Karachi', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date()));
  const missingBrother = await create(owner, input({ memberId: undefined }));
  assert.equal(missingBrother.status, 400);
  assert.equal(missingBrother.body.error.code, 'BROTHER_REQUIRED');
  const invalid = await call(owner, 'post', '/api/entries', { ...input(), note: 'This field is no longer accepted' }, { 'Idempotency-Key': randomUUID() });
  assert.equal(invalid.status, 400);
});

test('Admins can record backdated entries while Cashiers cannot choose a date', async () => {
  const past = '2026-12-01';
  const backdated = await create(adminOne, input({ title: 'Missed previous entry', occurredOn: past }));
  assert.equal(backdated.status, 201, backdated.text);
  assert.equal(backdated.body.entry.occurredOn, past);

  const cashierDate = await create(cashier, input({ title: 'Cashier date attempt', occurredOn: past }));
  assert.equal(cashierDate.status, 403);
  assert.equal(cashierDate.body.error.code, 'DATE_ENTRY_FORBIDDEN');

  const futureDate = await create(owner, input({ title: 'Future entry attempt', occurredOn: '9999-01-01' }));
  assert.equal(futureDate.status, 400);
  assert.equal(futureDate.body.error.code, 'FUTURE_ENTRY_DATE');
});

test('entry list supports oldest-first and newest-first ordering', async () => {
  const first = await create(owner, input({ title: 'First created' }));
  const second = await create(adminOne, input({ title: 'Second created' }));
  const oldestFirst = await call(owner, 'get', '/api/entries?sort=asc');
  assert.equal(oldestFirst.status, 200, oldestFirst.text);
  assert.equal(oldestFirst.body.items[0].id, first.body.entry.id);
  assert.equal(oldestFirst.body.items.at(-1).id, second.body.entry.id);

  const newestFirst = await call(owner, 'get', '/api/entries?sort=desc');
  assert.equal(newestFirst.status, 200, newestFirst.text);
  assert.equal(newestFirst.body.items[0].id, second.body.entry.id);
  assert.equal(newestFirst.body.items.at(-1).id, first.body.entry.id);
});

test('shop expenses can be filtered independently', async () => {
  await create(owner, input({ type: 'out', amount: '80', title: 'Shop stock', category: 'Shop expenses', memberId: brothers[0].id }));
  await create(owner, input({ type: 'out', amount: '20', title: 'Fuel', category: 'Transport', memberId: brothers[0].id }));
  const response = await call(adminOne, 'get', '/api/entries?category=Shop%20expenses');
  assert.equal(response.status, 200);
  assert.equal(response.body.items.length, 1);
  assert.equal(response.body.items[0].category, 'Shop expenses');
});

test('edits and deletes are recorded in shared Activity Logs', async () => {
  const created = await create(owner, input());
  const entry = created.body.entry;
  const updated = await call(owner, 'patch', `/api/entries/${entry.id}`, {
    ...input({ amount: '125.50', title: 'Updated payment' }), version: 1,
  });
  assert.equal(updated.status, 200, updated.text);
  assert.equal(updated.body.entry.amountMinor, 12550);
  const deleted = await call(owner, 'delete', `/api/entries/${entry.id}`);
  assert.equal(deleted.status, 200, deleted.text);
  assert.equal(deleted.body.trashed, true);
  assert.equal((await call(adminOne, 'get', '/api/entries')).body.items.length, 0);
  assert.equal((await call(adminOne, 'get', '/api/trash')).body.items.length, 1);
  const logs = await call(adminTwo, 'get', '/api/team/activity');
  assert.deepEqual(logs.body.items.map((item) => item.action), ['entry_trashed', 'entry_updated', 'entry_created']);
  assert.equal(logs.body.items[0].actorName, 'Ayesha Khan');
  assert.equal(logs.body.items[0].details.title, 'Updated payment');
});

test('Super Admin can delete an entry recorded by another Admin', async () => {
  const created = await create(adminOne, input({ title: 'Brother entry', memberId: brothers[1].id }));
  const deleted = await call(owner, 'delete', `/api/entries/${created.body.entry.id}`);
  assert.equal(deleted.status, 200);
  const logs = await call(owner, 'get', '/api/team/activity');
  assert.equal(logs.body.items[0].action, 'entry_trashed');
  assert.equal(logs.body.items[0].actorName, 'Ayesha Khan');
  assert.equal(logs.body.items[0].targetUserName, 'Hamza Ali');
});

test('Trash supports restore and permanent deletion, and cashiers cannot access it', async () => {
  const created = await create(owner, input({ title: 'Recoverable payment' }));
  const entryId = created.body.entry.id;
  const moved = await call(owner, 'delete', `/api/entries/${entryId}`);
  assert.equal(moved.status, 200);
  assert.equal(moved.body.trashed, true);

  const denied = await call(cashier, 'get', '/api/trash');
  assert.equal(denied.status, 403);

  const trash = await call(adminOne, 'get', '/api/trash');
  assert.equal(trash.status, 200);
  assert.equal(trash.body.items[0].title, 'Recoverable payment');

  const restored = await call(adminOne, 'patch', `/api/trash/${entryId}/restore`);
  assert.equal(restored.status, 200, restored.text);
  assert.equal(restored.body.restored, true);
  assert.equal((await call(owner, 'get', '/api/trash')).body.items.length, 0);
  assert.equal((await call(owner, 'get', '/api/entries')).body.items.length, 1);

  await call(owner, 'delete', `/api/entries/${entryId}`);
  const permanentlyDeleted = await call(adminTwo, 'delete', `/api/trash/${entryId}`);
  assert.equal(permanentlyDeleted.status, 200, permanentlyDeleted.text);
  assert.equal(permanentlyDeleted.body.permanentlyDeleted, true);
  assert.equal((await call(owner, 'get', '/api/trash')).body.items.length, 0);
  assert.equal(await models.Entry.findById(entryId), null);

  const logs = await call(owner, 'get', '/api/team/activity');
  assert.equal(logs.body.items.some((item) => item.action === 'entry_restored'), true);
  assert.equal(logs.body.items.some((item) => item.action === 'entry_permanently_deleted'), true);
});

test('new admin account creation is logged and existing unassigned legacy accounts can be linked', async () => {
  const legacy = await models.User.create({
    name: 'Legacy Admin', email: 'legacy@example.com',
    passwordHash: 'scrypt$32768$8$3$00000000000000000000000000000000$0000',
    currency: 'PKR', timezone: 'Asia/Karachi', authVersion: 0,
  });
  const linked = await call(owner, 'post', '/api/team/accounts', { name: 'Legacy Admin', email: 'legacy@example.com', role: 'admin' });
  assert.equal(linked.status, 201, linked.text);
  assert.equal(linked.body.account.linkedExistingAccount, true);
  const updated = await models.User.findById(legacy._id).lean();
  assert.equal(updated.workspaceId, 'family');
  assert.equal(updated.role, 'admin');
  const logs = await call(owner, 'get', '/api/team/activity');
  assert.equal(logs.body.items[0].action, 'admin_linked');
});

test('CSRF and invalid sessions remain enforced', async () => {
  const noCsrf = await request(app).post('/api/entries').set('Origin', process.env.APP_ORIGIN).set('Cookie', owner.cookie).set('Idempotency-Key', randomUUID()).send(input());
  assert.equal(noCsrf.status, 403);
  const login = actor(await call(null, 'post', '/api/auth/login', { email: 'owner@example.com', password }));
  const { sha256 } = await import('../src/utils/crypto.js');
  await models.Session.updateOne({ tokenHash: sha256(login.cookie.split('=')[1]) }, { $set: { expiresAt: new Date(0) } });
  assert.equal((await call(login, 'get', '/api/auth/me')).status, 401);
});

test('Cashier can record against a saved brother but can only see own logs', async () => {
  const response = await create(cashier, input({ type: 'out', amount: '55.50', title: 'Brother expense', category: 'Expenses', memberId: brothers[1].id }));
  assert.equal(response.status, 201, response.text);
  assert.equal(response.body.entry.memberId, brothers[1].id);
  assert.equal(response.body.entry.memberName, 'Hamza Ali');
  assert.equal((await call(cashier, 'get', '/api/entries')).status, 403);
  assert.equal((await call(cashier, 'get', '/api/dashboard')).status, 403);
  assert.equal((await call(cashier, 'get', '/api/export')).status, 403);
  const logs = await call(cashier, 'get', '/api/team/activity');
  assert.equal(logs.status, 200);
  assert.equal(logs.body.items.length, 1);
  assert.equal(logs.body.items[0].actorId, cashier.user.id);
  const members = await call(cashier, 'get', '/api/team/members');
  assert.equal(members.status, 200);
  assert.equal(members.body.members.some((member) => member.email || member.role), false);
  const passwordChange = await call(cashier, 'post', '/api/auth/password', { currentPassword: password, newPassword: 'Another safe passphrase 2026' });
  assert.equal(passwordChange.status, 403);
  assert.equal((await call(cashier, 'get', '/api/team/settings')).status, 403);
});

test('Cashier must select a brother before recording an entry', async () => {
  const response = await create(cashier, input({ memberId: undefined }));
  assert.equal(response.status, 400);
  assert.equal(response.body.error.code, 'BROTHER_REQUIRED');
});

test('entry images are stored separately from transaction lists and can be viewed securely', async () => {
  const response = await create(owner, input({ images: [{ name: 'receipt.jpg', contentType: 'image/jpeg', data: 'data:image/jpeg;base64,/9j/2Q==' }] }));
  assert.equal(response.status, 201, response.text);
  assert.equal(response.body.entry.imageCount, 1);
  const list = await call(owner, 'get', '/api/entries');
  assert.equal(list.body.items[0].imageCount, 1);
  assert.equal(list.body.items[0].images, undefined);
  const images = await call(owner, 'get', `/api/entries/${response.body.entry.id}/images`);
  assert.equal(images.status, 200);
  assert.equal(images.body.images[0].name, 'receipt.jpg');
  assert.equal(images.body.images[0].data, 'data:image/jpeg;base64,/9j/2Q==');
});

test('transaction export numbers every row from one and omits the table date column', async () => {
  await create(owner, input({ title: 'First PDF entry' }));
  await create(adminOne, input({ title: 'Second PDF entry' }));
  const response = await call(owner, 'get', '/api/export');
  assert.equal(response.status, 200);
  assert.match(response.headers['content-type'], /application\/pdf/);
  const pdf = response.body.toString('latin1');
  assert.ok(pdf.startsWith('%PDF-1.4'));
  assert.ok(pdf.includes('(S.NO.) Tj'));
  assert.ok(pdf.includes('(1) Tj'));
  assert.ok(pdf.includes('(2) Tj'));
  assert.equal(pdf.includes('(DATE) Tj'), false);
});

test('workspace entry hours block new entries server-side', async () => {
  const settings = await call(adminOne, 'patch', '/api/team/settings', { entryLockEnabled: true, entryLockStart: '00:00', entryLockEnd: '23:59' });
  assert.equal(settings.status, 200, settings.text);
  const blocked = await create(owner, input({ title: 'Should be blocked' }));
  assert.equal(blocked.status, 403);
  assert.equal(blocked.body.error.code, 'ENTRY_WINDOW_CLOSED');
});

test('password change revokes previous sessions and rotates the session', async () => {
  const secondSession = actor(await call(null, 'post', '/api/auth/login', { email: 'owner@example.com', password }));
  const updated = await call(owner, 'post', '/api/auth/password', { currentPassword: password, newPassword: 'A different private passphrase 2026' });
  assert.equal(updated.status, 200, updated.text);
  const newOwner = actor(updated);
  assert.notEqual(newOwner.csrf, owner.csrf);
  assert.equal((await call(owner, 'get', '/api/auth/me')).status, 401);
  assert.equal((await call(secondSession, 'get', '/api/auth/me')).status, 401);
  assert.equal((await call(newOwner, 'get', '/api/auth/me')).status, 200);
  owner = newOwner;
});


test('overview balance follows the selected date range and All Time includes lifetime totals', async () => {
  const currentDay = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Karachi', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
  const yesterday = new Date(`${currentDay}T00:00:00.000Z`);
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  const yesterdayKey = yesterday.toISOString().slice(0, 10);

  const todayEntry = await create(owner, input({ amount: '100', title: 'Today income' }));
  const yesterdayEntry = await create(adminOne, input({ type: 'out', amount: '20', title: 'Yesterday expense' }));
  await models.Entry.updateOne({ _id: todayEntry.body.entry.id }, { $set: { occurredOn: currentDay } });
  await models.Entry.updateOne({ _id: yesterdayEntry.body.entry.id }, { $set: { occurredOn: yesterdayKey } });

  const todayOverview = await call(owner, 'get', `/api/dashboard?from=${currentDay}&to=${currentDay}`);
  assert.equal(todayOverview.status, 200, todayOverview.text);
  assert.equal(todayOverview.body.balanceMinor, 10000);
  assert.equal(todayOverview.body.period.inMinor, 10000);
  assert.equal(todayOverview.body.period.outMinor, 0);

  const yesterdayOverview = await call(owner, 'get', `/api/dashboard?from=${yesterdayKey}&to=${yesterdayKey}`);
  assert.equal(yesterdayOverview.status, 200, yesterdayOverview.text);
  assert.equal(yesterdayOverview.body.balanceMinor, -2000);
  assert.equal(yesterdayOverview.body.period.outMinor, 2000);

  const allTimeOverview = await call(owner, 'get', '/api/dashboard?allTime=true');
  assert.equal(allTimeOverview.status, 200, allTimeOverview.text);
  assert.equal(allTimeOverview.body.balanceMinor, 8000);
  assert.equal(allTimeOverview.body.seriesGranularity, 'month');
});

test('deleting a ledger account hides only the account and preserves its historic entries', async () => {
  const member = await addBrother(owner, 'Temporary Ledger');
  const created = await create(adminOne, input({ memberId: member.id, title: 'Linked ledger entry' }));
  assert.equal(created.status, 201, created.text);

  const renamed = await call(owner, 'patch', `/api/team/members/${member.id}`, { name: 'Renamed Ledger' });
  assert.equal(renamed.status, 200, renamed.text);
  assert.equal(renamed.body.member.name, 'Renamed Ledger');

  const deleted = await call(owner, 'delete', `/api/team/members/${member.id}`);
  assert.equal(deleted.status, 200, deleted.text);
  assert.equal(deleted.body.deleted, true);
  assert.equal(deleted.body.preservedEntries, 1);

  const retainedAccount = await models.Brother.findById(member.id).lean();
  assert.equal(retainedAccount.deleted, true);
  assert.equal(retainedAccount.active, false);
  assert.ok(await models.Entry.findById(created.body.entry.id));

  const activeMembers = await call(owner, 'get', '/api/team/members');
  assert.equal(activeMembers.body.members.some((item) => item.id === member.id), false);
  const editMembers = await call(owner, 'get', '/api/team/members?includeDeleted=true');
  assert.equal(editMembers.body.members.some((item) => item.id === member.id && item.deleted), true);

  const entries = await call(owner, 'get', '/api/entries');
  assert.equal(entries.body.items.some((item) => item.id === created.body.entry.id), true);
  assert.equal(entries.body.items.find((item) => item.id === created.body.entry.id).memberName, 'Renamed Ledger');

  const logs = await call(owner, 'get', '/api/team/activity');
  assert.equal(logs.body.items.some((item) => item.action === 'account_permanently_deleted'), true);
});

test('Admins can disable Cashier accounts; disabled users cannot sign in or use active sessions', async () => {
  const disabled = await call(adminOne, 'patch', `/api/team/accounts/${cashier.user.id}/status`, { isActive: false });
  assert.equal(disabled.status, 200, disabled.text);
  assert.equal(disabled.body.account.isActive, false);
  assert.equal((await call(cashier, 'get', '/api/auth/me')).status, 401);

  const disabledLogin = await call(null, 'post', '/api/auth/login', { email: 'cashier@example.com', password });
  assert.equal(disabledLogin.status, 403);
  assert.equal(disabledLogin.body.error.code, 'ACCOUNT_DISABLED');

  const forbidden = await call(adminOne, 'patch', `/api/team/accounts/${adminTwo.user.id}/status`, { isActive: false });
  assert.equal(forbidden.status, 403);

  const enabled = await call(adminOne, 'patch', `/api/team/accounts/${cashier.user.id}/status`, { isActive: true });
  assert.equal(enabled.status, 200, enabled.text);
  assert.equal(enabled.body.account.isActive, true);
  cashier = actor(await call(null, 'post', '/api/auth/login', { email: 'cashier@example.com', password }));
});

test('Super Admin can permanently delete a login while preserving its ledger entries and receipts', async () => {
  const created = await call(owner, 'post', '/api/team/accounts', {
    name: 'Delete Me', email: 'delete-me@example.com', password, role: 'admin',
  });
  assert.equal(created.status, 201, created.text);
  const login = actor(await call(null, 'post', '/api/auth/login', { email: 'delete-me@example.com', password }));
  const entry = await create(login, input({ title: 'Preserved entry', images: [{ name: 'receipt.jpg', contentType: 'image/jpeg', data: 'data:image/jpeg;base64,/9j/2Q==' }] }));
  assert.equal(entry.status, 201, entry.text);

  const deleted = await call(owner, 'delete', `/api/team/accounts/${created.body.account.id}`);
  assert.equal(deleted.status, 200, deleted.text);
  assert.equal(deleted.body.deleted, true);
  assert.equal(await models.User.findById(created.body.account.id), null);
  assert.equal((await call(login, 'get', '/api/auth/me')).status, 401);

  const list = await call(adminOne, 'get', '/api/entries');
  assert.equal(list.body.items.some((item) => item.id === entry.body.entry.id), true);
  const images = await call(owner, 'get', `/api/entries/${entry.body.entry.id}/images`);
  assert.equal(images.status, 200, images.text);
  assert.equal(images.body.images[0].name, 'receipt.jpg');
});

test('Super Admin can edit Admin and Cashier logins and reset their password', async () => {
  const created = await call(owner, 'post', '/api/team/accounts', {
    name: 'Editable Login', email: 'editable@example.com', password, role: 'admin',
  });
  assert.equal(created.status, 201, created.text);
  const login = actor(await call(null, 'post', '/api/auth/login', { email: 'editable@example.com', password }));

  const updated = await call(owner, 'patch', `/api/team/accounts/${created.body.account.id}`, {
    name: 'Updated Login', email: 'updated-login@example.com', role: 'cashier', password: 'A newly reset password 2026',
  });
  assert.equal(updated.status, 200, updated.text);
  assert.equal(updated.body.account.name, 'Updated Login');
  assert.equal(updated.body.account.role, 'cashier');
  assert.equal((await call(login, 'get', '/api/auth/me')).status, 401);

  const newLogin = await call(null, 'post', '/api/auth/login', {
    email: 'updated-login@example.com', password: 'A newly reset password 2026',
  });
  assert.equal(newLogin.status, 200, newLogin.text);
  assert.equal(newLogin.body.user.role, 'cashier');
  const forbidden = await call(adminOne, 'patch', `/api/team/accounts/${created.body.account.id}`, {
    name: 'No permission', email: 'updated-login@example.com', role: 'cashier',
  });
  assert.equal(forbidden.status, 403);
});
