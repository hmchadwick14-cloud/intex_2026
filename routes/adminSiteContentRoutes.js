// Defines HTTP endpoints for administrative  site content.

const express = require('express');
const content = require('../services/pageContentService');

const pagePaths = { home: '/', about: '/about', work: '/work', impact: '/impact', projects: '/projects', inquiry: '/inquiry', login: '/login' };
const displayValue = row => row ? row.published_value : '(no published value)';
const rowKey = row => `${row.page_slug}\0${row.content_key}`;

function compareSnapshot(snapshot, current) {
  const snapshotMap = new Map(snapshot.map(row => [rowKey(row), row]));
  const currentMap = new Map(current.map(row => [rowKey(row), row]));
  return [...new Set([...snapshotMap.keys(), ...currentMap.keys()])].map(key => {
    const saved = snapshotMap.get(key) || null;
    const live = currentMap.get(key) || null;
    if (saved && live && saved.content_type === live.content_type && saved.published_value === live.published_value &&
        (saved.image_alt_text || null) === (live.image_alt_text || null)) return null;
    const row = saved || live;
    return { page: row.page_slug, key: row.content_key, type: row.content_type, saved, current: live,
      savedValue: displayValue(saved), currentValue: displayValue(live),
      savedAlt: saved && saved.image_alt_text || '(no alt text)', currentAlt: live && live.image_alt_text || '(no alt text)' };
  }).filter(Boolean).sort((a, b) => a.page.localeCompare(b.page) || a.key.localeCompare(b.key));
}

// Route registration groups the endpoints for this feature behind shared database access and middleware.
module.exports = db => {
  const router = express.Router();

  router.get('/', async (req, res) => {
    await content.ensureBaselineSnapshot(db, req.user.id);
    const view = req.query.view === 'history' ? 'history' : 'drafts';
    const notice = req.session.siteContentNotice || null;
    delete req.session.siteContentNotice;
    const drafts = view === 'drafts' ? await db('site_page_content as c')
      .leftJoin('staff_user as s', 's.userid', 'c.updated_by_user_id')
      .leftJoin('user_account as u', 'u.accountid', 's.userid')
      .whereNotNull('c.draft_value')
      .select('c.page_slug', 'c.content_key', 'c.content_type', 'c.draft_value', 'c.draft_alt_text', 'c.published_value', 'c.image_alt_text', 'c.updated_at',
        db.raw("NULLIF(trim(concat_ws(' ', u.userfirstname, u.userlastname)), '') as admin_name"))
      .orderBy('c.page_slug').orderBy('c.content_key') : [];
    const groups = [];
    for (const draft of drafts) {
      const groupKey = draft.page_slug === 'shared' ? 'shared' : draft.page_slug;
      let group = groups.find(item => item.key === groupKey);
      if (!group) {
        group = { key: groupKey, label: groupKey === 'shared' ? 'Shared header and footer' : groupKey[0].toUpperCase() + groupKey.slice(1), drafts: [] };
        groups.push(group);
      }
      group.drafts.push({ ...draft, editorPath: pagePaths[draft.page_slug] || '/' });
    }

    const versions = view === 'history' ? await content.listVersions(db) : [];
    const selected = view === 'history' && /^\d+$/.test(String(req.query.version || ''))
      ? await content.getVersion(db, req.query.version) : null;
    let savedRows = [];
    let differences = [];
    if (selected) {
      savedRows = Array.isArray(selected.content_snapshot) ? selected.content_snapshot : JSON.parse(selected.content_snapshot);
      differences = compareSnapshot(savedRows, await content.readPublishedRows(db));
    }
    res.render('admin-site-content', { view, groups, versions, selected, savedRows, differences, notice });
  });

  router.post('/:versionId/restore', async (req, res) => {
    const restored = await content.restoreVersion(db, req.user.id, req.params.versionId);
    if (!restored) {
      req.session.siteContentNotice = { error: true, text: 'That version could not be found.' };
    } else {
      req.session.siteContentNotice = { error: false, text: 'The selected published content was restored. Any pending drafts remain unpublished.' };
    }
    res.redirect(`/admin/site-content?view=history&version=${encodeURIComponent(req.params.versionId)}`);
  });

  router.post('/discard-draft', async (req, res) => {
    const discarded = await content.discardDraftItem(db, req.user.id, req.body?.page, req.body?.key);
    req.session.siteContentNotice = discarded
      ? { error: false, text: 'The selected draft was discarded. Its published content was not changed.' }
      : { error: true, text: 'That saved draft could not be found.' };
    res.redirect('/admin/site-content');
  });

  router.post('/publish-draft', async (req, res) => {
    const published = await content.publishDraftItem(db, req.user.id, req.body?.page, req.body?.key);
    req.session.siteContentNotice = published
      ? { error: false, text: 'The selected draft is now published on the public site.' }
      : { error: true, text: 'That saved draft could not be found.' };
    res.redirect('/admin/site-content');
  });

  return router;
};
