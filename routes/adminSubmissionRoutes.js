const express = require('express');
const { inquiryStatuses } = require('../public/js/inquiry-tools');
const { changeInquiryStatus } = require('../services/inquiryStatusService');
const { threadSummarySql } = require('../services/conversationService');

module.exports = db => {
  const router = express.Router();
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

  router.get('/university-project-progress', async (req, res) => {
    const projects = await db('project as p')
      .join('university_project as u', 'u.project_id', 'p.project_id')
      .join('pillar as pi', 'pi.pillarid', 'p.pillar_id')
      .leftJoin('project_application as a', 'a.university_project_id', 'p.project_id')
      .select('p.project_id as universityProjectId', 'p.name', 'p.description', 'pi.pillarname as pillar')
      .count('a.applicationid as applicationCount')
      .count({ approvedCount: db.raw("CASE WHEN a.applicationstatus = 'Approved' THEN 1 END") })
      .where({ 'p.publication_status': 'published' })
      .groupBy('p.project_id', 'p.name', 'p.description', 'pi.pillarname')
      .orderBy('p.project_id');
    res.json({ projects: projects.map(project => ({
      ...project, applicationCount: Number(project.applicationCount), approvedCount: Number(project.approvedCount)
    })) });
  });

  return router;
};
