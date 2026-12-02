const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

test('database-backed accounts, submissions, and authorization', { skip: process.env.RUN_DB_TESTS !== '1' }, async () => {
  assert.equal(process.env.PGDATABASE || 'srca_test', 'srca_test', 'Write tests require srca_test');
  assert.ok(['localhost', '127.0.0.1', '::1'].includes(process.env.PGHOST || 'localhost'), 'Write tests require the local database');
  assert.equal(process.env.PGPORT || '5432', '5432', 'Write tests require port 5432');
  const db = require('../services/database');
  const { createApp } = require('../index');
  const mfaKey = crypto.randomBytes(32).toString('base64');
  const server = createApp({ sessionSecret: crypto.randomBytes(32).toString('hex'), mfaEncryptionKey: mfaKey }).listen(0, '127.0.0.1');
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

  async function enrollAdmin(browser, email, password) {
    const { generate } = require('otplib');
    await browser.get('/login');
    const login = await browser.post('/login', { email, password, next: '/admin/records' });
    assert.equal(login.response.status, 302);
    assert.equal(login.response.headers.get('location'), '/mfa');
    assert.equal((await browser.get('/api/admin/inquiries')).response.status, 401);
    const setup = await browser.get('/mfa');
    assert.match(setup.body, /Google Authenticator/);
    assert.match(setup.body, /data:image\/png;base64,/);
    const secret = setup.body.match(/Setup key: <strong>([A-Z2-7]+)<\/strong>/)[1];
    assert.equal((await browser.post('/mfa', { code: 'invalid' })).response.status, 401);
    const code = await generate({ secret });
    const pendingCookie = browser.cookie;
    const confirm = await browser.post('/mfa', { code });
    assert.equal(confirm.response.headers.get('location'), '/mfa-recovery');
    assert.notEqual(browser.cookie, pendingCookie);
    assert.equal((await fetch(base + '/admin/records', { headers: { cookie: pendingCookie }, redirect: 'manual' })).status, 302);
    const recovery = await browser.get('/mfa-recovery');
    const codes = [...recovery.body.matchAll(/<code>([a-f0-9]{20})<\/code>/g)].map(match => match[1]);
    assert.equal(codes.length, 10);
    assert.equal((await browser.post('/mfa-recovery', {})).response.headers.get('location'), '/admin/records');
    assert.equal((await browser.get('/mfa-recovery')).response.status, 302);
    assert.equal((await browser.get('/admin/records')).response.status, 200);
    return { secret, code, codes };
  }

  try {
    const pillar = await db('pillar').where('pillarname', 'Education').first();
    assert.ok(pillar, 'Education pillar must exist in the development database');
    await db.transaction(async trx => {
      const rows = await trx('project').insert([
        { project_type: 'university', name: `Test published ${suffix}`, description: 'Temporary test project', pillar_id: pillar.pillarid, publication_status: 'published' },
        { project_type: 'university', name: `Test draft ${suffix}`, description: 'Temporary test project', pillar_id: pillar.pillarid, publication_status: 'draft' },
        { project_type: 'field', name: `Test field ${suffix}`, description: 'Temporary test project', pillar_id: pillar.pillarid, publication_status: 'published' }
      ]).returning('project_id');
      projectIds.push(...rows.map(row => row.project_id));
      await trx('university_project').insert(rows.slice(0, 2).map(row => ({ project_id: row.project_id })));
      await trx('field_project').insert({ project_id: rows[2].project_id });
    });
    await assert.rejects(db.transaction(async trx => {
      await trx('project').insert({ project_type: 'field', name: 'Missing subtype', description: 'Test', pillar_id: pillar.pillarid });
    }), { code: '23514' });
    await assert.rejects(db('university_project').insert({ project_id: projectIds[2] }), { code: '23503' });
    await assert.rejects(db('field_project').where('project_id', projectIds[2]).del(), { code: '23514' });
    const a = client(), b = client(), anonymous = client();
    const publicPage = await anonymous.get('/projects');
    assert.equal(publicPage.response.status, 200);
    assert.match(publicPage.body, new RegExp(`Test published ${suffix}`));
    assert.doesNotMatch(publicPage.body, new RegExp(`Test draft ${suffix}`));
    assert.doesNotMatch(publicPage.body, new RegExp(`Test field ${suffix}`));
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
    const factor = await enrollAdmin(provisionedAdmin, provisionedEmail, register.password);
    const storedFactor = await db('staff_mfa_factor').where('staff_user_id', accountIds[2]).first();
    assert.notEqual(storedFactor.encrypted_totp_secret, factor.secret);
    assert.ok(!storedFactor.recovery_codes_hash.includes(factor.codes[0]));
    const { encryptSecret, parseEncryptionKey } = require('../services/mfa');
    await db('staff_mfa_factor').where('staff_user_id', accountIds[2])
      .update({ encrypted_totp_secret: encryptSecret(factor.secret, crypto.randomBytes(32), accountIds[2]) });
    assert.equal((await provisionedAdmin.get('/admin/records')).response.status, 302);
    await provisionedAdmin.get('/login');
    await provisionedAdmin.post('/login', { email: provisionedEmail, password: register.password });
    await provisionedAdmin.get('/mfa');
    const unavailable = await provisionedAdmin.post('/mfa', { code: factor.code });
    assert.equal(unavailable.response.status, 503);
    assert.match(unavailable.body, /Authenticator temporarily unavailable/);
    assert.equal((await provisionedAdmin.post('/mfa', { code: factor.codes[9] })).response.status, 302);
    assert.equal((await provisionedAdmin.get('/admin/records')).response.status, 200);
    await db('staff_mfa_factor').where('staff_user_id', accountIds[2])
      .update({ encrypted_totp_secret: encryptSecret(factor.secret, parseEncryptionKey(mfaKey), accountIds[2]) });
    assert.equal((await provisionedAdmin.get('/admin/records')).response.status, 302, 'Changed factor invalidates existing sessions');
    await provisionedAdmin.get('/login');
    assert.equal((await provisionedAdmin.post('/login', { email: provisionedEmail, password: register.password })).response.headers.get('location'), '/mfa');
    await provisionedAdmin.get('/mfa');
    assert.equal((await provisionedAdmin.post('/mfa', { code: factor.code })).response.status, 401, 'TOTP cannot be reused');
    assert.equal((await provisionedAdmin.post('/mfa', { code: factor.codes[0] })).response.status, 302);
    await provisionedAdmin.get('/admin/records');
    await provisionedAdmin.post('/logout', {});
    await provisionedAdmin.get('/login');
    await provisionedAdmin.post('/login', { email: provisionedEmail, password: register.password });
    await provisionedAdmin.get('/mfa');
    assert.equal((await provisionedAdmin.post('/mfa', { code: factor.codes[0] })).response.status, 401, 'Recovery codes are single use');
    const nextCode = await require('otplib').generate({ secret: factor.secret, epoch: Math.floor(Date.now() / 1000) + 30 });
    assert.equal((await provisionedAdmin.post('/mfa', { code: nextCode })).response.status, 302);
    assert.equal((await provisionedAdmin.get('/admin/records')).response.status, 200);
    await provisionedAdmin.post('/logout', {});
    await provisionedAdmin.get('/login');
    await provisionedAdmin.post('/login', { email: provisionedEmail, password: register.password });
    await provisionedAdmin.get('/mfa');
    for (let i = 0; i < 5; i++) {
      assert.equal((await provisionedAdmin.post('/mfa', { code: 'invalid' })).response.status, 401);
    }
    const anotherSession = client();
    await anotherSession.get('/login');
    await anotherSession.post('/login', { email: provisionedEmail, password: register.password });
    await anotherSession.get('/mfa');
    assert.equal((await anotherSession.post('/mfa', { code: factor.codes[1] })).response.status, 429);
    assert.equal((await anotherSession.get('/api/admin/inquiries')).response.status, 401);

    await a.get('/inquiry');
    const inquiry = { type: 'Other', country: 'Canada', representingOrganization: 'No', message: `Private inquiry ${suffix}`,
      pillars: [String(pillar.pillarid)], support: ['Funding'], contactConsent: 'on', sourcePage: '/inquiry',
      accountId: accountIds[1], email: emails[1], name: 'Imposter' };
    assert.equal((await a.post('/api/submissions', inquiry, true, 'bad-token')).response.status, 403);
    assert.equal((await a.post('/api/submissions', inquiry, true)).response.status, 201);
    assert.equal((await a.post('/api/submissions', { ...inquiry, universityProjectId: String(projectIds[1]) }, true)).response.status, 400);
    assert.equal((await a.post('/api/submissions', { ...inquiry, universityProjectId: String(projectIds[2]) }, true)).response.status, 400);
    assert.equal((await a.post('/api/submissions', { ...inquiry, type: 'Donor', givingRange: '10,000+', universityProjectId: String(projectIds[0]), pillars: [], projectPlan: `Private plan ${suffix}` }, true)).response.status, 201);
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
    assert.equal((await b.get('/admin/records')).response.status, 302, 'Promotion requires a new MFA sign-in');
    await enrollAdmin(b, emails[1], register.password);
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
    assert.equal(adminApplication.universityProjectId, projectIds[0]);
    assert.equal(adminApplication.givingRange, '10,000+');
    assert.deepEqual(adminApplication.support, ['funding']);
    assert.equal(adminApplication.project, `Test published ${suffix}`);
    const progress = await b.get('/api/admin/university-project-progress');
    assert.equal(progress.response.status, 200);
    const progressProject = JSON.parse(progress.body).projects.find(item => item.universityProjectId === projectIds[0]);
    assert.equal(progressProject.applicationCount, 1);
    assert.equal(JSON.parse(progress.body).projects.some(item => item.universityProjectId === projectIds[2]), false);
    await assert.rejects(db('project_application').where('applicationid', adminApplication.id)
      .update({ university_project_id: projectIds[2] }), { code: '23503' });
    await assert.rejects(db('task').insert({
      field_project_id: projectIds[0], taskname: 'Wrong project type', taskduedate: '2026-01-01', taskstatus: 'draft'
    }), { code: '23503' });
    await assert.rejects(db('field_entry').insert({
      field_project_id: projectIds[0], entrytype: 'visit', entrydate: '2026-01-01', recordedbyuserid: accountIds[2]
    }), { code: '23503' });
    await assert.rejects(db('project_update').insert({
      project_id: projectIds[2], application_id: adminApplication.id, update_type: 'request', description: 'Wrong project'
    }), { code: '23503' });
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
    assert.equal((await a.get('/admin/records')).response.status, 302, 'Promotion cannot use a password-only session');
    await db('staff_user').where('userid', accountIds[0]).update({ staffrole: 'staff' });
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
    if (projectIds.length) await db('project').whereIn('project_id', projectIds).del();
    await new Promise(resolve => server.close(resolve));
    await db.destroy();
  }
});
