const express = require('express');
const { inquiryStatuses } = require('../public/js/inquiry-tools');
const { changeInquiryStatus } = require('../services/inquiryStatusService');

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

  router.post('/projects', async (req, res) => {
    const name = String(req.body.name || '').trim();
    const description = String(req.body.description || '').trim();
    const pillarName = String(req.body.pillarName || '').trim();
    
    if (!name || !description || !pillarName) {
      return res.status(400).json({ success: false, message: 'Project name, description, and pillar are required.' });
    }
    
    try {
      const pillar = await db('pillar').where({ pillarname: pillarName }).first('pillarid');
      if (!pillar) {
        return res.status(400).json({ success: false, message: 'Invalid pillar selected.' });
      }
      
      const existing = await db('project').where({ name }).first('project_id');
      if (existing) {
        return res.status(409).json({ success: false, message: 'A project with that name already exists.' });
      }
      
      const [projectId] = await db('project').insert({
        name,
        description,
        pillar_id: pillar.pillarid,
        publication_status: 'published',
        created_by_user_id: req.user.id,
        project_type: 'university'
      }).returning('project_id');
      
      await db('university_project').insert({
        project_id: projectId.project_id
      });
      
      res.json({ success: true, projectId: projectId.project_id });
    } catch (err) {
      console.error('Failed to create project:', err);
      res.status(500).json({ success: false, message: 'Unable to create project.' });
    }
  });

  router.get('/users', async (req, res) => {
    const users = await db('contact_profile')
      .select('contact_id', 'first_name', 'last_name', 'email', 'phone', 'organization_name', 'organization_role', 'country', 'state_province', 'university_and_program', 'newsletter_opt_in')
      .orderBy('email');
    res.json({ users: users.map(user => ({
      email: user.email,
      role: 'partner',
      firstName: user.first_name,
      lastName: user.last_name,
      phone: user.phone,
      organization: user.organization_name,
      organizationRole: user.organization_role,
      country: user.country,
      stateProvince: user.state_province,
      university: user.university_and_program,
      newsletter: user.newsletter_opt_in
    })) });
  });

  router.get('/inquiries', async (req, res) => {
    const rows = await db('inquiry as i')
      .join('contact_profile as c', 'c.contact_id', 'i.contact_id')
      .leftJoin('user_account as owner', 'owner.accountid', 'i.owner_staff_id')
      .select(...contactColumns, 'i.inquiryid', 'i.inquirytype', 'i.givingrange', 'i.inquirystatus',
        'i.consentforcontact', 'i.sourcepage', 'i.inquirydate', 'i.message_body',
        'owner.userfirstname as owner_first_name', 'owner.userlastname as owner_last_name',
        db.raw('ARRAY(SELECT p.pillarname FROM inquiry_pillar_interest ip JOIN pillar p ON p.pillarid = ip.pillarid WHERE ip.inquiryid = i.inquiryid ORDER BY p.pillarname) AS pillars'),
        db.raw('ARRAY(SELECT s.supporttype FROM inquiry_support s WHERE s.inquiryid = i.inquiryid ORDER BY s.supporttype) AS support'))
      .orderBy('i.inquirydate', 'desc').orderBy('i.inquiryid', 'desc');
    res.json({ inquiries: rows.map(row => ({
      id: row.inquiryid, ...contactFields(row), type: row.inquirytype, givingRange: row.givingrange,
      status: row.inquirystatus, contactConsent: row.consentforcontact, sourcePage: row.sourcepage,
      submittedAt: row.inquirydate, message: row.message_body, pillars: row.pillars, support: row.support,
      owner: [row.owner_first_name, row.owner_last_name].filter(Boolean).join(' ')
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
        db.raw('ARRAY(SELECT s.supporttype FROM project_application_support s WHERE s.applicationid = a.applicationid ORDER BY s.supporttype) AS support'))
      .orderBy('a.submittedat', 'desc').orderBy('a.applicationid', 'desc');
    res.json({ applications: rows.map(row => ({
      id: row.applicationid, ...contactFields(row), type: row.inquirytype, givingRange: row.givingrange,
      status: row.applicationstatus, universityProjectId: row.university_project_id, contactConsent: row.consentforcontact, sourcePage: row.sourcepage,
      submittedAt: row.submittedat, project: row.name, projectPlan: row.projectplan,
      projectAssistance: row.assistanceneeded, projectDetails: row.otherdetails, support: row.support
    })) });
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
