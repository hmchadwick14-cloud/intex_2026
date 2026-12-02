const express = require('express');
const { inquiryStatuses, inquiriesToCsv } = require('../public/js/inquiry-tools');
const { changeInquiryStatus } = require('../services/inquiryStatusService');
const { threadSummarySql } = require('../services/conversationService');
const { logAdminChange } = require('../services/auditService');

module.exports = db => {
  const router = express.Router();

  router.get('/users', async (req, res) => {
    const users = await db('user_account as u')
      .leftJoin('staff_user as s', 's.userid', 'u.accountid')
      .select('u.accountid as id', 'u.userfirstname as firstName', 'u.userlastname as lastName',
        'u.useremail as email', 'u.accountisactive as active', 's.staffrole as staffRole')
      .orderBy('u.accountid');
    res.json({ users: users.map(user => ({ ...user, role: String(user.staffRole || '').toLowerCase() === 'admin' ? 'admin' : 'user' })) });
  });

  // Audit entries matching the search (admin name, action, table, record or details), newest first.
  const auditSearch = req => String(req.query.q || '').trim().slice(0, 100);
  const auditQuery = search => {
    const query = db('audit_log as a').leftJoin('user_account as u', 'u.accountid', 'a.actor_user_id');
    if (!search) return query;
    const like = `%${search}%`;
    return query.where(builder => builder.where('u.userfirstname', 'ilike', like)
      .orWhere('u.userlastname', 'ilike', like).orWhere('a.action_name', 'ilike', like)
      .orWhere('a.table_name', 'ilike', like).orWhere('a.record_key', 'ilike', like)
      .orWhereRaw('a.details::text ILIKE ?', [like]));
  };
  const auditEntries = search => auditQuery(search)
    .select('a.audit_id as id', 'a.action_name as action', 'a.table_name as table', 'a.record_key as recordId',
      'a.occurred_at as timestamp', 'a.details', 'u.userfirstname as firstName', 'u.userlastname as lastName')
    .orderBy('a.occurred_at', 'desc').orderBy('a.audit_id', 'desc');
  const adminName = row => [row.firstName, row.lastName].filter(Boolean).join(' ') || 'Deleted account';

  router.get('/audit-log', async (req, res) => {
    const page = Math.max(1, Math.min(100000, Number.parseInt(req.query.page, 10) || 1));
    const pageSize = 50;
    const search = auditSearch(req);
    const [rows, total] = await Promise.all([
      auditEntries(search).limit(pageSize).offset((page - 1) * pageSize),
      auditQuery(search).count('* as count').first()
    ]);
    res.json({ entries: rows.map(row => ({ ...row, adminName: adminName(row) })),
      page, pageSize, total: Number(total.count), pages: Math.max(1, Math.ceil(Number(total.count) / pageSize)), search });
  });

  // Every audit entry matching the search, as a CSV download.
  router.get('/audit-log.csv', async (req, res) => {
    const rows = await auditEntries(auditSearch(req)).limit(100000);
    const columns = [['Time (UTC)', 'time'], ['Admin', 'admin'], ['Action', 'action'], ['Table', 'table'], ['Record ID', 'recordId'], ['Details', 'details']];
    const csv = inquiriesToCsv(rows.map(row => ({
      time: row.timestamp instanceof Date ? row.timestamp.toISOString() : row.timestamp,
      admin: adminName(row), action: row.action, table: row.table, recordId: row.recordId,
      details: row.details ? JSON.stringify(row.details) : ''
    })), columns);
    res.set('Content-Type', 'text/csv; charset=utf-8');
    res.attachment('audit-log.csv');
    res.send('﻿' + csv);
  });

  router.post('/users/:id/promote', async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ error: 'Invalid account.' });
    const promoted = await db.transaction(async trx => {
      const account = await trx('user_account').where({ accountid: id }).forUpdate()
        .first('accountid', 'userfirstname', 'userlastname', 'useremail');
      if (!account) return false;
      await trx('staff_user').insert({ userid: id, staffrole: 'admin' })
        .onConflict('userid').merge({ staffrole: 'admin' });
      await logAdminChange(trx, { actorId: req.user.id, action: 'promote_to_admin', table: 'user_account', recordId: id,
        details: { name: `${account.userfirstname} ${account.userlastname}`, email: account.useremail } });
      return true;
    });
    if (!promoted) return res.status(404).json({ error: 'Account not found.' });
    res.json({ ok: true });
  });

  router.delete('/users/:id', async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ error: 'Invalid account.' });
    if (id === req.user.id) return res.status(400).json({ error: 'You cannot delete the account you are currently using.' });
    const result = await db.transaction(async trx => {
      const account = await trx('user_account').where({ accountid: id }).forUpdate().first('accountid');
      if (!account) return 'missing';
      const staff = await trx('staff_user').where({ userid: id }).first('staffrole');
      if (staff && String(staff.staffrole).toLowerCase() === 'admin') {
        const admins = await trx('staff_user').whereRaw("lower(staffrole) = 'admin'").forUpdate();
        if (admins.length <= 1) return 'last-admin';
      }
      const [entries, notes] = await Promise.all([
        trx('field_entry').where({ recordedbyuserid: id }).count('* as count').first(),
        trx('inquiry_note').where({ author_user_id: id }).count('* as count').first()
      ]);
      if (Number(entries.count) || Number(notes.count)) return 'history';
      const accountDetails = await trx('user_account').where({ accountid: id })
        .first('userfirstname', 'userlastname', 'useremail');
      await trx('conversation_participant').where({ accountid: id }).del();
      await trx('inquiry').where({ owner_staff_id: id }).update({ owner_staff_id: null });
      await trx('inquiry_status_history').where({ changed_by_user_id: id }).update({ changed_by_user_id: null });
      await trx('field_entry').where({ reviewedbyuserid: id }).update({ reviewedbyuserid: null });
      await trx('task').where({ taskworkerid: id }).update({ taskworkerid: null });
      await trx('project_update').where({ created_by_user_id: id }).update({ created_by_user_id: null });
      await trx('site_page_content').where({ updated_by_user_id: id }).update({ updated_by_user_id: null });
      await trx('user_account').where({ accountid: id }).del();
      await logAdminChange(trx, { actorId: req.user.id, action: 'delete_account', table: 'user_account', recordId: id,
        details: { name: `${accountDetails.userfirstname} ${accountDetails.userlastname}`, email: accountDetails.useremail } });
      return 'deleted';
    });
    if (result === 'missing') return res.status(404).json({ error: 'Account not found.' });
    if (result === 'last-admin') return res.status(409).json({ error: 'Promote another administrator before deleting the last admin account.' });
    if (result === 'history') return res.status(409).json({ error: 'This account authored field reports or inquiry notes, so it cannot be deleted without removing history.' });
    res.json({ ok: true });
  });

  router.get('/field-reports', async (req, res) => {
    const [projects, workers, tasks, entries] = await Promise.all([
      db('field_project as fp').join('project as p', 'p.project_id', 'fp.project_id').join('pillar as pi', 'pi.pillarid', 'p.pillar_id')
        .select('fp.project_id as id', 'p.name', 'p.description', 'pi.pillarname as pillar').orderBy('p.name'),
      db('staff_user as s').join('user_account as u', 'u.accountid', 's.userid')
        .where('u.accountisactive', true)
        .select('u.accountid as id', 'u.userfirstname as firstName', 'u.userlastname as lastName', 'u.useremail as email', 's.staffrole as role')
        .orderBy('u.userlastname').orderBy('u.userfirstname'),
      db('task as t').join('field_project as fp', 'fp.project_id', 't.field_project_id')
        .join('project as p', 'p.project_id', 'fp.project_id')
        .leftJoin('staff_user as s', 's.userid', 't.taskworkerid').leftJoin('user_account as w', 'w.accountid', 's.userid')
        .select('t.taskid as id', 't.field_project_id as projectId', 'p.name as projectName', 't.taskname as name',
          't.taskduedate as dueDate', 't.taskstatus as status', 't.taskworkerid as workerId',
          'w.userfirstname as workerFirstName', 'w.userlastname as workerLastName').orderBy('t.taskduedate'),
      db('field_entry as e').join('field_project as fp', 'fp.project_id', 'e.field_project_id')
        .join('project as p', 'p.project_id', 'fp.project_id').join('user_account as u', 'u.accountid', 'e.recordedbyuserid')
        .select('e.entryid as id', 'e.field_project_id as projectId', 'p.name as projectName', 'e.entrytype as type',
          'e.entrydate as date', 'e.note', 'e.reviewstatus as status', 'e.public_title as title',
          'u.userfirstname as reporterFirstName', 'u.userlastname as reporterLastName').orderBy('e.entrydate', 'desc')
    ]);
    const taskItems = tasks.length ? await db('task_item').whereIn('task_id', tasks.map(task => task.id)).orderBy('sort_order') : [];
    const metrics = entries.length ? await db('field_entry_metric').whereIn('entryid', entries.map(entry => entry.id)).orderBy('metricid') : [];
    res.json({
      projects,
      workers: workers.filter(worker => String(worker.role || '').toLowerCase() !== 'admin'),
      tasks: tasks.map(task => ({ ...task, worker: [task.workerFirstName, task.workerLastName].filter(Boolean).join(' ') || null,
        items: taskItems.filter(item => item.task_id === task.id).map(item => ({ text: item.item_text, complete: item.is_complete })) })),
      entries: entries.map(entry => ({ ...entry, reporter: [entry.reporterFirstName, entry.reporterLastName].join(' '),
        metrics: metrics.filter(metric => metric.entryid === entry.id).map(metric => ({ name: metric.metrictype,
          value: metric.metricvalue, unit: metric.unit_label, currency: metric.currencycode })) }))
    });
  });

  router.post('/field-reports/requests', async (req, res) => {
    const projectId = Number(req.body.projectId);
    const workerId = req.body.workerId ? Number(req.body.workerId) : null;
    const name = String(req.body.name || '').trim();
    const dueDate = String(req.body.dueDate || '').trim();
    const items = Array.isArray(req.body.items) ? req.body.items.map(item => String(item).trim()).filter(Boolean) : [];
    const dateValue = /^\d{4}-\d{2}-\d{2}$/.test(dueDate) ? new Date(`${dueDate}T00:00:00Z`) : null;
    const validDate = dateValue && !Number.isNaN(dateValue.getTime()) && dateValue.toISOString().slice(0, 10) === dueDate;
    if (!Number.isSafeInteger(projectId) || (workerId !== null && !Number.isSafeInteger(workerId)) || !name || name.length > 255 || !validDate || items.length > 30 || items.some(item => item.length > 500)) {
      return res.status(400).json({ error: 'Enter a project, report title, due date, and up to 30 checklist items.' });
    }
    const result = await db.transaction(async trx => {
      if (!await trx('field_project').where({ project_id: projectId }).first()) return null;
      if (workerId && !await trx('staff_user').where({ userid: workerId }).whereNotRaw("lower(staffrole) = 'admin'").first()) return false;
      const [task] = await trx('task').insert({ field_project_id: projectId, taskname: name,
        taskduedate: dueDate, taskworkerid: workerId, taskstatus: 'Requested' }).returning('taskid');
      if (items.length) await trx('task_item').insert(items.map((text, index) => ({ task_id: task.taskid, item_text: text, sort_order: index + 1 })));
      await logAdminChange(trx, { actorId: req.user.id, action: 'request_field_report', table: 'task', recordId: task.taskid,
        details: { name, projectId, workerId, dueDate, checklistCount: items.length } });
      return task.taskid;
    });
    if (result === null) return res.status(400).json({ error: 'Select an existing field project.' });
    if (result === false) return res.status(400).json({ error: 'Select an active field worker.' });
    res.status(201).json({ id: result });
  });

  const contactColumns = [
    'c.first_name', 'c.last_name', 'c.email', 'c.phone', 'c.organization_name',
    'c.organization_role', 'c.country', 'c.state_province', 'c.university_and_program', 'c.newsletter_opt_in'
  ];
  const contactFields = row => ({
    name: `${row.first_name} ${row.last_name}`,
    email: row.email,
    phone: row.phone,
    representingOrganization: row.organization_name ? 'Yes' : '',
    organization: [row.organization_name, row.organization_role].filter(Boolean).join(' · '),
    country: row.country,
    state: row.state_province,
    university: row.university_and_program,
    newsletter: row.newsletter_opt_in
  });

  router.get('/inquiries', async (req, res) => {
    const rows = await db('inquiry as i')
      .join('contact_profile as c', 'c.contact_id', 'i.contact_id')
      .leftJoin('user_account as owner', 'owner.accountid', 'i.owner_staff_id')
      .select(...contactColumns, 'i.inquiryid', 'i.inquirytype', 'i.givingrange', 'i.inquirystatus',
        'i.consentforcontact', 'i.sourcepage', 'i.inquirydate', 'i.message_body',
        'owner.userfirstname as owner_first_name', 'owner.userlastname as owner_last_name',
        db.raw('ARRAY(SELECT p.pillarname FROM inquiry_pillar_interest ip JOIN pillar p ON p.pillarid = ip.pillarid WHERE ip.inquiryid = i.inquiryid ORDER BY p.pillarname) AS pillars'),
        db.raw('ARRAY(SELECT s.supporttype FROM inquiry_support s WHERE s.inquiryid = i.inquiryid ORDER BY s.supporttype) AS support'),
        ...threadSummarySql(db, 'inquiry', 'i'))
      .orderBy('i.inquirydate', 'desc').orderBy('i.inquiryid', 'desc');
    res.json({ inquiries: rows.map(row => ({
      id: row.inquiryid, ...contactFields(row), type: row.inquirytype, givingRange: row.givingrange,
      status: row.inquirystatus, contactConsent: row.consentforcontact, sourcePage: row.sourcepage,
      submittedAt: row.inquirydate, message: row.message_body, pillars: row.pillars, support: row.support,
      owner: [row.owner_first_name, row.owner_last_name].filter(Boolean).join(' '),
      messageCount: row.message_count, awaitingReply: row.awaiting_staff_reply
    })) });
  });

  router.patch('/inquiries/:id/status', async (req, res) => {
    const id = req.params.id;
    const status = req.body && req.body.status;
    if (!/^[1-9]\d*$/.test(id) || Number(id) > 2147483647 || !inquiryStatuses.includes(status)) {
      return res.status(400).json({ message: 'Enter a valid inquiry and status.' });
    }
    const result = await changeInquiryStatus(db, Number(id), status, req.user.id);
    if (!result) return res.status(404).json({ message: 'Inquiry not found.' });
    res.json(result);
  });

  router.get('/applications', async (req, res) => {
    const rows = await db('project_application as a')
      .join('contact_profile as c', 'c.contact_id', 'a.contact_id')
      .join('project as p', 'p.project_id', 'a.university_project_id')
      .select(...contactColumns, 'a.applicationid', 'a.university_project_id', 'a.inquirytype', 'a.givingrange', 'a.applicationstatus',
        'a.consentforcontact', 'a.sourcepage', 'a.submittedat', 'a.projectplan', 'a.assistanceneeded',
        'a.otherdetails', 'p.name',
        db.raw('ARRAY(SELECT s.supporttype FROM project_application_support s WHERE s.applicationid = a.applicationid ORDER BY s.supporttype) AS support'),
        ...threadSummarySql(db, 'application', 'a'))
      .orderBy('a.submittedat', 'desc').orderBy('a.applicationid', 'desc');
    res.json({ applications: rows.map(row => ({
      id: row.applicationid, ...contactFields(row), type: row.inquirytype, givingRange: row.givingrange,
      status: row.applicationstatus, universityProjectId: row.university_project_id, contactConsent: row.consentforcontact, sourcePage: row.sourcepage,
      submittedAt: row.submittedat, project: row.name, projectPlan: row.projectplan,
      projectAssistance: row.assistanceneeded, projectDetails: row.otherdetails, support: row.support,
      messageCount: row.message_count, awaitingReply: row.awaiting_staff_reply
    })) });
  });

  // Approve or decline a project application (an idea submitted for a university project).
  // Uses the existing applicationstatus column; new applications start as 'Pending'.
  const applicationStatuses = ['Pending', 'Approved', 'Declined'];
  router.patch('/applications/:id/status', async (req, res) => {
    const id = req.params.id;
    const status = req.body && req.body.status;
    if (!/^[1-9]\d*$/.test(id) || Number(id) > 2147483647 || !applicationStatuses.includes(status)) {
      return res.status(400).json({ message: 'Enter a valid application and status.' });
    }
    const updated = await db('project_application').where('applicationid', Number(id))
      .update({ applicationstatus: status }).returning('applicationstatus');
    if (!updated.length) return res.status(404).json({ message: 'Application not found.' });
    res.json({ status: updated[0].applicationstatus });
  });

  return router;
};
