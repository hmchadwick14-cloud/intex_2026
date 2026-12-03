// Provides pagecontent application services.

const crypto = require('node:crypto');

const pageSlugs = new Set(['home', 'about', 'work', 'impact', 'projects', 'inquiry', 'login']);
const keyPattern = /^[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)+$/;
const maxEntries = 100;
const maxValueLength = 10000;
const publishedContentLockName = 'site-content-published-content';

// Serialize published-content writes so concurrent publish and restore operations cannot race.
async function lockPublishedContent(trx) {
  await trx.raw('SELECT pg_advisory_xact_lock(hashtext(?))', [publishedContentLockName]);
}

// Validate editable content destinations before accepting values from the page editor.
function validPage(page) {
  return page === 'shared' || pageSlugs.has(page);
}

function safeImage(value) {
  if (typeof value !== 'string' || value.length > 2048 || /[\u0000-\u0020\\"'<>]/.test(value)) return false;
  if (/^https:\/\//i.test(value)) {
    try { const url = new URL(value); return url.protocol === 'https:' && Boolean(url.hostname) && !url.username && !url.password; } catch { return false; }
  }
  return /^\/(?!\/)(?!.*(?:^|\/)\.\.(?:\/|$))(?:images\/|uploads\/)[a-zA-Z0-9_./-]+$/.test(value);
}

function safeLink(value) {
  if (typeof value !== 'string' || value.length > 2048 || /[\s\\\u0000-\u001f]/.test(value)) return false;
  if (/^\/(?!\/)/.test(value) || /^#[^#\s]*$/.test(value)) return true;
  if (/^https:\/\//i.test(value)) {
    try { const url = new URL(value); return url.protocol === 'https:' && Boolean(url.hostname) && !url.username && !url.password; }
    catch { return false; }
  }
  if (/^mailto:/i.test(value)) return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value.slice(7));
  if (/^tel:/i.test(value)) return /^[+0-9().-]{3,40}$/.test(value.slice(4));
  return false;
}

const escapeHtml = value => String(value).replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[character]));

function publishedRow(content, page, key) {
  return (page && content[`${page}:${key}`]) || content[`shared:${key}`];
}

function replaceAttribute(attributes, name, value) {
  const escaped = escapeHtml(value);
  const matcher = new RegExp(`(\\b${name}\\s*=\\s*)(["'])(.*?)\\2`, 'i');
  if (matcher.test(attributes)) return attributes.replace(matcher, (_match, prefix, quote) => `${prefix}${quote}${escaped}${quote}`);
  return `${attributes} ${name}="${escaped}"`;
}

