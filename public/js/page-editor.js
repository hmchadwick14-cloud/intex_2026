// Applies published page content and gives admins a database-backed editor.
// Client-side validation mirrors server rules for editable links, images, and projects.
const isSafeImage = value => typeof value === 'string' && value.length <= 2048 && !/[\u0000-\u0020\\"'<>]/.test(value) &&
  (/^\/(?!\/)(?:images|uploads)\/(?!.*(?:^|\/)\.\.(?:\/|$))[a-zA-Z0-9_./-]+$/.test(value) ||
    (() => { try { const url = new URL(value); return url.protocol === 'https:' && Boolean(url.hostname) && !url.username && !url.password; } catch { return false; } })());
const isSafeLink = value => {
  if (typeof value !== 'string' || value.length > 2048 || /[\s\\\u0000-\u001f]/.test(value)) return false;
  if (/^\/(?!\/)/.test(value) || /^#[^#\s]*$/.test(value)) return true;
  if (/^https:\/\//i.test(value)) {
    try { const url = new URL(value); return url.protocol === 'https:' && Boolean(url.hostname) && !url.username && !url.password; }
    catch { return false; }
  }
  if (/^mailto:/i.test(value)) return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value.slice(7));
  if (/^tel:/i.test(value)) return /^[+0-9().-]{3,40}$/.test(value.slice(4));
  return false;
};

// Kept for older callers; structured project edits are handled by /admin/projects.
const projectError = universityProjects => {
  const names = universityProjects.map(project => project.name.trim().toLowerCase());
  if (names.some(name => !name) || universityProjects.some(project => !project.desc.trim())) return 'Every project needs a name and description.';
  return new Set(names).size === names.length ? '' : 'Two projects cannot have the same name.';
};
// Editor helpers map stored content fields to controls and apply edits to the page.
const renameProjects = (items, renames) => items.map(item => ({ ...item, project: renames.get(item.project) || item.project }));

if (typeof document !== 'undefined') (() => {
  const pages = [['/', 'Home', 'home'], ['/about', 'About', 'about'], ['/work', 'Our Work', 'work'],
    ['/impact', 'Impact', 'impact'], ['/projects', 'Project Board', 'projects'], ['/inquiry', 'Get Involved', 'inquiry'], ['/login', 'Demo Login', 'login']];
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  const current = pages.find(([route]) => route === path);
  if (!current) return;
  const pageSlug = current[2];
  const sharedContent = new Map();
  const pageContent = new Map();
  const elementsByField = new Map();
  const originalValues = new Map();
  const dirtyValues = new Map();
  const published = window.sitePageContent || {};

  const valueOf = (element, type) => type === 'image'
    ? { value: element.hasAttribute('data-edit-background') ? element.dataset.editBackground : element.getAttribute('src') || '', alt: element.alt || '' }
    : type === 'url' ? element.getAttribute('href') || ''
      : Array.from(element.childNodes).map(node => node.nodeName === 'BR' ? '\n' : node.textContent).join('').trim();
  const putField = (element, page, key, type) => {
    if (!key) return;
    const id = `${page}:${key}`;
    const original = valueOf(element, type);
    if (!originalValues.has(id)) originalValues.set(id, type === 'image' ? { ...original } : original);
    const field = { element, page, key, type, id, original: originalValues.get(id) };
    elementsByField.set(id, [...(elementsByField.get(id) || []), field]);
    (page === 'shared' ? sharedContent : pageContent).set(id, field);
  };

  document.querySelectorAll('[data-content-key]').forEach(element => {
    const page = element.closest('.site-header, body > footer') ? 'shared' : pageSlug;
    const key = element.dataset.contentKey;
    const type = element.dataset.contentType || 'text';
    putField(element, page, key, type);
    if (element.dataset.urlKey) putField(element, page, element.dataset.urlKey, 'url');
  });
  document.querySelectorAll('select[data-edit-options] option').forEach(option => option.setAttribute('value', option.value));

  const applyValue = (fields, value) => fields.forEach(field => {
    if (field.type === 'image') {
      if (field.element.hasAttribute('data-edit-background')) {
        field.element.dataset.editBackground = value.value;
        field.element.style.setProperty('--banner-photo', `url("${value.value}")`);
      } else {
        field.element.setAttribute('src', value.value);
        field.element.alt = value.alt || '';
      }
    } else if (field.type === 'url') field.element.setAttribute('href', value);
    else if (field.element.tagName === 'OPTION') field.element.textContent = value;
    else field.element.replaceChildren(...String(value).split('\n').flatMap((line, index) =>
      index ? [document.createElement('br'), line] : [line]));
  });

  const publishedValue = (page, key, field) => {
    const row = published[`${page}:${key}`];
    if (!row) return field.type === 'image' ? field.original : field.original.value ?? field.original;
    return field.type === 'image' ? { value: row.value, alt: row.alt || '' } : row.value;
  };
  elementsByField.forEach((fields, id) => {
    const [page, ...keyParts] = id.split(':');
    const value = publishedValue(page, keyParts.join(':'), fields[0]);
    applyValue(fields, value);
    fields.forEach(field => { field.original = field.type === 'image' ? { ...value } : value; });
  });

  if (document.body.dataset.role !== 'admin') return;

  const openButton = document.createElement('button');
  openButton.type = 'button';
  openButton.className = 'page-editor-open';
  openButton.textContent = 'Edit this page';
  const panel = document.createElement('form');
  panel.className = 'page-editor';
  panel.noValidate = true;
  panel.hidden = true;
  panel.setAttribute('aria-label', 'Page editor');
  panel.innerHTML = `<div class="page-editor-bar"><nav aria-label="Choose a page to edit"><strong>Editing:</strong>
    ${pages.map(([route, name]) => `<a href="${route}?edit=1" ${route === path ? 'aria-current="page"' : ''}>${name}</a>`).join('')}</nav>
    <div class="actions"><button type="button" class="button-small" data-save disabled>Save draft</button>
      <button type="button" class="button-small" data-publish>Publish drafts</button>
      <button type="button" class="button-small button-light" data-discard>Discard drafts</button>
      <a class="button button-small button-light" href="/admin/site-content">Site Content</a>
      <button type="button" class="button-small button-light" data-exit>Exit editor</button></div></div>
    <p class="page-editor-status" role="status"></p><div class="page-editor-fields" data-fields></div>
    <section class="page-editor-fields" data-legacy-import hidden aria-label="Import browser edits"></section>`;
  document.body.append(openButton, panel);
  const fields = panel.querySelector('[data-fields]');
  const status = panel.querySelector('[role="status"]');
  const saveButton = panel.querySelector('[data-save]');
  const publishButton = panel.querySelector('[data-publish]');
  const discardButton = panel.querySelector('[data-discard]');
  const legacyPanel = panel.querySelector('[data-legacy-import]');
  let editing = false;
  let busy = false;
  let selected = null;
  let hasDrafts = false;

  const updateButtons = () => {
    saveButton.disabled = busy || !dirtyValues.size;
    publishButton.disabled = busy || (!dirtyValues.size && !hasDrafts);
    discardButton.disabled = busy || (!dirtyValues.size && !hasDrafts);
  };
  const setField = (field, value) => {
    dirtyValues.set(field.id, value);
    applyValue(elementsByField.get(field.id) || [field], value);
    status.textContent = 'You have unsaved changes.';
    updateButtons();
  };
  const headers = () => ({ 'Content-Type': 'application/json', 'X-CSRF-Token': document.querySelector('meta[name="csrf-token"]').content });
  const request = async (url, options = {}) => {
    const response = await fetch(url, { credentials: 'same-origin', ...options });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.success) throw new Error(result.message || 'The request failed.');
    return result;
  };

  const displayField = field => {
    const group = document.createElement('div');
    let input;
    const currentValue = dirtyValues.has(field.id) ? dirtyValues.get(field.id) : field.type === 'image'
      ? { value: field.element.hasAttribute('data-edit-background') ? field.element.dataset.editBackground : field.element.getAttribute('src'), alt: field.element.alt }
      : field.type === 'url' ? field.element.getAttribute('href') : valueOf(field.element, 'text');
    const label = field.type === 'image' ? 'Picture address' : field.type === 'url' ? 'Link goes to' : 'Text';
    if (field.type === 'image') {
      input = document.createElement('input'); input.type = 'url'; input.value = currentValue.value;
      const inputLabel = document.createElement('label'); inputLabel.append(label, input); group.append(inputLabel);
      const upload = document.createElement('input'); upload.type = 'file'; upload.accept = 'image/jpeg,image/png,image/webp,image/gif';
      const uploadLabel = document.createElement('label'); uploadLabel.append('Upload a picture', upload); group.append(uploadLabel);
      const alt = document.createElement('input'); alt.type = 'text'; alt.maxLength = 1000; alt.value = currentValue.alt || '';
      const altLabel = document.createElement('label'); altLabel.append('Picture description (read aloud by screen readers)', alt); group.append(altLabel);
      const changeImage = () => {
        const value = input.value.trim();
        if (!isSafeImage(value)) { input.setCustomValidity('Use a site image or an HTTPS picture address.'); status.textContent = input.validationMessage; return; }
        if (!field.key.endsWith('.background') && !alt.value.trim()) { alt.setCustomValidity('Add an accessible picture description.'); status.textContent = alt.validationMessage; return; }
        alt.setCustomValidity(''); input.setCustomValidity(''); setField(field, { value, alt: alt.value.trim() });
      };
      input.addEventListener('input', changeImage);
      alt.addEventListener('input', changeImage);
      upload.addEventListener('change', async () => {
        const file = upload.files[0]; if (!file) return;
        if (file.size > 4 * 1024 * 1024) { status.textContent = 'Images must be 4 MB or smaller.'; upload.value = ''; return; }
        busy = true; updateButtons(); status.textContent = 'Saving picture to shared storage…';
        try {
          const dataUrl = await new Promise((resolve, reject) => {
            const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(file);
          });
          const result = await request('/api/admin/site-content/image-upload', { method: 'POST', headers: headers(), body: JSON.stringify({ dataUrl }) });
          input.value = result.url; changeImage(); status.textContent = 'Picture is ready. Save the draft to keep this change.';
        } catch (error) { status.textContent = `Picture not saved: ${error.message}`; }
        finally { busy = false; updateButtons(); }
      });
    } else {
      input = field.type === 'text' ? document.createElement('textarea') : document.createElement('input');
      if (input.tagName === 'TEXTAREA') input.rows = 3;
      else input.type = 'text';
      input.value = currentValue;
      const inputLabel = document.createElement('label'); inputLabel.append(label, input); group.append(inputLabel);
      input.addEventListener('input', () => {
        const value = input.value.trim();
        const valid = value.length > 0 && value.length <= (field.type === 'text' ? 10000 : 2048) && (field.type !== 'url' || isSafeLink(value));
        input.setCustomValidity(valid ? '' : field.type === 'url' ? 'Use a site page, HTTPS address, email link, phone link or page anchor.' : 'This cannot be blank.');
        if (valid) setField(field, value); else status.textContent = input.validationMessage;
      });
    }
    const restore = document.createElement('button'); restore.type = 'button'; restore.className = 'button-small button-light';
    restore.textContent = 'Restore published value';
    restore.addEventListener('click', () => {
      const original = field.type === 'image' ? { ...field.original } : field.original.value ?? field.original;
      if (field.type === 'image') {
        input.value = original.value;
        const description = group.querySelector('input[type="text"]'); if (description && description !== input) description.value = original.alt || '';
      } else input.value = original;
      setField(field, original);
    });
    group.append(restore);
    return group;
  };

  const showFields = (element, requestedId = null) => {
    selected?.classList.remove('is-selected'); selected = element; selected.classList.add('is-selected');
    const ids = [...(element.dataset.optionIds ? JSON.parse(element.dataset.optionIds) : []),
      requestedId || element.dataset.contentId, element.dataset.urlContentId].filter(Boolean);
    const shownById = new Map();
    ids.flatMap(id => elementsByField.get(id) || []).forEach(field => { if (!shownById.has(field.id)) shownById.set(field.id, field); });
    const shown = Array.from(shownById.values());
    fields.replaceChildren(...shown.map(displayField));
    panel.scrollTop = 0; element.scrollIntoView({ block: 'nearest' });
    fields.querySelector('textarea, input')?.focus({ preventScroll: true });
  };
  const keyToId = (page, key) => `${page}:${key}`;
  document.querySelectorAll('[data-content-key]').forEach(element => {
    const page = element.closest('.site-header, body > footer') ? 'shared' : pageSlug;
    element.dataset.contentId = keyToId(page, element.dataset.contentKey);
    element.dataset.editable = '';
    if (element.dataset.urlKey) element.dataset.urlContentId = keyToId(page, element.dataset.urlKey);
    if (!element.matches('a, button, select')) element.tabIndex = 0;
  });
  document.querySelectorAll('[data-url-key]').forEach(element => {
    element.dataset.urlEditable = '';
    element.dataset.urlContentId = keyToId(element.closest('.site-header, body > footer') ? 'shared' : pageSlug, element.dataset.urlKey);
  });

  const attachUrlField = element => {
    const id = element.dataset.urlContentId;
    const [page, key] = id.split(/:(.*)/s).slice(0, 2);
    const field = pageContent.get(id) || sharedContent.get(id);
    if (field) return;
    putField(element, page, key, 'url');
    elementsByField.get(id)?.forEach(item => { item.element.dataset.urlEditable = ''; });
  };
  document.querySelectorAll('[data-url-key]').forEach(attachUrlField);
  document.querySelectorAll('select[data-edit-options]').forEach(select => {
    const optionIds = Array.from(select.options).filter(option => option.dataset.contentKey).map(option => option.dataset.contentId);
    if (!optionIds.length) return;
    select.dataset.optionIds = JSON.stringify(optionIds);
    select.dataset.contentId = optionIds[0];
    select.dataset.editable = '';
  });
  document.querySelectorAll('[data-editable]').forEach(element => {
    element.addEventListener('click', event => {
      if (!editing || panel.contains(event.target)) return;
      event.preventDefault(); event.stopPropagation(); showFields(element);
    }, true);
    element.addEventListener('keydown', event => {
      if (editing && ['Enter', ' '].includes(event.key) && !panel.contains(event.target)) { event.preventDefault(); showFields(element); }
    });
  });
  document.addEventListener('click', event => {
    if (!editing || panel.contains(event.target)) return;
    const element = event.target.closest('[data-url-editable]');
    if (element && !element.hasAttribute('data-editable')) { event.preventDefault(); event.stopPropagation(); showUrlField(element); }
  }, true);
  const showUrlField = element => showFields(element, element.dataset.urlContentId);

  const startEditing = () => {
    editing = true; document.body.classList.add('editing'); openButton.hidden = true; panel.hidden = false;
    fields.innerHTML = '<p>Click marked text, pictures or links to edit them. Header and footer changes are shared across every page.</p>';
    history.replaceState(null, '', `${path}?edit=1${window.location.hash}`);
  };
  const loadDrafts = async () => {
    const result = await request(`/api/admin/site-content/${pageSlug}`);
    hasDrafts = result.drafts.length > 0;
    result.drafts.forEach(row => {
      const id = keyToId(row.page, row.key);
      const fieldsForKey = elementsByField.get(id);
      if (!fieldsForKey) return;
      const field = fieldsForKey[0];
      const value = field.type === 'image' ? { value: row.value, alt: row.alt || '' } : row.value;
      applyValue(fieldsForKey, value);
      if (row.original) {
        if (field.type === 'image') field.original = { value: row.original, alt: row.originalAlt || '' };
        else field.original = row.original;
      }
    });
    updateButtons();
    if (hasDrafts) status.textContent = 'This page has unpublished drafts. Only admins can see them.';
  };
  const saveDraft = async () => {
    if (!dirtyValues.size) return;
    const entries = Array.from(dirtyValues, ([id, value]) => {
      const [page, key] = id.split(/:(.*)/s).slice(0, 2);
      const field = elementsByField.get(id)[0];
      return { page, key, type: field.type, value: field.type === 'image' ? value.value : value,
        alt: field.type === 'image' ? value.alt : undefined,
        original: field.type === 'image' ? field.original.value : field.original.value ?? field.original,
        originalAlt: field.type === 'image' ? field.original.alt : undefined };
    });
    const result = await request(`/api/admin/site-content/${pageSlug}/drafts`, { method: 'POST', headers: headers(), body: JSON.stringify({ entries }) });
    dirtyValues.clear(); hasDrafts = true; status.textContent = result.message; updateButtons();
  };
  const legacyData = (key) => {
    try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; }
  };
  const legacyMarker = (page, key) => `public-content:migrated:${page}:${encodeURIComponent(key)}`;
  const legacyTextEntries = () => {
    const sources = [['shared', 'public-content:shared'], [pageSlug, `public-content:${path}`]];
    const imports = [];
    const images = [];
    let excluded = 0;
    sources.forEach(([page, storageKey]) => {
      const legacy = legacyData(storageKey);
      if (!legacy || typeof legacy !== 'object') return;
      Object.entries(legacy).forEach(([legacyKey, value]) => {
        if (localStorage.getItem(legacyMarker(page, legacyKey))) return;
        const [kind, name] = legacyKey.split(/:(.*)/s).slice(0, 2);
        if (kind === 'image' || kind === 'background') {
          const safeLegacyData = typeof value?.src === 'string' && value.src.length <= 5.5 * 1024 * 1024 && /^data:image\/(?:jpeg|png|webp|gif);base64,[A-Za-z0-9+/]+=*$/.test(value.src);
          if (value && typeof value === 'object' && typeof value.src === 'string' && (isSafeImage(value.src) || safeLegacyData)) images.push({ page, legacyKey, value });
          else excluded += 1;
          return;
        }
        if (!['text', 'option', 'link'].includes(kind)) { excluded += 1; return; }
        const candidates = [];
        elementsByField.forEach((items, id) => {
          const field = items[0];
          if (field.page !== page || field.type !== (kind === 'link' ? 'url' : 'text')) return;
          const baseline = field.type === 'url' ? field.element.textContent.trim().replace(/\s+/g, ' ') + ' ' + field.original : field.original;
          const optionName = field.element.tagName === 'OPTION' ? `${field.element.closest('select')?.name}:${field.element.value}` : '';
          if ((kind === 'text' && String(name).split('#')[0] === baseline) ||
              (kind === 'option' && String(name).split('#')[0] === optionName) ||
              (kind === 'link' && String(name).split('#')[0] === baseline)) candidates.push({ id, field });
        });
        if (candidates.length !== 1 || typeof value !== 'string') { excluded += 1; return; }
        const { field } = candidates[0];
        if ((field.type === 'url' && !isSafeLink(value)) || !value.trim() || value.length > 10000) { excluded += 1; return; }
        imports.push({ page, key: field.key, type: field.type, value, legacyKey,
          original: field.original.value ?? field.original });
      });
    });
    return { imports, images, excluded };
  };
  const setupLegacyImport = () => {
    const oldText = legacyTextEntries();
    const oldProjects = localStorage.getItem('universityProjects:migrated') ? [] : legacyData('universityProjects');
    const projectsToImport = Array.isArray(oldProjects) ? oldProjects.filter(item => item && typeof item === 'object') : [];
    if (!oldText.imports.length && !oldText.images.length && !projectsToImport.length && !oldText.excluded) return;
    legacyPanel.hidden = false;
    const heading = document.createElement('h3'); heading.textContent = 'Review unsynchronized browser edits'; legacyPanel.append(heading);
    const note = document.createElement('p');
    note.textContent = `${oldText.imports.length} text and link edits can be matched to stable page keys. Older images require an explicit target selection. ${oldText.excluded} changed or ambiguous edits need manual review.`;
    legacyPanel.append(note);
    oldText.imports.forEach(item => {
      const row = document.createElement('p'); row.textContent = `${item.page}.${item.key}: ${item.value}`; legacyPanel.append(row);
    });
    const imageSelectors = [];
    oldText.images.forEach((item, index) => {
      const row = document.createElement('div');
      const source = item.value.src.startsWith('data:') ? `Browser upload (${item.value.src.slice(5, item.value.src.indexOf(';'))})` : item.value.src;
      const preview = document.createElement('p'); preview.textContent = `Old image: ${source} — ${item.value.alt || '(no description)'}`; row.append(preview);
      const select = document.createElement('select');
      select.add(new Option('Choose the matching image on this page', ''));
      elementsByField.forEach((fieldsForKey, id) => {
        const field = fieldsForKey[0];
        if (field.page === item.page && field.type === 'image') select.add(new Option(`${field.page}.${field.key}`, id));
      });
      const label = document.createElement('label'); label.append('Import this image into', select); row.append(label); legacyPanel.append(row);
      imageSelectors.push({ item, select, index });
    });
    if (oldText.imports.length || oldText.images.length) {
      const importButton = document.createElement('button'); importButton.type = 'button'; importButton.className = 'button-small'; importButton.textContent = 'Import page edits as drafts';
      importButton.addEventListener('click', async () => {
        importButton.disabled = true; status.textContent = 'Importing page edits…';
        try {
          const entries = oldText.imports.map(item => ({ ...item, page: item.page === 'shared' ? 'shared' : pageSlug }));
          for (const { item, select } of imageSelectors) {
            if (!select.value) continue;
            const field = elementsByField.get(select.value)?.[0];
            if (!field || (field.type !== 'image' || (!item.value.alt?.trim() && !field.key.endsWith('.background')))) {
              throw new Error('Choose an image target with an accessible description.');
            }
            let imageUrl = item.value.src;
            if (imageUrl.startsWith('data:')) {
              const uploaded = await request('/api/admin/site-content/image-upload', { method: 'POST', headers: headers(), body: JSON.stringify({ dataUrl: imageUrl }) });
              imageUrl = uploaded.url;
            }
            entries.push({ page: field.page, key: field.key, type: 'image', value: imageUrl, alt: item.value.alt || '',
              original: field.original.value, originalAlt: field.original.alt || '' });
          }
          const unique = new Set(entries.map(item => `${item.page}:${item.key}`));
          if (unique.size !== entries.length) throw new Error('Choose a different target for each imported item.');
          if (!entries.length) throw new Error('Choose at least one page edit to import.');
          const result = await request(`/api/admin/site-content/${pageSlug}/drafts`, { method: 'POST', headers: headers(), body: JSON.stringify({ entries: entries.map(({ legacyKey, ...entry }) => entry) }) });
          oldText.imports.forEach(item => localStorage.setItem(legacyMarker(item.page, item.legacyKey), new Date().toISOString()));
          imageSelectors.forEach(({ item, select }) => { if (select.value) localStorage.setItem(legacyMarker(item.page, item.legacyKey), new Date().toISOString()); });
          hasDrafts = true; status.textContent = `${result.message} Old browser data is marked as migrated.`; importButton.remove(); updateButtons();
          window.location.reload();
        } catch (error) { status.textContent = `Page edits not imported: ${error.message}`; importButton.disabled = false; }
      });
      legacyPanel.append(importButton);
    }
    if (projectsToImport.length) {
      const projectHeading = document.createElement('h4'); projectHeading.textContent = 'University projects'; legacyPanel.append(projectHeading);
      projectsToImport.forEach(project => {
        const row = document.createElement('p'); row.textContent = `${project.name || '(unnamed)'} — ${project.pillar || '(no pillar)'} — ${project.desc || project.description || '(no description)'}`; legacyPanel.append(row);
      });
      const projectNote = document.createElement('p'); projectNote.textContent = 'Imported projects are created as unpublished drafts in the project admin workflow. Existing database projects with matching IDs or names are left unchanged.'; legacyPanel.append(projectNote);
      const importProjects = document.createElement('button'); importProjects.type = 'button'; importProjects.className = 'button-small'; importProjects.textContent = 'Import project drafts';
      importProjects.addEventListener('click', async () => {
        importProjects.disabled = true; status.textContent = 'Importing project drafts…';
        try {
          const result = await request('/api/admin/site-content/projects/import', { method: 'POST', headers: headers(), body: JSON.stringify({ projects: projectsToImport }) });
          if (!result.skipped) {
            localStorage.setItem('universityProjects:migrated', new Date().toISOString());
            status.textContent = `${result.message} Browser project data is marked as migrated.`; importProjects.remove();
          } else {
            status.textContent = `${result.message} The skipped browser records remain available for review.`;
            importProjects.disabled = false;
          }
        } catch (error) { status.textContent = `Projects not imported: ${error.message}`; importProjects.disabled = false; }
      });
      legacyPanel.append(importProjects);
    }
  };
  const publish = async () => {
    if (dirtyValues.size) await saveDraft();
    const result = await request(`/api/admin/site-content/${pageSlug}/publish`, { method: 'POST', headers: headers(), body: '{}' });
    hasDrafts = false; status.textContent = result.message;
    window.location.reload();
  };

  openButton.addEventListener('click', startEditing);
  panel.addEventListener('submit', event => event.preventDefault());
  saveButton.addEventListener('click', async () => {
    if (!panel.reportValidity()) return;
    busy = true; updateButtons(); status.textContent = 'Saving draft…';
    try { await saveDraft(); }
    catch (error) { status.textContent = `Draft not saved: ${error.message}`; }
    finally { busy = false; updateButtons(); }
  });
  publishButton.addEventListener('click', async () => {
    if (!panel.reportValidity()) return;
    busy = true; updateButtons(); status.textContent = 'Saving and publishing…';
    try { await publish(); }
    catch (error) { status.textContent = `Not published: ${error.message}`; busy = false; updateButtons(); }
  });
  discardButton.addEventListener('click', async () => {
    if (!confirm('Discard all draft changes for this page, including shared header and footer edits?')) return;
    busy = true; updateButtons(); status.textContent = 'Discarding drafts…';
    try {
      await request(`/api/admin/site-content/${pageSlug}/discard`, { method: 'POST', headers: headers(), body: '{}' });
      dirtyValues.clear(); window.location.reload();
    } catch (error) { status.textContent = `Drafts not discarded: ${error.message}`; busy = false; updateButtons(); }
  });
  panel.querySelector('[data-exit]').addEventListener('click', () => { window.location.href = path; });
  window.addEventListener('beforeunload', event => { if (dirtyValues.size) event.preventDefault(); });
  if (new URLSearchParams(window.location.search).has('edit')) startEditing();
  setupLegacyImport();
  loadDrafts().catch(error => { status.textContent = `Drafts could not be loaded: ${error.message}`; });
})();

if (typeof module !== 'undefined') module.exports = { isSafeImage, isSafeLink, projectError, renameProjects };
