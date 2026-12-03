// Defines HTTP endpoints for administrative  page content.

const express = require('express');
const content = require('../services/pageContentService');
const projects = require('../services/projectService');

// Route registration groups the endpoints for this feature behind shared database access and middleware.
module.exports = db => {
  const router = express.Router();

  router.get('/:page', async (req, res) => {
    if (!content.validPage(req.params.page) || req.params.page === 'shared') {
      return res.status(404).json({ success: false, message: 'Page not found.' });
    }
    res.json({ success: true, drafts: await content.listDrafts(db, req.params.page) });
  });

  router.post('/:page/drafts', async (req, res) => {
    if (!content.validPage(req.params.page) || req.params.page === 'shared' || !Array.isArray(req.body?.entries)) {
      return res.status(400).json({ success: false, message: 'Invalid page content request.' });
    }
    const entries = req.body.entries.map(entry => ({ ...entry, page: entry.page === 'shared' ? 'shared' : req.params.page }));
    const result = await content.saveDrafts(db, req.user.id, entries);
    if (result.error) return res.status(400).json({ success: false, message: result.error });
    res.json({ success: true, message: 'Draft saved.' });
  });

  router.post('/:page/publish', async (req, res) => {
    if (!content.validPage(req.params.page) || req.params.page === 'shared') return res.status(404).json({ success: false, message: 'Page not found.' });
    const published = await content.publishDrafts(db, req.user.id, req.params.page);
    res.json({ success: true, published, message: published ? 'Published changes are now visible to all visitors.' : 'There are no saved drafts to publish.' });
  });

  router.post('/:page/discard', async (req, res) => {
    if (!content.validPage(req.params.page) || req.params.page === 'shared') return res.status(404).json({ success: false, message: 'Page not found.' });
    const discarded = await content.discardDrafts(db, req.user.id, req.params.page);
    res.json({ success: true, discarded, message: discarded ? 'Draft changes were discarded.' : 'There are no drafts to discard.' });
  });

  router.post('/image-upload', express.json({ limit: '5.5mb' }), async (req, res) => {
    try {
      const url = await content.storeImage(req.body?.dataUrl);
      res.json({ success: true, url });
    } catch (error) {
      res.status(400).json({ success: false, message: error.message });
    }
  });

  router.post('/projects/import', express.json({ limit: '256kb' }), async (req, res) => {
    const source = req.body?.projects;
    if (!Array.isArray(source) || source.length > 50) return res.status(400).json({ success: false, message: 'Choose up to 50 browser project records to import.' });
    const pillars = await projects.listPillars(db);
    const byName = new Map(pillars.map(pillar => [pillar.name.trim().toLowerCase(), pillar.id]));
    const rows = [];
    const ids = new Set();
    const names = new Set();
    for (const item of source) {
      const legacyId = typeof item?.id === 'string' ? item.id.trim() : '';
      const name = typeof item?.name === 'string' ? item.name.trim() : '';
      const description = typeof item?.desc === 'string' ? item.desc.trim() : typeof item?.description === 'string' ? item.description.trim() : '';
      const pillarName = typeof item?.pillar === 'string' ? item.pillar.trim().toLowerCase() : '';
      if (!legacyId || legacyId.length > 64 || legacyId.includes('\0') || !name || name.length > 255 || name.includes('\0') ||
          !description || description.length > 5000 || description.includes('\0') || !byName.has(pillarName)) {
        return res.status(400).json({ success: false, message: 'Each imported project needs an ID, name, description and configured pillar.' });
      }
      if (ids.has(legacyId) || names.has(name.toLowerCase())) return res.status(400).json({ success: false, message: 'Imported projects must have unique IDs and names.' });
      ids.add(legacyId); names.add(name.toLowerCase());
      rows.push({ legacyId, name, description, pillarId: byName.get(pillarName) });
    }
    const result = await db.transaction(async trx => {
      let imported = 0;
      let skipped = 0;
      for (const row of rows) {
        const byLegacyId = await trx('project').where({ legacy_import_id: row.legacyId }).first('project_id');
        const nameClash = await trx('project as p').join('university_project as u', 'u.project_id', 'p.project_id')
          .whereRaw('lower(p.name) = ?', [row.name.toLowerCase()]).first('p.project_id');
        if (byLegacyId || nameClash) { skipped += 1; continue; }
        const [created] = await trx('project').insert({ name: row.name, description: row.description, pillar_id: row.pillarId,
          publication_status: 'draft', project_type: 'university', legacy_import_id: row.legacyId }).returning('project_id');
        await trx('university_project').insert({ project_id: created.project_id });
        imported += 1;
      }
      await trx('audit_log').insert({ actor_user_id: req.user.id, action_name: 'legacy_university_projects_imported', table_name: 'project', record_key: 'batch', details: { imported, skipped } });
      return { imported, skipped };
    });
    res.json({ success: true, ...result, message: `${result.imported} project drafts imported. ${result.skipped} matching database projects were left unchanged.` });
  });

  return router;
};
