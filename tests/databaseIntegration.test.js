const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

test('database-backed accounts, submissions, and authorization', { skip: process.env.RUN_DB_TESTS !== '1' }, async () => {
  assert.equal(process.env.PGDATABASE || 'srca_test', 'srca_test', 'Write tests require srca_test');
  assert.ok(['localhost', '127.0.0.1', '::1'].includes(process.env.PGHOST || 'localhost'), 'Write tests require the local database');
  assert.equal(process.env.PGPORT || '5432', '5432', 'Write tests require port 5432');
  const db = require('../services/database');
  const { createApp } = require('../index');
  const server = createApp({ sessionSecret: crypto.randomBytes(32).toString('hex') }).listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const suffix = crypto.randomBytes(12).toString('hex');
  const emails = [`test-${suffix}-a@example.invalid`, `test-${suffix}-b@example.invalid`];
  const projectIds = [];
  const accountIds = [];

  function client() {
    let cookie = '';
    let csrf = '';
    return {
      async get(path) {
        const response = await fetch(base + path, { headers: cookie ? { cookie } : {}, redirect: 'manual' });
        const setCookie = response.headers.get('set-cookie');
        if (setCookie) cookie = setCookie.split(';')[0];
        const body = await response.text();
        const token = body.match(/<meta name="csrf-token" content="([^"]+)">/);
        if (token) csrf = token[1];
        return { response, body };
      },
      async post(path, data, json = false, token = csrf) {
        const headers = { cookie, 'content-type': json ? 'application/json' : 'application/x-www-form-urlencoded' };
        if (json) headers['x-csrf-token'] = token;
        const body = json ? JSON.stringify(data) : new URLSearchParams({ ...data, _csrf: token }).toString();
        const response = await fetch(base + path, { method: 'POST', headers, body, redirect: 'manual' });
        const setCookie = response.headers.get('set-cookie');
        if (setCookie) cookie = setCookie.split(';')[0];
        return { response, body: await response.text() };
      },
      async patch(path, data, token = csrf) {
        const response = await fetch(base + path, {
          method: 'PATCH',
          headers: { cookie, 'content-type': 'application/json', 'x-csrf-token': token },
          body: JSON.stringify(data), redirect: 'manual'
        });
        return { response, body: await response.text() };
      },
      get cookie() { return cookie; }
    };
  }

  try {
    const pillar = await db('pillar').where('pillarname', 'Education').first();
    assert.ok(pillar, 'Education pillar must exist in the development database');
    const rows = await db('project_business').insert([
      { entitytype: 'project', entityname: `Test published ${suffix}`, entitydescription: 'Temporary test project', pillarid: pillar.pillarid, publication_status: 'published' },
      { entitytype: 'project', entityname: `Test draft ${suffix}`, entitydescription: 'Temporary test project', pillarid: pillar.pillarid, publication_status: 'draft' }
    ]).returning('projectbusinessid');
    projectIds.push(...rows.map(row => row.projectbusinessid));
    const a = client(), b = client(), anonymous = client();
    const publicPage = await anonymous.get('/projects');
    assert.equal(publicPage.response.status, 200);
    assert.match(publicPage.body, new RegExp(`Test published ${suffix}`));
    assert.doesNotMatch(publicPage.body, new RegExp(`Test draft ${suffix}`));
    assert.equal((await anonymous.get('/admin/records')).response.status, 302);
    assert.equal((await anonymous.get('/api/admin/inquiries')).response.status, 401);
    assert.equal((await anonymous.get('/api/admin/applications')).response.status, 401);
    assert.equal((await anonymous.get('/service')).response.status, 302);
    assert.equal((await anonymous.post('/api/submissions', {}, true)).response.status, 401);

    await a.get('/login');
    const anonymousCookie = a.cookie;
    const register = { firstName: 'Test', lastName: 'Person', country: 'Canada', password: 'testing-password-123', next: '/service' };
    assert.equal((await a.post('/register', { ...register, email: emails[0] })).response.status, 302);
    assert.notEqual(a.cookie, anonymousCookie, 'Registration rotates the session');
    accountIds.push((await db('user_account').where('useremail', emails[0]).first('accountid')).accountid);
    assert.equal((await a.get('/admin/records')).response.status, 403);
    await b.get('/login');
    assert.equal((await b.post('/register', { ...register, email: emails[0].toUpperCase() })).response.status, 409);
    assert.equal((await b.post('/register', { ...register, email: emails[1] })).response.status, 302);
    accountIds.push((await db('user_account').where('useremail', emails[1]).first('accountid')).accountid);
    const { provisionAdmin } = require('../services/adminProvisioning');
    const provisionedEmail = `test-${suffix}-admin@example.invalid`;
    accountIds.push(await provisionAdmin(db, { ...register, email: provisionedEmail }));
    const provisionedAdmin = client();
    await provisionedAdmin.get('/login');
    assert.equal((await provisionedAdmin.post('/login', { email: provisionedEmail, password: register.password })).response.status, 302);
    assert.equal((await provisionedAdmin.get('/admin/records')).response.status, 200);

    await a.get('/inquiry');
    const inquiry = { type: 'Other', country: 'Canada', representingOrganization: 'No', message: `Private inquiry ${suffix}`,
      pillars: [String(pillar.pillarid)], support: ['Funding'], contactConsent: 'on', sourcePage: '/inquiry',
      accountId: accountIds[1], email: emails[1], name: 'Imposter' };
    assert.equal((await a.post('/api/submissions', inquiry, true, 'bad-token')).response.status, 403);
    assert.equal((await a.post('/api/submissions', inquiry, true)).response.status, 201);
    assert.equal((await a.post('/api/submissions', { ...inquiry, project: String(projectIds[1]) }, true)).response.status, 400);
    assert.equal((await a.post('/api/submissions', { ...inquiry, type: 'Donor', givingRange: '10,000+', project: String(projectIds[0]), pillars: [], projectPlan: `Private plan ${suffix}` }, true)).response.status, 201);
    assert.equal((await a.post('/api/submissions', { ...inquiry, pillars: ['2147483648'] }, true)).response.status, 400);
    const profiles = await db('contact_profile').whereIn('account_id', accountIds);
    assert.equal(profiles.length, 1, 'Submissions reuse the signed-in account profile');
    assert.equal(profiles[0].account_id, accountIds[0]);
    assert.equal(profiles[0].email, emails[0]);
    const own = await a.get('/service');
    assert.match(own.body, new RegExp(`Private inquiry ${suffix}`));
    assert.match(own.body, new RegExp(`Private plan ${suffix}`));
    assert.match(own.body, /10,000\+/);
    const other = await b.get('/service');
    assert.doesNotMatch(other.body, new RegExp(`Private inquiry ${suffix}`));
    assert.doesNotMatch(other.body, new RegExp(`Private plan ${suffix}`));

    for (const path of ['/admin', '/admin/tasks', '/admin/board', '/admin/review', '/admin/records', '/admin/inquiries', '/admin/businesses',
      '/api/admin/inquiries', '/api/admin/applications']) {
      assert.equal((await a.get(path)).response.status, 403, `Regular user must be denied ${path}`);
    }
    await db('staff_user').insert({ userid: accountIds[1], staffrole: 'admin' });
    assert.equal((await b.get('/admin/records')).response.status, 200);
    assert.equal((await b.get('/admin/board')).response.status, 200);
    assert.equal((await b.get('/admin/inquiries')).response.status, 200);
    assert.equal((await b.get('/admin/businesses')).response.status, 200);
    const inquiryResult = await b.get('/api/admin/inquiries');
    const applicationResult = await b.get('/api/admin/applications');
    assert.equal(inquiryResult.response.status, 200);
    assert.equal(applicationResult.response.status, 200);
    const adminInquiry = JSON.parse(inquiryResult.body).inquiries.find(item => item.message === `Private inquiry ${suffix}`);
    const adminApplication = JSON.parse(applicationResult.body).applications.find(item => item.projectPlan === `Private plan ${suffix}`);
    assert.ok(adminInquiry, 'Admin can see another account’s inquiry');
    assert.ok(adminApplication, 'Admin can see another account’s application');
    assert.equal(adminInquiry.email, emails[0]);
    assert.deepEqual(adminInquiry.pillars, ['Education']);
    assert.deepEqual(adminInquiry.support, ['funding']);
    assert.equal(adminApplication.email, emails[0]);
    assert.equal(adminApplication.givingRange, '10,000+');
    assert.deepEqual(adminApplication.support, ['funding']);
    assert.equal(adminApplication.project, `Test published ${suffix}`);
    assert.equal(Object.hasOwn(adminInquiry, 'passwordhash'), false);

    const statusPath = `/api/admin/inquiries/${adminInquiry.id}/status`;
    assert.equal((await a.patch(statusPath, { status: 'Closed' })).response.status, 403);
    assert.equal((await b.patch(statusPath, { status: 'Closed' }, 'bad-token')).response.status, 403);
    assert.equal((await b.patch(statusPath, { status: 'Not a status' })).response.status, 400);
    assert.equal((await b.patch(statusPath, {})).response.status, 400);
    assert.equal((await b.patch('/api/admin/inquiries/2147483648/status', { status: 'Closed' })).response.status, 400);
    let missingId = 2147483647;
    while (await db('inquiry').where('inquiryid', missingId).first()) missingId--;
    assert.equal((await b.patch(`/api/admin/inquiries/${missingId}/status`, { status: 'Closed' })).response.status, 404);
    assert.equal((await db('inquiry').where('inquiryid', adminInquiry.id).first()).inquirystatus, 'New');
    assert.equal((await db('inquiry_status_history').where('inquiry_id', adminInquiry.id)).length, 0);

    const { changeInquiryStatus } = require('../services/inquiryStatusService');
    let missingStaffId = -2147483648;
    while (await db('staff_user').where('userid', missingStaffId).first()) missingStaffId++;
    await assert.rejects(changeInquiryStatus(db, adminInquiry.id, 'Closed', missingStaffId), { code: '23503' });
    assert.equal((await db('inquiry').where('inquiryid', adminInquiry.id).first()).inquirystatus, 'New',
      'A failed history insert rolls back the status change');
    assert.equal((await db('inquiry_status_history').where('inquiry_id', adminInquiry.id)).length, 0);

    const changed = await b.patch(statusPath, { status: 'In conversation' });
    assert.equal(changed.response.status, 200);
    assert.deepEqual(JSON.parse(changed.body), { status: 'In conversation', changed: true });
    const history = await db('inquiry_status_history').where('inquiry_id', adminInquiry.id);
    assert.equal(history.length, 1);
    assert.equal(history[0].old_status, 'New');
    assert.equal(history[0].new_status, 'In conversation');
    assert.equal(history[0].changed_by_user_id, accountIds[1]);
    const reloaded = JSON.parse((await b.get('/api/admin/inquiries')).body).inquiries.find(item => item.id === adminInquiry.id);
    assert.equal(reloaded.status, 'In conversation');
    assert.match((await a.get('/service')).body, /Inquiry: other<\/strong> · In conversation/);
    const unchanged = await b.patch(statusPath, { status: 'In conversation' });
    assert.deepEqual(JSON.parse(unchanged.body), { status: 'In conversation', changed: false });
    assert.equal((await db('inquiry_status_history').where('inquiry_id', adminInquiry.id)).length, 1);

    await db('staff_user').where('userid', accountIds[1]).update({ staffrole: 'staff' });
    assert.equal((await b.get('/api/admin/inquiries')).response.status, 403);
    assert.equal((await b.get('/api/admin/applications')).response.status, 403);

    await db('staff_user').insert({ userid: accountIds[0], staffrole: 'admin' });
    assert.equal((await a.get('/admin/records')).response.status, 200);
    await db('staff_user').where('userid', accountIds[0]).update({ staffrole: 'staff' });
    assert.equal((await a.get('/admin/records')).response.status, 403);
    await db('staff_user').where('userid', accountIds[0]).update({ mfa_enabled: true });
    assert.equal((await a.get('/service')).response.status, 302);
    await a.get('/login');
    assert.equal((await a.post('/login', { email: emails[0], password: register.password, next: '/service' })).response.status, 401);
    await db('staff_user').where('userid', accountIds[0]).update({ mfa_enabled: false });
    await a.get('/login');
    assert.equal((await a.post('/login', { email: emails[0], password: 'wrong-password', next: '/service' })).response.status, 401);
    const beforeLogin = a.cookie;
    assert.equal((await a.post('/login', { email: emails[0], password: register.password, next: '/service' })).response.status, 302);
    assert.notEqual(a.cookie, beforeLogin, 'Login rotates the session');
    assert.equal((await fetch(base + '/service', { headers: { cookie: beforeLogin }, redirect: 'manual' })).status, 302);
    await a.get('/service');
    assert.equal((await a.post('/logout', {})).response.status, 302);
    assert.equal((await a.get('/service')).response.status, 302);
    await db('user_account').where('accountid', accountIds[1]).update({ accountisactive: false });
    assert.equal((await b.get('/service')).response.status, 302);
  } finally {
    if (accountIds.length) {
      const contacts = await db('contact_profile').whereIn('account_id', accountIds).select('contact_id');
      const contactIds = contacts.map(row => row.contact_id);
      if (contactIds.length) {
        await db('inquiry').whereIn('contact_id', contactIds).del();
        await db('project_application').whereIn('contact_id', contactIds).del();
        await db('contact_profile').whereIn('contact_id', contactIds).del();
      }
      await db('user_account').whereIn('accountid', accountIds).del();
    }
    if (projectIds.length) await db('project_business').whereIn('projectbusinessid', projectIds).del();
    await new Promise(resolve => server.close(resolve));
    await db.destroy();
  }
});
