const collections = {
  inquiries,
  users: read('users', []),
  projects,
  tasks,
  records,
  businesses: read('businesses', [])
};

const recordLabel = key => key.replace(/([A-Z])/g, ' $1').replace(/^./, char => char.toUpperCase());
const recordTitle = (key, item) => {
  if (typeof item === 'string') return item;
  if (key === 'users') return `${item.email} · ${item.role}`;
  if (key === 'records') return `${item.project || item.business || 'Field record'} · ${item.status || 'Pending'}`;
  return item.name || item.project || 'Record';
};

document.querySelectorAll('[data-collection]').forEach(container => {
  const key = container.dataset.collection;
  container.innerHTML = collections[key].map((item, index) => `
    <article class="card list-card">
      <h3>${escapeHtml(recordTitle(key, item))}</h3>
      ${typeof item === 'string' ? '' : Object.entries(item).map(([field, value]) => {
        const text = typeof value === 'object' ? JSON.stringify(value) : String(value);
        return `<p class="preserve-lines"><strong>${escapeHtml(recordLabel(field))}:</strong> ${escapeHtml(text)}</p>`;
      }).join('')}
      <div class="actions">
        <button type="button" class="button-small" data-record-edit="${key}" data-record-index="${index}">Edit</button>
        <button type="button" class="button-small button-light" data-record-delete="${key}" data-record-index="${index}">Delete</button>
        ${key === 'users' && item.role !== 'admin' ? `<button type="button" class="button-small" data-record-promote="${key}" data-record-index="${index}">Promote to admin</button>` : ''}
      </div>
      <div data-record-editor></div>
    </article>`).join('') || '<p>No records on this device.</p>';
});

