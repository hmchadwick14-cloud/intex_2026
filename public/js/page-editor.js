// Applies saved page edits for every visitor in this browser, and lets admins
// click any text, picture, link or dropdown on a public page to change it.
const isSafeImage = value => {
  if (typeof value !== 'string' || /[\\"\n\r]/.test(value)) return false;
  if (/^data:image\/(png|jpeg|webp|gif);base64,/i.test(value)) return true;
  if (/^\/images\/./.test(value)) return true;
  try { return new URL(value).protocol === 'https:'; }
  catch { return false; }
};
const isSafeLink = value => typeof value === 'string' && !/[\s\\]/.test(value) &&
  /^(\/(?!\/)|#|https:\/\/[^/]|mailto:.|tel:.)/i.test(value);

// Returns an error message, or '' when the projects can be saved.
const projectError = projects => {
  const names = projects.map(project => project.name.trim().toLowerCase());
  if (names.some(name => !name) || projects.some(project => !project.desc.trim())) return 'Every project needs a name and description.';
  return new Set(names).size === names.length ? '' : 'Two projects cannot have the same name.';
};

// All renames are applied in one pass, so swapping two names works.
const renameProjects = (items, renames) => items.map(item =>
  renames.has(item.project) ? { ...item, project: renames.get(item.project) } : item);

if (typeof document !== 'undefined') (() => {
  const pages = [['/', 'Home'], ['/about', 'About'], ['/work', 'Our Work'], ['/impact', 'Impact'],
    ['/projects', 'Project Board'], ['/inquiry', 'Get Involved'], ['/login', 'Demo Login']];
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  const isPublicPage = pages.some(([route]) => route === path);
  const main = document.querySelector('main');
  const makeStore = key => ({ key, draft: read(key, {}), names: new Map() });
  const shared = makeStore('public-content:shared'); // header and footer
  const page = makeStore(`public-content:${path}`);
  const projectStore = { draft: {}, names: new Map() };
  const fieldsFor = new Map(); // element -> the fields shown when it is clicked

  // Fields are named after their original content, not their position, so
  // changing a template cannot move a saved edit onto a different item.
  const addField = (element, store, kind, name, original, options = {}) => {
    const base = `${kind}:${name}`;
    let field = options.grouped && store.names.get(base)?.field;
    if (!field) {
      const count = (store.names.get(base)?.count || 0) + 1;
      field = { key: count > 1 ? `${base}#${count}` : base, store, kind, original, elements: [], ...options };
      store.names.set(base, { count, field });
    }
    field.elements.push(element);
    fieldsFor.set(element, [...(fieldsFor.get(element) || []), field]);
    return field;
  };

  const isValid = (field, value) => {
    if (field.kind === 'image' || field.kind === 'background') return isSafeImage(value?.src);
    if (field.kind === 'link') return isSafeLink(value);
    return typeof value === 'string' && value.trim() !== '';
  };
  const isChanged = field => Object.hasOwn(field.store.draft, field.key) && isValid(field, field.store.draft[field.key]);
  const valueOf = field => isChanged(field) ? field.store.draft[field.key] : field.original;

  const readText = element => Array.from(element.childNodes)
    .map(node => node.nodeName === 'BR' ? '\n' : node.textContent.replace(/\s+/g, ' ')).join('').trim();
  const apply = field => {
    const value = valueOf(field);
    field.elements.forEach(element => {
      if (field.kind === 'image') {
        element.src = value.src;
        element.alt = value.alt || '';
      } else if (field.kind === 'background') {
        element.style.setProperty('--banner-photo', `url("${value.src}")`);
      } else if (field.kind === 'link') {
        element.setAttribute('href', value);
      } else if (field.kind === 'option') {
        element.textContent = value;
      } else {
        // Text nodes only: saved content is never treated as HTML.
        element.replaceChildren(...value.split('\n').flatMap((line, index) =>
          index ? [document.createElement('br'), line] : [line]));
      }
    });
  };

  const collect = (root, store) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(node => {
      let element = node.parentElement;
      if (!node.textContent.trim() || element.closest('script, style, select, textarea, [data-project-field]') || fieldsFor.has(element)) return;
      const onlyText = Array.from(element.childNodes).every(child => child.nodeType !== Node.ELEMENT_NODE || child.nodeName === 'BR');
      if (!onlyText) {
        // Text beside other elements (such as a form label) gets its own span.
        const [, before, text, after] = node.textContent.match(/^(\s*)([\s\S]*?)(\s*)$/);
        element = document.createElement('span');
        element.textContent = text;
        node.replaceWith(before, element, after);
      }
      const text = readText(element);
      addField(element, store, 'text', text, text, { label: 'Text', grouped: Boolean(element.closest('[data-project-list]')) });
      if (store === page && element.matches('a[href]')) {
        const href = element.getAttribute('href');
        addField(element, store, 'link', `${text} ${href}`, href, { label: 'Link goes to' });
      }
    });
    root.querySelectorAll('img').forEach(image => {
      const src = image.getAttribute('src');
      addField(image, store, 'image', src, { src, alt: image.alt }, { label: 'Picture' });
    });
    root.querySelectorAll('[data-edit-background]').forEach(element => {
      const src = element.dataset.editBackground;
      addField(element, store, 'background', src, { src }, { label: 'Background picture' });
    });
    root.querySelectorAll('select[data-edit-options]').forEach(select => {
      const choices = Array.from(select.options).map(option => {
        // Keep the submitted value fixed; only the visible wording changes.
        option.setAttribute('value', option.value);
        return addField(option, store, 'option', `${select.name}:${option.value}`, option.text, { label: `Choice: ${option.text}` });
      });
      // Clicking either the dropdown or its label shows the wording and choices.
      const label = select.closest('label')?.querySelector('span');
      const fields = [...(fieldsFor.get(label) || []), ...choices];
      fieldsFor.set(select, fields);
      if (label) fieldsFor.set(label, fields);
    });
  };

  document.querySelectorAll('.site-header, body > footer').forEach(root => collect(root, shared));
  if (isPublicPage) {
    // Edits saved by the previous editor were numbered by position in this list.
    const numbered = Array.from(main.querySelectorAll('h1, h2, h3, p, figcaption, img'))
      .filter(element => !element.closest('[data-project-list], form, .notice'));
    collect(main, page);
    Object.keys(page.draft).filter(key => /^\d+$/.test(key)).forEach(key => {
      const field = fieldsFor.get(numbered[key])?.[0];
      if (field && !Object.hasOwn(page.draft, field.key)) {
        page.draft[field.key] = field.kind === 'image' ? { ...field.original, src: page.draft[key] } : page.draft[key];
      }
      delete page.draft[key];
    });
    main.querySelectorAll('[data-project-field]').forEach(element => {
      const index = Number(element.closest('[data-project-card]').dataset.projectCard);
      const property = element.dataset.projectField;
      addField(element, projectStore, 'project', `${index}:${property}`, projects[index][property], {
        label: { name: 'Project name', pillar: 'Pillar', desc: 'Project description' }[property], index, property
      });
    });
  }
  const allFields = new Set(Array.from(fieldsFor.values()).flat());
  allFields.forEach(field => { if (isChanged(field)) apply(field); });

  if (!isPublicPage || sessionStorage.getItem('role') !== 'admin') return;

  const openButton = document.createElement('button');
  openButton.type = 'button';
  openButton.className = 'page-editor-open';
  openButton.textContent = 'Edit this page';
  const panel = document.createElement('form');
  panel.className = 'page-editor';
  panel.noValidate = true;
  panel.hidden = true;
  panel.setAttribute('aria-label', 'Page editor');
  panel.innerHTML = `
    <div class="page-editor-bar">
      <nav aria-label="Choose a page to edit"><strong>Editing:</strong>
        ${pages.map(([route, name]) => `<a href="${route}?edit=1" ${route === path ? 'aria-current="page"' : ''}>${name}</a>`).join('')}
      </nav>
      <div class="actions">
        <button type="submit" class="button-small" data-save disabled>Save changes</button>
        <button type="button" class="button-small button-light" data-discard disabled>Discard changes</button>
        <button type="button" class="button-small button-light" data-exit>Exit editor</button>
      </div>
    </div>
    <p class="page-editor-status" role="status"></p>
    <div class="page-editor-fields" data-fields></div>`;
  document.body.append(openButton, panel);
  const fieldArea = panel.querySelector('[data-fields]');
  const status = panel.querySelector('[role="status"]');
  const saveButton = panel.querySelector('[data-save]');
  const discardButton = panel.querySelector('[data-discard]');
  let editing = false;
  let dirty = false;
  let uploads = 0;
  let selected = null;

  const updateButtons = () => {
    saveButton.disabled = !dirty || uploads > 0;
    discardButton.disabled = !dirty;
  };
  const change = (field, value) => {
    field.store.draft[field.key] = value;
    apply(field);
    dirty = true;
    status.textContent = 'You have unsaved changes.';
    updateButtons();
  };

  // Shrinks an uploaded picture so it fits in this browser's limited storage.
  const shrinkPicture = async file => {
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      const scale = Math.min(1, 1400 / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const context = canvas.getContext('2d');
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const webp = canvas.toDataURL('image/webp', 0.8);
      if (webp.startsWith('data:image/webp')) return webp;
      // This browser cannot save WebP. JPEG has no transparency, so use white.
      context.globalCompositeOperation = 'destination-over';
      context.fillStyle = 'white';
      context.fillRect(0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/jpeg', 0.8);
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  const addInput = (group, labelText, input) => {
    const label = document.createElement('label');
    label.append(labelText, input);
    group.append(label);
    return input;
  };
  const makeInput = (type, value = '') => {
    const input = document.createElement('input');
    input.type = type;
    if (type !== 'file') input.value = value;
    return input;
  };

  const addPictureInputs = (group, field) => {
    const current = valueOf(field);
    const upload = addInput(group, 'Upload a new picture (JPG, PNG, WebP or GIF)', makeInput('file'));
    upload.accept = 'image/jpeg,image/png,image/webp,image/gif';
    const isUpload = current.src.startsWith('data:');
    const address = addInput(group, 'Or use a picture address', makeInput('text', isUpload ? '' : current.src));
    if (isUpload) address.placeholder = 'Using an uploaded picture';
    upload.addEventListener('change', async () => {
      const file = upload.files[0];
      if (!file) return;
      uploads += 1;
      updateButtons();
      status.textContent = 'Preparing picture…';
      try {
        if (!upload.accept.split(',').includes(file.type)) throw new Error('Unsupported picture type');
        const src = await shrinkPicture(file);
        change(field, { ...valueOf(field), src });
        address.value = '';
        address.placeholder = 'Using an uploaded picture';
        address.setCustomValidity('');
      } catch {
        status.textContent = 'That picture could not be used. Choose a JPG, PNG, WebP or GIF (iPhone HEIC photos must be converted first).';
      } finally {
        uploads -= 1;
        updateButtons();
      }
    });
    address.addEventListener('input', () => {
      const src = address.value.trim();
      const usable = isSafeImage(src);
      address.setCustomValidity(usable || (!src && valueOf(field).src.startsWith('data:')) ? '' : 'Use an address starting with https:// or /images/.');
      if (usable) change(field, { ...valueOf(field), src });
      else status.textContent = address.validationMessage;
    });
    if (field.kind === 'image') {
      const alt = addInput(group, 'Picture description (read aloud by screen readers)', makeInput('text', current.alt));
      alt.addEventListener('input', () => change(field, { ...valueOf(field), alt: alt.value.trim() }));
    }
  };

  const addTextInput = (group, field) => {
    let input;
    if (field.property === 'pillar') {
      input = document.createElement('select');
      pillars.forEach(pillar => input.add(new Option(pillar, pillar)));
      input.value = valueOf(field);
    } else if (field.kind === 'text' || field.property === 'desc') {
      input = document.createElement('textarea');
      input.rows = 3;
      input.value = valueOf(field);
    } else {
      input = makeInput('text', valueOf(field));
    }
    addInput(group, field.label, input);
    input.addEventListener('input', () => {
      const value = input.value.trim();
      const usable = isValid(field, value);
      input.setCustomValidity(usable ? '' : field.kind === 'link'
        ? 'Use a page such as /about, or a link starting with https://, mailto:, tel: or #.'
        : 'This cannot be blank.');
      if (usable) change(field, value);
      else status.textContent = input.validationMessage;
    });
  };

  const showFields = element => {
    selected?.classList.remove('is-selected');
    selected = element;
    element.classList.add('is-selected');
    fieldArea.replaceChildren();
    fieldsFor.get(element).forEach(field => {
      const group = document.createElement('div');
      if (field.kind === 'image' || field.kind === 'background') addPictureInputs(group, field);
      else addTextInput(group, field);
      const restore = document.createElement('button');
      restore.type = 'button';
      restore.className = 'button-small button-light';
      restore.textContent = field.kind === 'project' ? 'Undo change' : 'Restore original';
      restore.addEventListener('click', () => {
        change(field, field.original);
        delete field.store.draft[field.key];
        showFields(element);
      });
      group.append(restore);
      fieldArea.append(group);
    });
    panel.scrollTop = 0;
    element.scrollIntoView({ block: 'nearest' });
    fieldArea.querySelector('textarea, input, select').focus({ preventScroll: true });
  };

  const startEditing = () => {
    editing = true;
    document.body.classList.add('editing');
    openButton.hidden = true;
    panel.hidden = false;
    fieldArea.innerHTML = `<p>Click any text, picture, button or form label on the page to change it.
      Use the arrows to reach each photo in a slideshow. Header and footer changes appear on every page.
      Changes are saved only in this browser.</p>`;
    fieldsFor.forEach((fields, element) => {
      if (element.tagName === 'OPTION') return;
      element.dataset.editable = '';
      if (!element.matches('a, button, select')) element.tabIndex = 0;
    });
    history.replaceState(null, '', `${window.location.pathname}?edit=1${window.location.hash}`);
  };

  // While editing, clicks choose an item instead of following links or submitting forms.
  document.addEventListener('click', event => {
    if (!editing || panel.contains(event.target) || event.target.closest('[data-carousel-prev], [data-carousel-next]')) return;
    event.preventDefault();
    event.stopPropagation();
    const element = event.target.closest('[data-editable]');
    if (element) showFields(element);
  }, true);
  document.addEventListener('mousedown', event => {
    if (editing && !panel.contains(event.target) && event.target.closest('select')) event.preventDefault();
  }, true);
  document.addEventListener('keydown', event => {
    if (!editing || !['Enter', ' '].includes(event.key) || panel.contains(event.target)) return;
    if (!event.target.matches('[data-editable]:not(a, button)')) return;
    event.preventDefault();
    showFields(event.target);
  }, true);
  window.addEventListener('beforeunload', event => { if (dirty) event.preventDefault(); });

  // Saves everything, or puts every collection back as it was.
  const saveAll = entries => {
    const previous = entries.map(([key]) => [key, localStorage.getItem(key)]);
    try {
      entries.forEach(([key, value]) => write(key, value));
    } catch (error) {
      previous.forEach(([key]) => localStorage.removeItem(key));
      previous.forEach(([key, value]) => { if (value !== null) localStorage.setItem(key, value); });
      throw error;
    }
  };

  openButton.addEventListener('click', event => {
    event.stopPropagation();
    startEditing();
  });
  panel.addEventListener('submit', event => {
    event.preventDefault();
    if (!dirty || uploads || !panel.reportValidity()) return;
    const entries = [[shared.key, shared.draft], [page.key, page.draft]];
    const changes = Array.from(allFields).filter(field => field.kind === 'project' && isChanged(field));
    if (changes.length) {
      const updated = projects.map(project => ({ ...project }));
      changes.forEach(field => { updated[field.index][field.property] = valueOf(field); });
      const error = projectError(updated);
      if (error) { status.textContent = error; return; }
      const renames = new Map(projects.map((project, index) => [project.name, updated[index].name])
        .filter(([before, after]) => before !== after));
      entries.push(['projects', updated]);
      if (renames.size) ['tasks', 'records', 'inquiries'].forEach(key => entries.push([key, renameProjects(read(key, []), renames)]));
    }
    try {
      saveAll(entries);
    } catch {
      status.textContent = 'Not saved: this browser is out of storage space. Restore some uploaded pictures, or use picture addresses instead.';
      return;
    }
    dirty = false;
    sessionStorage.setItem('pageEditorSaved', 'true');
    window.location.reload();
  });
  discardButton.addEventListener('click', () => {
    if (!confirm('Discard all unsaved changes on this page?')) return;
    dirty = false;
    window.location.reload();
  });
  panel.querySelector('[data-exit]').addEventListener('click', () => { window.location.href = path; });

  if (new URLSearchParams(window.location.search).has('edit')) startEditing();
  if (sessionStorage.getItem('pageEditorSaved')) {
    sessionStorage.removeItem('pageEditorSaved');
    status.textContent = 'Changes saved in this browser.';
  }
})();

if (typeof module !== 'undefined') module.exports = { isSafeImage, isSafeLink, projectError, renameProjects };