// Apply only published values to the EJS output. Replacing text through escaping
// keeps the content data-only while preserving line breaks and the keyed markup.
function renderPublishedHtml(html, content, page) {
  if (!content || !Object.keys(content).length) return html;
  const keyPattern = /\bdata-content-key\s*=\s*(["'])(.*?)\1/i;
  const textEdits = [];
  const keyedStart = /<([a-z][\w:-]*)\b([^>]*\bdata-content-key\s*=\s*(?:"[^"]*"|'[^']*')[^>]*)>/gi;
  let start;
  while ((start = keyedStart.exec(html))) {
    const [, tag, attributes] = start;
    if (/\bdata-content-type\s*=\s*(["'])image\1/i.test(attributes)) continue;
    const keyMatch = attributes.match(keyPattern);
    const row = keyMatch && publishedRow(content, page, keyMatch[2]);
    if (!row || row.type !== 'text' || !row.value) continue;

    const tags = new RegExp(`<\\/?${tag}\\b[^>]*>`, 'gi');
    tags.lastIndex = keyedStart.lastIndex;
    let depth = 1;
    let closing;
    let token;
    while ((token = tags.exec(html))) {
      if (/^<\//.test(token[0])) depth -= 1;
      else if (!/\/>$/.test(token[0])) depth += 1;
      if (!depth) { closing = token; break; }
    }
    if (!closing) continue;
    const value = escapeHtml(row.value).replace(/\r\n|\r|\n/g, '<br>');
    textEdits.push({ start: keyedStart.lastIndex, end: closing.index, value });
  }
  textEdits.sort((a, b) => b.start - a.start).forEach(edit => {
    html = `${html.slice(0, edit.start)}${edit.value}${html.slice(edit.end)}`;
  });

  html = html.replace(/<([a-z][\w:-]*)\b([^>]*\bdata-url-key\s*=\s*(["'])(.*?)\3[^>]*)>/gi,
    (whole, tag, attributes, _quote, key) => {
      const row = publishedRow(content, page, key);
      if (!row || row.type !== 'url' || !safeLink(row.value)) return whole;
      return `<${tag}${replaceAttribute(attributes, 'href', row.value)}>`;
    });

  html = html.replace(/<([a-z][\w:-]*)\b([^>]*)>/gi, (whole, tag, attributes) => {
    const keyMatch = attributes.match(keyPattern);
    if (!keyMatch || !/\bdata-content-type\s*=\s*(["'])image\1/i.test(attributes)) return whole;
    const row = publishedRow(content, page, keyMatch[2]);
    if (!row || row.type !== 'image' || !safeImage(row.value)) return whole;
    if (tag.toLowerCase() === 'img') {
      return `<${tag}${replaceAttribute(replaceAttribute(attributes, 'src', row.value), 'alt', row.alt || '')}>`;
    }
    if (!/\bdata-edit-background\s*=/.test(attributes)) return whole;
    let updated = replaceAttribute(attributes, 'data-edit-background', row.value);
    const styleMatch = updated.match(/\bstyle\s*=\s*(["'])(.*?)\1/i);
    const style = styleMatch ? styleMatch[2] : '';
    const photo = `url("${row.value}")`;
    const nextStyle = /--banner-photo\s*:/.test(style)
      ? style.replace(/--banner-photo\s*:\s*[^;]*/i, `--banner-photo:${photo}`)
      : `${style}${style && !style.trimEnd().endsWith(';') ? ';' : ''}--banner-photo:${photo}`;
    return `<${tag}${replaceAttribute(updated, 'style', nextStyle)}>`;
  });
  return html;
}

function validateEntry(entry) {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry) ||
      !validPage(entry.page) || typeof entry.key !== 'string' || !keyPattern.test(entry.key) || entry.key.length > 150 ||
      !['text', 'image', 'url'].includes(entry.type) || typeof entry.value !== 'string' ||
      entry.value.length > (entry.type === 'text' ? maxValueLength : 2048) || entry.value.includes('\0')) return 'An edit has an invalid page, key, type or value.';
  if (!entry.value.trim()) return 'Content cannot be blank.';
  if (entry.type === 'image' && !safeImage(entry.value)) return 'Use a site image path or an HTTPS image address.';
  if (entry.type === 'url') {
    if (!safeLink(entry.value)) {
      return 'Use a site page, HTTPS address, email link, phone link or page anchor.';
    }
  }
  if (entry.type === 'image' && entry.alt != null && (typeof entry.alt !== 'string' || entry.alt.length > 1000 || entry.alt.includes('\0'))) {
    return 'An image description is too long.';
  }
  if (entry.type === 'image' && !entry.key.endsWith('.background') && !String(entry.alt || '').trim()) return 'Add an accessible picture description.';
  if (entry.original != null && (typeof entry.original !== 'string' || entry.original.length > maxValueLength || entry.original.includes('\0'))) {
    return 'The original content value is invalid.';
  }
  if (entry.originalAlt != null && (typeof entry.originalAlt !== 'string' || entry.originalAlt.length > 1000 || entry.originalAlt.includes('\0'))) {
    return 'The original picture description is invalid.';
  }
  return '';
}

// Read helpers expose published content and draft state to rendering and administration.
async function readPublished(db, pages) {
  const rows = await db('site_page_content').whereIn('page_slug', pages).whereNot('published_value', '')
    .select('page_slug', 'content_key', 'content_type', 'published_value', 'image_alt_text');
  return Object.fromEntries(rows.map(row => [`${row.page_slug}:${row.content_key}`, {
    type: row.content_type, value: row.published_value, alt: row.image_alt_text || ''
  }]));
}

async function listDrafts(db, page) {
  return db('site_page_content').whereIn('page_slug', ['shared', page]).whereNotNull('draft_value')
    .select('page_slug as page', 'content_key as key', 'content_type as type', 'draft_value as value', 'draft_alt_text as alt', 'published_value as original', 'image_alt_text as originalAlt')
    .orderBy('page_slug').orderBy('content_key');
}

async function readPublishedRows(db) {
  return db('site_page_content').whereNot('published_value', '')
    .select('page_slug', 'content_key', 'content_type', 'published_value', 'image_alt_text')
    .orderBy('page_slug').orderBy('content_key');
}

// Version snapshots preserve a complete content state for later restoration.
function snapshotRows(rows) {
  return rows.map(row => ({
    page_slug: row.page_slug,
    content_key: row.content_key,
    content_type: row.content_type,
    published_value: row.published_value,
    image_alt_text: row.image_alt_text || null
  }));
}

async function insertSnapshot(trx, userId, versionType, rows, sourceVersionId = null) {
  const [version] = await trx('site_page_content_version').insert({
    version_type: versionType,
    source_version_id: sourceVersionId,
    created_by_user_id: userId,
    content_snapshot: JSON.stringify(snapshotRows(rows))
  }).returning(['version_id', 'created_at']);
  await trx('audit_log').insert({
    actor_user_id: userId,
    action_name: 'site_content_snapshot_created',
    table_name: 'site_page_content_version',
    record_key: String(version.version_id),
    details: { version_type: versionType, source_version_id: sourceVersionId, item_count: rows.length }
  });
  return version;
}

async function ensureBaseline(trx, userId) {
  // Baseline-only initialization never takes the published-content lock, so this order has no inverse path.
  await trx.raw('SELECT pg_advisory_xact_lock(hashtext(?))', ['site-content-version-baseline']);
  const existing = await trx('site_page_content_version').where({ version_type: 'baseline' }).first('version_id');
  if (existing) return existing;
  const rows = await readPublishedRows(trx);
  return insertSnapshot(trx, userId, 'baseline', rows);
}

async function ensureBaselineSnapshot(db, userId) {
  return db.transaction(trx => ensureBaseline(trx, userId));
}

async function listVersions(db) {
  return db('site_page_content_version as v')
    .leftJoin('staff_user as s', 's.userid', 'v.created_by_user_id')
    .leftJoin('user_account as u', 'u.accountid', 's.userid')
    .select('v.version_id', 'v.version_type', 'v.source_version_id', 'v.created_at', 'v.content_snapshot',
      db.raw("NULLIF(trim(concat_ws(' ', u.userfirstname, u.userlastname)), '') as admin_name"))
    .orderBy('v.created_at', 'desc').orderBy('v.version_id', 'desc');
}

async function getVersion(db, versionId) {
  return db('site_page_content_version as v')
    .leftJoin('staff_user as s', 's.userid', 'v.created_by_user_id')
    .leftJoin('user_account as u', 'u.accountid', 's.userid')
    .where('v.version_id', versionId)
    .select('v.version_id', 'v.version_type', 'v.source_version_id', 'v.created_at', 'v.content_snapshot',
      db.raw("NULLIF(trim(concat_ws(' ', u.userfirstname, u.userlastname)), '') as admin_name"))
    .first();
}

async function restoreVersion(db, userId, versionId) {
  if (!/^\d+$/.test(String(versionId))) return null;
  return db.transaction(async trx => {
    await lockPublishedContent(trx);
    const target = await trx('site_page_content_version').where({ version_id: versionId }).forUpdate().first();
    if (!target) return null;
    const currentRows = await readPublishedRows(trx);
    await insertSnapshot(trx, userId, 'restore-current', currentRows, target.version_id);

    const restoredRows = Array.isArray(target.content_snapshot) ? target.content_snapshot : JSON.parse(target.content_snapshot);
    const now = trx.fn.now();
    const restoredKeys = new Set(restoredRows.map(row => `${row.page_slug}\0${row.content_key}`));
    for (const row of currentRows) {
      if (!restoredKeys.has(`${row.page_slug}\0${row.content_key}`)) {
        await trx('site_page_content').where({ page_slug: row.page_slug, content_key: row.content_key }).update({
          published_value: '', image_alt_text: null, published_at: now
        });
      }
    }
    for (const row of restoredRows) {
      const values = {
        content_type: row.content_type,
        published_value: row.published_value,
        image_alt_text: row.image_alt_text || null,
        published_at: now
      };
      const existing = await trx('site_page_content').where({ page_slug: row.page_slug, content_key: row.content_key }).forUpdate().first('content_id');
      if (existing) {
        await trx('site_page_content').where({ content_id: existing.content_id }).update(values);
      } else {
        await trx('site_page_content').insert({
          page_slug: row.page_slug, content_key: row.content_key, ...values, draft_value: null, draft_alt_text: null
        });
      }
    }
    const afterRows = await readPublishedRows(trx);
    if (JSON.stringify(snapshotRows(afterRows)) !== JSON.stringify(snapshotRows(restoredRows))) {
      throw new Error('The restored published content did not match the selected version.');
    }
    const restoredVersion = await insertSnapshot(trx, userId, 'restore', afterRows, target.version_id);
    await trx('audit_log').insert({
      actor_user_id: userId,
      action_name: 'site_content_version_restored',
      table_name: 'site_page_content_version',
      record_key: String(target.version_id),
      details: { restored_version_id: restoredVersion.version_id, item_count: afterRows.length }
    });
    return { versionId: restoredVersion.version_id, itemCount: afterRows.length };
  });
}

// Draft lifecycle operations stage, publish, discard, and restore edits transactionally.
async function saveDrafts(db, userId, entries) {
  if (!Array.isArray(entries) || entries.length < 1 || entries.length > maxEntries) {
    return { error: `Submit between 1 and ${maxEntries} edits at a time.` };
  }
  const errors = entries.map(validateEntry).filter(Boolean);
  if (errors.length) return { error: errors[0] };
  const seen = new Set();
  for (const entry of entries) {
    const pair = `${entry.page}:${entry.key}`;
    if (seen.has(pair)) return { error: 'An edit was included more than once.' };
    seen.add(pair);
  }
  await db.transaction(async trx => {
    for (const entry of entries) {
      await trx.raw('SELECT pg_advisory_xact_lock(hashtext(?))', [`site-content:${entry.page}:${entry.key}`]);
      const found = await trx('site_page_content').where({ page_slug: entry.page, content_key: entry.key }).forUpdate().first();
      const values = {
        content_type: entry.type,
        draft_value: entry.value,
        draft_alt_text: entry.type === 'image' ? (entry.alt || '') : null,
        updated_by_user_id: userId,
        updated_at: trx.fn.now()
      };
      if (found) await trx('site_page_content').where({ content_id: found.content_id }).update(values);
      else await trx('site_page_content').insert({
        // Empty published content is ignored by readers until this first draft is published.
        page_slug: entry.page, content_key: entry.key, published_value: '', image_alt_text: null, ...values
      });
    }
    await trx('audit_log').insert({ actor_user_id: userId, action_name: 'site_content_draft_saved', table_name: 'site_page_content', record_key: 'batch', details: { items: entries.map(({ page, key }) => ({ page, key })) } });
  });
  return { success: true };
}

async function publishDrafts(db, userId, page) {
  if (!validPage(page) || page === 'shared') return false;
  return db.transaction(async trx => {
    await lockPublishedContent(trx);
    const drafts = await trx('site_page_content').whereIn('page_slug', ['shared', page]).whereNotNull('draft_value').forUpdate();
    if (!drafts.length) return false;
    await ensureBaseline(trx, userId);
    const now = trx.fn.now();
    for (const row of drafts) await trx('site_page_content').where({ content_id: row.content_id }).update({
      published_value: row.draft_value, image_alt_text: row.draft_alt_text, draft_value: null,
      draft_alt_text: null, updated_by_user_id: userId, updated_at: now, published_at: now
    });
    await trx('audit_log').insert({ actor_user_id: userId, action_name: 'site_content_published', table_name: 'site_page_content', record_key: page, details: { items: drafts.map(row => ({ page: row.page_slug, key: row.content_key })) } });
    await insertSnapshot(trx, userId, 'publish', await readPublishedRows(trx));
    return true;
  });
}

async function publishDraftItem(db, userId, page, key) {
  if (!validPage(page) || typeof key !== 'string' || !keyPattern.test(key) || key.length > 150) return false;
  return db.transaction(async trx => {
    await lockPublishedContent(trx);
    await trx.raw('SELECT pg_advisory_xact_lock(hashtext(?))', [`site-content:${page}:${key}`]);
    const draft = await trx('site_page_content').where({ page_slug: page, content_key: key }).whereNotNull('draft_value').forUpdate().first();
    if (!draft) return false;
    await ensureBaseline(trx, userId);
    const now = trx.fn.now();
    await trx('site_page_content').where({ content_id: draft.content_id }).update({
      published_value: draft.draft_value,
      image_alt_text: draft.draft_alt_text,
      draft_value: null,
      draft_alt_text: null,
      updated_by_user_id: userId,
      updated_at: now,
      published_at: now
    });
    await trx('audit_log').insert({
      actor_user_id: userId,
      action_name: 'site_content_published',
      table_name: 'site_page_content',
      record_key: page,
      details: { items: [{ page, key }] }
    });
    await insertSnapshot(trx, userId, 'publish', await readPublishedRows(trx));
    return true;
  });
}

async function discardDrafts(db, userId, page) {
  if (!validPage(page) || page === 'shared') return false;
  return db.transaction(async trx => {
    const drafts = await trx('site_page_content').whereIn('page_slug', ['shared', page]).whereNotNull('draft_value').forUpdate();
    if (!drafts.length) return false;
    await trx('site_page_content').whereIn('content_id', drafts.map(row => row.content_id)).update({
      draft_value: null, draft_alt_text: null, updated_by_user_id: userId, updated_at: trx.fn.now()
    });
    await trx('audit_log').insert({ actor_user_id: userId, action_name: 'site_content_draft_discarded', table_name: 'site_page_content', record_key: page, details: { count: drafts.length } });
    return true;
  });
}

async function discardDraftItem(db, userId, page, key) {
  if (!validPage(page) || typeof key !== 'string' || !keyPattern.test(key) || key.length > 150) return false;
  return db.transaction(async trx => {
    await trx.raw('SELECT pg_advisory_xact_lock(hashtext(?))', [`site-content:${page}:${key}`]);
    const draft = await trx('site_page_content').where({ page_slug: page, content_key: key }).whereNotNull('draft_value').forUpdate().first('content_id');
    if (!draft) return false;
    await trx('site_page_content').where({ content_id: draft.content_id }).update({
      draft_value: null, draft_alt_text: null, updated_by_user_id: userId, updated_at: trx.fn.now()
    });
    await trx('audit_log').insert({
      actor_user_id: userId,
      action_name: 'site_content_draft_discarded',
      table_name: 'site_page_content',
      record_key: page,
      details: { items: [{ page, key }] }
    });
    return true;
  });
}

// Image storage validates uploaded data and writes accepted assets to public storage.
function hmac(key, value, encoding) { return crypto.createHmac('sha256', key).update(value).digest(encoding); }

async function storeImage(dataUrl) {
  const { SITE_CONTENT_IMAGE_BUCKET: bucket, SITE_CONTENT_IMAGE_REGION: region, SITE_CONTENT_IMAGE_ACCESS_KEY: accessKey,
    SITE_CONTENT_IMAGE_SECRET_KEY: secretKey, SITE_CONTENT_IMAGE_PUBLIC_BASE_URL: publicBase, SITE_CONTENT_IMAGE_ENDPOINT: endpoint } = process.env;
  if (!bucket || !region || !accessKey || !secretKey || !publicBase) throw new Error('Shared image storage is not configured.');
  let publicUrlBase;
  try {
    publicUrlBase = new URL(publicBase);
    if (publicUrlBase.protocol !== 'https:' || !publicUrlBase.hostname || publicUrlBase.username || publicUrlBase.password || publicUrlBase.search || publicUrlBase.hash) throw new Error();
  } catch { throw new Error('The configured public image base URL must be a valid HTTPS URL.'); }
  const match = typeof dataUrl === 'string' && dataUrl.match(/^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/]+=*)$/);
  if (!match) throw new Error('Choose a JPG, PNG, WebP or GIF image.');
  const body = Buffer.from(match[2], 'base64');
  if (!body.length || body.length > 4 * 1024 * 1024) throw new Error('Images must be 4 MB or smaller.');
  const signatures = {
    'image/jpeg': body.length >= 3 && body[0] === 0xff && body[1] === 0xd8 && body[2] === 0xff,
    'image/png': body.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
    'image/webp': body.length >= 12 && body.toString('ascii', 0, 4) === 'RIFF' && body.toString('ascii', 8, 12) === 'WEBP',
    'image/gif': ['GIF87a', 'GIF89a'].includes(body.toString('ascii', 0, 6))
  };
  if (!signatures[match[1]]) throw new Error('The uploaded file does not match its picture type.');
  const extension = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' }[match[1]];
  const objectKey = `site-content/${crypto.randomUUID()}.${extension}`;
  let base;
  try {
    base = endpoint ? new URL(endpoint) : new URL(`https://s3.${region}.amazonaws.com`);
    if (base.protocol !== 'https:' || !base.hostname || base.username || base.password || base.search || base.hash) throw new Error();
  } catch { throw new Error('The configured shared storage endpoint must be a valid HTTPS URL.'); }
  const path = `/${bucket}/${objectKey}`;
  const url = new URL(path, base);
  const now = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
  const date = now.slice(0, 8);
  const payloadHash = crypto.createHash('sha256').update(body).digest('hex');
  const headers = { 'content-type': match[1], host: url.host, 'x-amz-content-sha256': payloadHash, 'x-amz-date': now };
  const signedHeaders = 'content-type;host;x-amz-content-sha256;x-amz-date';
  const canonicalHeaders = Object.keys(headers).sort().map(name => `${name}:${headers[name]}\n`).join('');
  const canonicalRequest = `PUT\n${url.pathname}\n\n${canonicalHeaders}${signedHeaders}\n${payloadHash}`;
  const scope = `${date}/${region}/s3/aws4_request`;
  const stringToSign = ['AWS4-HMAC-SHA256', now, scope, crypto.createHash('sha256').update(canonicalRequest).digest('hex')].join('\n');
  const signingKey = hmac(hmac(hmac(hmac(`AWS4${secretKey}`, date), region), 's3'), 'aws4_request');
  headers.authorization = `AWS4-HMAC-SHA256 Credential=${accessKey}/${scope}, SignedHeaders=${signedHeaders}, Signature=${hmac(signingKey, stringToSign, 'hex')}`;
  const response = await fetch(url, { method: 'PUT', headers, body });
  if (!response.ok) throw new Error('The image could not be saved to shared storage.');
  const publicUrl = `${publicUrlBase.toString().replace(/\/$/, '')}/${objectKey}`;
  if (!safeImage(publicUrl)) throw new Error('The configured public image URL must use HTTPS.');
  return publicUrl;
}

module.exports = { pageSlugs, validPage, readPublished, renderPublishedHtml, listDrafts, readPublishedRows, ensureBaselineSnapshot, listVersions, getVersion, restoreVersion, saveDrafts, publishDrafts, publishDraftItem, discardDrafts, discardDraftItem, storeImage };
