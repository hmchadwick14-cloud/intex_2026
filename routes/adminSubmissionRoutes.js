// Defines HTTP endpoints for administrative  inquiries.

const express = require('express');
const { inquiryStatuses, inquiriesToCsv } = require('../public/js/inquiry-tools');
const { changeInquiryStatus } = require('../services/inquiryStatusService');
const { threadSummarySql } = require('../services/conversationService');
const { logAdminChange } = require('../services/auditService');

// Route registration groups the endpoints for this feature behind shared database access and middleware.
module.exports = db => {
  const router = express.Router();

  router.get('/users', async (req, res) => {
    const users = await db('user_account as u')
      .leftJoin('staff_user as s', 's.userid', 'u.accountid')
      .select('u.accountid as id', 'u.userfirstname as firstName', 'u.userlastname as lastName',
        'u.useremail as email', 'u.accountisactive as active', 's.staffrole as staffRole')
      .orderBy('u.accountid');
    res.json({ users: users.map(user => {
      const staffRole = String(user.staffRole || '').trim().toLowerCase();
      const role = staffRole === 'admin' ? 'admin' : staffRole === 'field worker' ? 'field worker' : 'user';
      return { ...user, role };
    }) });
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

  router.post('/users/:id/promote-to-field-worker', async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ error: 'Invalid account.' });
    const result = await db.transaction(async trx => {
      const account = await trx('user_account').where({ accountid: id }).forUpdate()
        .first('accountid', 'userfirstname', 'userlastname', 'useremail', 'accountisactive');
      if (!account) return 'missing';
      if (account.accountisactive === false) return 'inactive';
      const existingStaff = await trx('staff_user').where({ userid: id }).forUpdate().first('staffrole');
      if (existingStaff && String(existingStaff.staffrole || '').trim().toLowerCase() === 'admin') {
        const admins = await trx('staff_user').whereRaw("lower(staffrole) = 'admin'").forUpdate();
        if (admins.length <= 1) return 'last-admin';
      }
      const previousRole = existingStaff?.staffrole || 'user';
      await trx('staff_user').insert({ userid: id, staffrole: 'field worker' })
        .onConflict('userid').merge({ staffrole: 'field worker' });
      await logAdminChange(trx, { actorId: req.user.id, action: 'change_user_role', table: 'user_account', recordId: id,
        details: { name: `${account.userfirstname} ${account.userlastname}`, email: account.useremail, from: previousRole, to: 'field worker' } });
      return 'promoted';
    });
    if (result === 'missing') return res.status(404).json({ error: 'Account not found.' });
    if (result === 'inactive') return res.status(409).json({ error: 'Activate this account before promoting it to field worker.' });
    if (result === 'last-admin') return res.status(409).json({ error: 'Promote another administrator before changing the last admin to a field worker.' });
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
    const hasTaskId = await db.schema.hasColumn('field_entry', 'task_id');
    const hasUploadComplete = await db.schema.hasColumn('field_entry', 'upload_complete');
    const hasImageData = await db.schema.hasColumn('field_entry_photo', 'image_data');
    const hasPhotoWithdrawn = await db.schema.hasColumn('field_entry_photo', 'withdrawn');
    const [projects, pillars, workers, projectContacts, tasks, entries] = await Promise.all([
      db('field_project as fp').join('project as p', 'p.project_id', 'fp.project_id').join('pillar as pi', 'pi.pillarid', 'p.pillar_id')
        .select('fp.project_id as id', 'p.name', 'p.description', 'p.pillar_id as pillarId', 'p.publication_status as status',
          'pi.pillarname as pillar').orderBy('p.name'),
      db('pillar').select('pillarid as id', 'pillarname as name').orderBy('pillarname'),
      db('staff_user as s').join('user_account as u', 'u.accountid', 's.userid')
        .where('u.accountisactive', true).whereRaw("lower(s.staffrole) = 'field worker'")
        .select('u.accountid as id', 'u.userfirstname as firstName', 'u.userlastname as lastName', 'u.useremail as email', 's.staffrole as role')
        .orderBy('u.userlastname').orderBy('u.userfirstname'),
      db('project_contact as pc').join('user_account as u', 'u.accountid', 'pc.account_id')
        .where('pc.relationship_type', 'field worker')
        .select('pc.project_id as projectId', 'u.userfirstname as firstName', 'u.userlastname as lastName'),
      db('task as t').join('field_project as fp', 'fp.project_id', 't.field_project_id')
        .join('project as p', 'p.project_id', 'fp.project_id')
        .leftJoin('staff_user as s', 's.userid', 't.taskworkerid').leftJoin('user_account as w', 'w.accountid', 's.userid')
        .select('t.taskid as id', 't.field_project_id as projectId', 'p.name as projectName', 't.taskname as name',
          't.taskduedate as dueDate', 't.taskstatus as status', 't.taskworkerid as workerId',
          'w.userfirstname as workerFirstName', 'w.userlastname as workerLastName').orderBy('t.taskduedate'),
      db('field_entry as e').join('field_project as fp', 'fp.project_id', 'e.field_project_id')
        .join('project as p', 'p.project_id', 'fp.project_id').join('user_account as u', 'u.accountid', 'e.recordedbyuserid')
        .modify(query => { if (hasTaskId) query.leftJoin('task as t', 't.taskid', 'e.task_id'); })
        .select('e.entryid as id', 'e.field_project_id as projectId', 'p.name as projectName', 'e.entrytype as type',
          'e.entrydate as date', 'e.latitude', 'e.longitude', 'e.island_name as island', 'e.province_name as province',
          'e.community_name as community', 'e.note', 'e.story_text as description', 'e.reviewstatus as status',
          'e.reviewfeedback as feedback', 'e.public_title as title', 'e.is_public as isPublic', 'e.createdat as submittedAt',
          'u.userfirstname as reporterFirstName', 'u.userlastname as reporterLastName', 'u.useremail as reporterEmail',
          ...(hasTaskId ? ['e.task_id as taskId', 't.taskname as taskName'] : []),
          ...(hasUploadComplete ? ['e.upload_complete as uploadComplete'] : [])).orderBy('e.entrydate', 'desc').orderBy('e.entryid', 'desc')
    ]);
    const taskItems = tasks.length ? await db('task_item').whereIn('task_id', tasks.map(task => task.id)).orderBy('sort_order') : [];
    const metrics = entries.length ? await db('field_entry_metric').whereIn('entryid', entries.map(entry => entry.id)).orderBy('metricid') : [];
    const entryIds = entries.map(entry => entry.id);
    const photoQuery = entryIds.length ? db('field_entry_photo').whereIn('entryid', entryIds).select('photoid as id', 'entryid as entryId', 'alt_text as altText', 'storagepath') : Promise.resolve([]);
    if (hasPhotoWithdrawn && entryIds.length) photoQuery.select('withdrawn');
    const photos = await photoQuery;
    const photoIds = photos.map(photo => photo.id);
    const photoConsentHasFields = await db.schema.hasColumn('field_entry_photo_consent', 'giver_name');
    const storyConsentHasFields = await db.schema.hasColumn('field_entry_story_consent', 'giver_name');
    const [photoConsents, storyConsents] = await Promise.all([
      photoIds.length ? db('field_entry_photo_consent').whereIn('photoid', photoIds)
        .select('photoid as photoId', 'personname as person', 'consentobtained as obtained', 'consentrecordedat as recordedAt',
          ...(photoConsentHasFields ? ['giver_name as giver', 'guardian', 'is_child as isChild', 'publication_allowed as publicationAllowed', 'withdrawn'] : [])) : [],
      entryIds.length ? db('field_entry_story_consent').whereIn('entryid', entryIds)
        .select('entryid as entryId', 'personname as person', 'consentobtained as obtained', 'consentrecordedat as recordedAt',
          ...(storyConsentHasFields ? ['giver_name as giver', 'guardian', 'is_child as isChild', 'publication_allowed as publicationAllowed', 'withdrawn'] : [])) : []
    ]);
    const entryResults = entries.map(entry => ({ ...entry, reporter: [entry.reporterFirstName, entry.reporterLastName].join(' '),
      metrics: metrics.filter(metric => metric.entryid === entry.id).map(metric => ({ name: metric.metrictype,
        value: metric.metricvalue, unit: metric.unit_label, currency: metric.currencycode })),
      photos: photos.filter(photo => photo.entryId === entry.id && !photo.withdrawn).map(photo => ({ ...photo,
        imageUrl: hasImageData ? `/api/admin/field-reports/entries/${entry.id}/photos/${photo.id}` : null,
        consents: photoConsents.filter(consent => consent.photoId === photo.id) })),
      storyConsents: storyConsents.filter(consent => consent.entryId === entry.id),
      uploadComplete: entry.uploadComplete !== false,
      assignment: entry.taskName || null
    }));
    const entryByTask = new Map(entryResults.filter(entry => entry.taskId).map(entry => [Number(entry.taskId), entry]));
    res.json({
      projects: projects.map(project => ({ ...project,
        workers: projectContacts.filter(contact => contact.projectId === project.id).map(contact => `${contact.firstName} ${contact.lastName}`.trim()),
        taskCount: tasks.filter(task => task.projectId === project.id).length,
        submissionCount: entryResults.filter(entry => entry.projectId === project.id).length })),
      pillars, workers,
      tasks: tasks.map(task => {
        const submission = entryByTask.get(Number(task.id));
        const status = !submission ? task.status : !submission.uploadComplete ? 'Pending photo uploads' :
          ({ pending: 'Pending Review', approved: 'Approved', rejected: 'Revision Required' }[submission.status] || submission.status);
        return { ...task, status, worker: [task.workerFirstName, task.workerLastName].filter(Boolean).join(' ') || null,
          items: taskItems.filter(item => item.task_id === task.id).map(item => ({ text: item.item_text, complete: item.is_complete })) };
      }),
      entries: entryResults
    });
  });

  router.post('/field-projects', async (req, res) => {
    const name = String(req.body.name || '').trim();
    const description = String(req.body.description || '').trim();
    const pillarId = Number(req.body.pillarId);
    const workerId = req.body.workerId ? Number(req.body.workerId) : null;
    if (!name || name.length > 255 || !description || description.length > 10000 || !Number.isSafeInteger(pillarId) ||
      (workerId !== null && !Number.isSafeInteger(workerId))) {
      return res.status(400).json({ error: 'Enter a project name, description, pillar, and valid field worker if assigning one.' });
    }
    const result = await db.transaction(async trx => {
      const pillar = await trx('pillar').where({ pillarid: pillarId }).first();
      if (!pillar) return { error: 'Choose an existing pillar.' };
      const existing = await trx('project as p').join('field_project as f', 'f.project_id', 'p.project_id')
        .whereRaw('lower(p.name) = lower(?)', [name]).first('p.project_id');
      if (existing) return { error: 'A field project already uses that name.' };
      if (workerId && !await trx('staff_user as s').join('user_account as u', 'u.accountid', 's.userid')
        .where({ 's.userid': workerId, 'u.accountisactive': true }).whereRaw("lower(s.staffrole) = 'field worker'").first()) {
        return { error: 'Choose an active field worker.' };
      }
      const [project] = await trx('project').insert({ name, description, pillar_id: pillarId,
        publication_status: 'published', project_type: 'field' }).returning('project_id');
      await trx('field_project').insert({ project_id: project.project_id });
      if (workerId) await trx('project_contact').insert({ project_id: project.project_id, account_id: workerId, relationship_type: 'field worker' });
      await logAdminChange(trx, { actorId: req.user.id, action: 'create', table: 'field_project', recordId: project.project_id,
        details: { name, pillarId, workerId } });
      return { id: project.project_id };
    });
    if (result.error) return res.status(400).json({ error: result.error });
    res.status(201).json(result);
  });

  router.patch('/field-projects/:id', async (req, res) => {
    const id = Number(req.params.id);
    const name = String(req.body.name || '').trim();
    const description = String(req.body.description || '').trim();
    const pillarId = Number(req.body.pillarId);
    const status = String(req.body.status || '').trim().toLowerCase();
    if (!Number.isSafeInteger(id) || id < 1 || !name || name.length > 255 || !description || description.length > 10000 ||
      !Number.isSafeInteger(pillarId) || !['draft', 'published', 'archived'].includes(status)) {
      return res.status(400).json({ error: 'Enter a project name, description, pillar, and valid status.' });
    }
    const result = await db.transaction(async trx => {
      const project = await trx('project as p').join('field_project as fp', 'fp.project_id', 'p.project_id')
        .where('p.project_id', id).forUpdate().first('p.name', 'p.publication_status');
      if (!project) return 'missing';
      if (!await trx('pillar').where({ pillarid: pillarId }).first()) return 'pillar';
      const clash = await trx('project').whereRaw('lower(name) = lower(?)', [name]).whereNot({ project_id: id }).first('project_id');
      if (clash) return 'duplicate';
      await trx('project').where({ project_id: id }).update({ name, description, pillar_id: pillarId, publication_status: status });
      await logAdminChange(trx, { actorId: req.user.id, action: 'update', table: 'field_project', recordId: id,
        details: { from: { name: project.name, status: project.publication_status }, to: { name, status, pillarId } } });
      return 'ok';
    });
    if (result === 'missing') return res.status(404).json({ error: 'Field project not found.' });
    if (result === 'pillar') return res.status(400).json({ error: 'Choose an existing pillar.' });
    if (result === 'duplicate') return res.status(409).json({ error: 'Another project already uses that name.' });
    res.json({ ok: true });
  });

  router.get('/field-reports/entries/:entryId/photos/:photoId', async (req, res) => {
    if (!await db.schema.hasColumn('field_entry_photo', 'image_data')) return res.status(404).send('Photo storage is not enabled.');
    const photoId = Number(req.params.photoId);
    const entryId = Number(req.params.entryId);
    if (!Number.isSafeInteger(photoId) || !Number.isSafeInteger(entryId)) return res.status(404).end();
    const hasWithdrawn = await db.schema.hasColumn('field_entry_photo', 'withdrawn');
    const query = db('field_entry_photo').where({ photoid: photoId, entryid: entryId }).select('image_data');
    if (hasWithdrawn) query.where({ withdrawn: false });
    const photo = await query.first();
    if (!photo || !photo.image_data) return res.status(404).end();
    res.type('image/jpeg').set('Cache-Control', 'private, no-store').send(photo.image_data);
  });

  router.patch('/field-reports/entries/:id/review', async (req, res) => {
    const entryId = Number(req.params.id);
    const status = String(req.body.status || '').toLowerCase();
    const feedback = String(req.body.feedback || '').trim();
    if (!Number.isSafeInteger(entryId) || !['approved', 'rejected'].includes(status) || feedback.length > 5000) {
      return res.status(400).json({ error: 'Choose approve or reject and keep feedback under 5,000 characters.' });
    }
    const hasUploadComplete = await db.schema.hasColumn('field_entry', 'upload_complete');
    const result = await db.transaction(async trx => {
      const entry = await trx('field_entry').where({ entryid: entryId }).forUpdate().first('entryid', 'reviewstatus', ...(hasUploadComplete ? ['upload_complete'] : []));
      if (!entry) return 'missing';
      if (status === 'approved' && entry.upload_complete === false) return 'uploads';
      await trx('field_entry').where({ entryid: entryId }).update({ reviewstatus: status,
        reviewfeedback: feedback || null, reviewedbyuserid: req.user.id, reviewedat: trx.fn.now() });
      await logAdminChange(trx, { actorId: req.user.id, action: 'review', table: 'field_entry', recordId: entryId,
        details: { from: entry.reviewstatus, to: status, feedback } });
      return 'ok';
    });
    if (result === 'missing') return res.status(404).json({ error: 'Submitted report not found.' });
    if (result === 'uploads') return res.status(409).json({ error: 'This report is still waiting for photo uploads and cannot be approved yet.' });
    res.json({ ok: true });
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

  router.patch('/field-reports/tasks/:id/assignment', async (req, res) => {
    const taskId = Number(req.params.id);
    const workerId = req.body.workerId === '' || req.body.workerId == null ? null : Number(req.body.workerId);
    if (!Number.isSafeInteger(taskId) || taskId < 1 || (workerId !== null && (!Number.isSafeInteger(workerId) || workerId < 1))) {
      return res.status(400).json({ error: 'Choose a valid report and field worker.' });
    }
    const result = await db.transaction(async trx => {
      const task = await trx('task').where({ taskid: taskId }).forUpdate().first('taskid', 'taskworkerid', 'taskname');
      if (!task) return 'missing';
      if (workerId !== null && !await trx('staff_user as s').join('user_account as u', 'u.accountid', 's.userid')
        .where({ 's.userid': workerId, 'u.accountisactive': true }).whereRaw("lower(s.staffrole) = 'field worker'").first()) return 'worker';
      await trx('task').where({ taskid: taskId }).update({ taskworkerid: workerId });
      await logAdminChange(trx, { actorId: req.user.id, action: workerId === null ? 'unassign_field_report' : 'assign_field_report',
        table: 'task', recordId: taskId, details: { report: task.taskname, fromWorkerId: task.taskworkerid, toWorkerId: workerId } });
      return 'ok';
    });
    if (result === 'missing') return res.status(404).json({ error: 'Field report assignment not found.' });
    if (result === 'worker') return res.status(400).json({ error: 'Choose an active field worker.' });
    res.json({ ok: true });
  });

  router.patch('/field-reports/tasks/:id', async (req, res) => {
    const taskId = Number(req.params.id);
    const name = String(req.body.name || '').trim();
    const dueDate = String(req.body.dueDate || '').trim();
    const parsedDate = /^\d{4}-\d{2}-\d{2}$/.test(dueDate) ? new Date(`${dueDate}T00:00:00Z`) : null;
    const validDate = parsedDate && !Number.isNaN(parsedDate.getTime()) && parsedDate.toISOString().slice(0, 10) === dueDate;
    if (!Number.isSafeInteger(taskId) || taskId < 1 || !name || name.length > 255 || !validDate) {
      return res.status(400).json({ error: 'Enter a report title and valid due date.' });
    }
    const result = await db.transaction(async trx => {
      const task = await trx('task').where({ taskid: taskId }).forUpdate().first('taskid', 'taskname', 'taskduedate');
      if (!task) return 'missing';
      await trx('task').where({ taskid: taskId }).update({ taskname: name, taskduedate: dueDate });
      await logAdminChange(trx, { actorId: req.user.id, action: 'update', table: 'task', recordId: taskId,
        details: { from: { name: task.taskname, dueDate: task.taskduedate }, to: { name, dueDate } } });
      return 'ok';
    });
    if (result === 'missing') return res.status(404).json({ error: 'Assigned report not found.' });
    res.json({ ok: true });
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
