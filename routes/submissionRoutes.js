// Defines HTTP endpoints for submission.

const express = require('express');
const { validateInquiry, normalizeEmail } = require('../services/inquiryService');
const { createInquiryRateLimiter } = require('../services/inquiryRateLimiter');

const inquiryTypes = ['donor', 'funder', 'university', 'business', 'volunteer/mentor', 'other'];
const supportTypes = ['funding', 'student projects', 'mentoring', 'expertise', 'in-kind'];

// Route registration groups the endpoints for this feature behind shared database access and middleware.
module.exports = db => {
  const router = express.Router();
  router.post('/', createInquiryRateLimiter(), async (req, res) => {
    const data = req.body || {};
    const text = value => typeof value === 'string' ? value.trim() : '';
    const type = text(data.type).toLowerCase();
    const universityProjectId = text(data.universityProjectId);
    const isProject = universityProjectId !== '';
    const country = text(data.country);
    const organization = text(data.organization);
    const university = text(data.university);
    const givingRange = text(data.givingRange);
    const support = Array.isArray(data.support) ? data.support.map(value => text(value).toLowerCase()) : [];
    const pillars = Array.isArray(data.pillars) ? data.pillars.map(text) : [];
    const validation = validateInquiry({
      name: `${req.user.firstName} ${req.user.lastName}`, email: req.user.email,
      message: text(data.message), project: isProject ? universityProjectId : '',
      contactConsent: data.contactConsent
    });
    const errors = [...validation.errors];
    if (!inquiryTypes.includes(type)) errors.push('Select a valid inquiry type.');
    if (!country || country.length > 255) errors.push('Select a valid country.');
    if (!['Yes', 'No'].includes(data.representingOrganization)) errors.push('Specify whether you represent an organization.');
    if (data.representingOrganization === 'Yes' && !organization) errors.push('Enter an organization and role.');
    if (type === 'university' && !university) errors.push('Enter a university and program.');
    if (['donor', 'funder'].includes(type) && !['0–100', '100–1,000', '1,000–10,000', '10,000+'].includes(givingRange)) errors.push('Select a giving range.');
    if (!support.length || new Set(support).size !== support.length || support.some(value => !supportTypes.includes(value))) errors.push('Select valid types of support.');
    const validId = value => /^[1-9]\d*$/.test(value) && Number(value) <= 2147483647;
    if (!isProject && (!pillars.length || new Set(pillars).size !== pillars.length || pillars.some(value => !validId(value)))) errors.push('Select valid pillars.');
    if (isProject && !validId(universityProjectId)) errors.push('Select a valid university project.');
    if (country === 'United States' && !text(data.state)) errors.push('Select a state.');
    if (['phone', 'organization', 'state', 'university'].some(key => text(data[key]).length > 255)) errors.push('A contact field is too long.');
    if (['projectPlan', 'projectAssistance', 'projectDetails'].some(key => text(data[key]).length > 5000)) errors.push('A project application field is too long.');
    const source = text(data.sourcePage);
    if (!/^\/(?!\/)/.test(source) || source.length > 2048 || source.includes('\\')) errors.push('A valid source page is required.');
    if (errors.length) return res.status(400).json({ success: false, errors });

    const result = await db.transaction(async trx => {
      if (isProject) {
        const found = await trx('project as p').join('university_project as u', 'u.project_id', 'p.project_id')
          .where({ 'p.project_id': Number(universityProjectId), 'p.publication_status': 'published' })
          .forUpdate('p').first('p.project_id');
        if (!found) return { error: 'Select a published university project.' };
      } else {
        const found = await trx('pillar').whereIn('pillarid', pillars.map(Number)).select('pillarid');
        if (found.length !== pillars.length) return { error: 'Select valid pillars.' };
      }
      const normalizedEmail = normalizeEmail(req.user.email);

await trx.raw(
  'SELECT pg_advisory_xact_lock(hashtext(?))',
  [normalizedEmail]
);

const duplicateContact = await trx('contact_profile')
  .whereRaw('LOWER(TRIM(email)) = ?', [normalizedEmail])
  .where(function () {
    this.whereNot('account_id', req.user.id)
      .orWhereNull('account_id');
  })
  .first('contact_id');

if (duplicateContact) {
  return {
    error: 'Unable to submit this inquiry. Please contact SRCA for assistance.'
  };
}
      const profile = {
        account_id: req.user.id, first_name: req.user.firstName, last_name: req.user.lastName,
        email: normalizedEmail, phone: text(data.phone) || null,
        organization_name: data.representingOrganization === 'Yes' ? organization : null,
        organization_role: null,
        country, state_province: text(data.state) || null,
        university_and_program: type === 'university' ? university : null,
        newsletter_opt_in: data.newsletter === 'on' || data.newsletter === true,
        updated_at: trx.fn.now()
      };
      const [contact] = await trx('contact_profile').insert(profile).onConflict('account_id').merge().returning('contact_id');
      if (isProject) {
        const applicationValues = {
          inquirytype: type, givingrange: ['donor', 'funder'].includes(type) ? givingRange : null,
          projectplan: text(data.projectPlan) || null, assistanceneeded: text(data.projectAssistance) || null,
          otherdetails: text(data.projectDetails) || null, consentforcontact: true, sourcepage: source,
          contact_consent_recorded_at: trx.fn.now()
        };
        const existing = await trx('project_application').where({
          contact_id: contact.contact_id, university_project_id: Number(universityProjectId)
        }).first('applicationid');
        let applicationId;
        if (existing) {
          applicationId = existing.applicationid;
          await trx('project_application').where({ applicationid: applicationId }).update(applicationValues);
          await trx('project_application_support').where({ applicationid: applicationId }).del();
        } else {
          const [application] = await trx('project_application').insert({
            ...applicationValues, contact_id: contact.contact_id, university_project_id: Number(universityProjectId)
          }).returning('applicationid');
          applicationId = application.applicationid;
        }
        await trx('project_application_support').insert(support.map(value => ({ applicationid: applicationId, supporttype: value })));
      } else {
        const [inquiry] = await trx('inquiry').insert({
          contact_id: contact.contact_id, inquirytype: type,
          givingrange: ['donor', 'funder'].includes(type) ? givingRange : null,
          message_body: text(data.message), consentforcontact: true, sourcepage: source,
          contact_consent_recorded_at: trx.fn.now()
        }).returning('inquiryid');
        await trx('inquiry_support').insert(support.map(value => ({ inquiryid: inquiry.inquiryid, supporttype: value })));
        await trx('inquiry_pillar_interest').insert(pillars.map(value => ({ inquiryid: inquiry.inquiryid, pillarid: Number(value) })));
      }
      return {};
    });
    if (result.error) return res.status(400).json({ success: false, errors: [result.error] });
    res.status(201).json({ success: true });
  });
  return router;
};