document.addEventListener('click', event => {
  const button = event.target.closest('[data-record-edit], [data-record-delete], [data-record-promote]');
  if (!button) return;
  const key = button.dataset.recordEdit || button.dataset.recordDelete || button.dataset.recordPromote;
  const index = Number(button.dataset.recordIndex);
  const collection = collections[key];
  const item = collection[index];
  if (item === undefined) { alert('This record no longer exists. Reload the page.'); return; }
  if (button.dataset.recordDelete) {
    if (!confirm('Delete this local record? Related records will not be deleted.')) return;
    const updated = collection.filter((_, itemIndex) => itemIndex !== index);
    try { write(key, updated); }
    catch { alert('Unable to delete this record on this device.'); return; }
    window.location.reload();
    return;
  }
  if (button.dataset.recordPromote) {
    if (!confirm(`Promote ${item.email} to demo admin? This does not provide real authentication.`)) return;
    const updated = collection.slice();
    updated[index] = { ...item, role: 'admin' };
    try { write(key, updated); }
    catch { alert('Unable to promote this user on this device.'); return; }
    window.location.reload();
    return;
  }
  const editor = button.closest('.list-card').querySelector('[data-record-editor]');
  const fields = typeof item === 'string' ? { name: item } :
    key === 'inquiries' ? { status: 'Pending', adminMessage: '', ...item } : item;
  editor.innerHTML = `<form class="form-card record-editor">
    ${Object.entries(fields).map(([field, value]) => {
      const label = escapeHtml(recordLabel(field));
      if (key === 'users' && field === 'role') {
        return `<label>${label}<select name="${escapeHtml(field)}"><option value="user" ${value === 'user' ? 'selected' : ''}>User</option><option value="admin" ${value === 'admin' ? 'selected' : ''}>Admin</option></select></label>`;
      }
      if (typeof value === 'boolean') {
        return `<label class="checkbox-label"><input type="checkbox" name="${escapeHtml(field)}" ${value ? 'checked' : ''}> ${label}</label>`;
      }
      const json = value === null || typeof value === 'object';
      const text = json ? JSON.stringify(value, null, 2) : String(value);
      return `<label>${label}${json ? ' (JSON)' : ''}<textarea name="${escapeHtml(field)}">${escapeHtml(text)}</textarea></label>`;
    }).join('')}
    <div class="actions"><button type="submit">Save changes</button><button type="button" class="button-light" data-record-cancel>Cancel</button></div>
  </form>`;
  const form = editor.querySelector('form');
  form.querySelector('[data-record-cancel]').addEventListener('click', () => { editor.innerHTML = ''; });
  form.addEventListener('submit', submitEvent => {
    submitEvent.preventDefault();
    const updated = {};
    for (const [field, value] of Object.entries(fields)) {
      const input = form.elements.namedItem(field);
      if (typeof value === 'boolean') updated[field] = input.checked;
      else if (typeof value === 'number') {
        if (!input.value.trim() || !Number.isFinite(Number(input.value))) { alert(`Enter a valid number for ${recordLabel(field)}.`); return; }
        updated[field] = Number(input.value);
      } else if (value === null || typeof value === 'object') {
        let parsed;
        try { parsed = JSON.parse(input.value); }
        catch { alert(`Enter valid JSON for ${recordLabel(field)}.`); return; }
        if ((Array.isArray(value) && !Array.isArray(parsed)) ||
            (value !== null && !Array.isArray(value) && (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)))) {
          alert(`Keep the original data type for ${recordLabel(field)}.`); return;
        }
        updated[field] = parsed;
      } else updated[field] = input.value;
    }
    if (key === 'users') {
      updated.email = updated.email.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+$/.test(updated.email)) { alert('Enter a valid email address.'); return; }
      if (collection.some((user, i) => i !== index && user.email.toLowerCase() === updated.email)) { alert('That demo user already exists.'); return; }
      if (updated.email !== item.email.toLowerCase() && inquiries.some(inquiry => String(inquiry.email || '').trim().toLowerCase() === item.email.toLowerCase())) {
        alert('Cannot change a demo email while it is linked to inquiries.'); return;
      }
    }
    if (key === 'projects') {
      updated.name = updated.name.trim();
      if (!updated.name || !updated.desc.trim()) { alert('Project name and description are required.'); return; }
      if (!pillars.includes(updated.pillar)) { alert('Use a valid project pillar.'); return; }
      if (collection.some((project, i) => i !== index && project.name.toLowerCase() === updated.name.toLowerCase())) { alert('That project name already exists.'); return; }
      if (updated.name !== item.name && [tasks, records, inquiries].some(list => list.some(entry => entry.project === item.name))) {
        alert('This project has linked records. Rename it on the project board to update those references.'); return;
      }
    }
    if (key === 'businesses') {
      updated.name = updated.name.trim();
      if (!updated.name) { alert('Enter a business name.'); return; }
      if (collection.some((name, i) => i !== index && name.toLowerCase() === updated.name.toLowerCase())) { alert('That business already exists.'); return; }
      if (updated.name !== item && records.some(record => record.business === item)) {
        alert('Cannot rename a business while field records reference it.'); return;
      }
    }
    if (key === 'inquiries' && !/^[^\s@]+@[^\s@]+$/.test(String(updated.email || '').trim())) {
      alert('Enter a valid inquiry email address.'); return;
    }
    if (['inquiries', 'records'].includes(key) && updated.status && !['Pending', 'Approved', 'Rejected'].includes(updated.status)) {
      alert('Status must be Pending, Approved, or Rejected.'); return;
    }
    if (key === 'inquiries' && ['pillars', 'support'].some(field => updated[field] && (!Array.isArray(updated[field]) || updated[field].some(value => typeof value !== 'string')))) {
      alert('Pillars and support must be JSON arrays of text values.'); return;
    }
    if (key === 'records' && updated.metrics) {
      if (!Array.isArray(updated.metrics) || updated.metrics.some(metric =>
        !metric || typeof metric.name !== 'string' || typeof metric.value !== 'number' || !Number.isFinite(metric.value) || metric.value < 0)) {
        alert('Metrics must contain names and non-negative numeric values.'); return;
      }
      const peopleMetric = updated.metrics.find(metric => metric.name === 'People served');
      if (peopleMetric && Number(updated.people) !== peopleMetric.value) {
        alert('People served must match the value in Metrics.'); return;
      }
    }
    const next = collection.slice();
    next[index] = typeof item === 'string' ? updated.name : updated;
    try { write(key, next); }
    catch { alert('Unable to save this record on this device.'); return; }
    window.location.reload();
  });
});
