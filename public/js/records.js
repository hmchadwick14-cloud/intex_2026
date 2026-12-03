// Implements the browser-side records interactions.

const collections = {
  users: read('users', []),
  businesses: read('businesses', [])
};

// Record helpers provide consistent labels and request handling for admin collections.
const recordLabel = key => key.replace(/([A-Z])/g, ' $1').replace(/^./, char => char.toUpperCase());
const currentUserId = document.body.dataset.currentUserId;
const adminAction = async (url, method) => {
  const token = document.querySelector('meta[name="csrf-token"]')?.content || '';
  const response = await fetch(url, { method, headers: { 'X-CSRF-Token': token } });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || result.message || `Request failed (${response.status}).`);
  return result;
};
const recordTitle = (key, item) => {
  if (typeof item === 'string') return item;
  if (key === 'users') return `${item.email} — ${item.role}`;
  return item.name || 'Record';
};

async function renderCollections() {
  let usersLoadFailed = false;
  const usersPanel = document.querySelector('[data-collection="users"]');
  if (usersPanel) {
    try {
      const response = await fetch('/api/admin/users');
      if (!response.ok) throw new Error('Unable to load users');
      collections.users = (await response.json()).users;
    } catch {
      usersLoadFailed = true;
      usersPanel.innerHTML = '<p role="alert">Could not load users from the database. Check the server connection and refresh.</p>';
    }
  }
  document.querySelectorAll('[data-collection-export]').forEach(button => {
    const key = button.dataset.collectionExport;
    button.disabled = collections[key].length === 0;
    button.addEventListener('click', () => downloadCsv(recordsToCsv(collections[key]), `${key}.csv`));
  });
  document.querySelectorAll('[data-collection]').forEach(container => {
    const key = container.dataset.collection;
    if (key === 'users' && usersLoadFailed) return;
    if (key === 'users' && !collections.users.length) { container.innerHTML = '<p>No user accounts found in the database.</p>'; return; }
    container.innerHTML = collections[key].map((item, index) => {
      const fieldsHtml = typeof item === 'string' ? '' : Object.entries(item).map(([field, value]) => {
        const user = key === 'businesses' && field === 'attachedUserEmail' && collections.users.find(entry => entry.email === value);
        const text = user ? demoUserLabel(user) : typeof value === 'object' ? JSON.stringify(value) : String(value);
        const label = field === 'attachedUserEmail' ? 'Attached user' : recordLabel(field);
        return `<p class="preserve-lines"><strong>${escapeHtml(label)}:</strong> ${escapeHtml(text)}</p>`;
      }).join('');
      return `
    <article class="card list-card">
      <h3>${escapeHtml(recordTitle(key, item))}</h3>
      ${key === 'users' ? `<details class="admin-card-details"><summary>Show details</summary>${fieldsHtml}</details>` : fieldsHtml}
      <div class="actions">
        ${key === 'users' ? `${item.role === 'admin' ? '<span class="status-tag">Admin</span>' : `<button type="button" class="button-small" data-record-promote="users" data-record-index="${index}">${item.role === 'field worker' ? 'Make admin' : 'Promote to admin'}</button>`}
        ${item.role === 'field worker' ? '<span class="status-tag">Field worker</span>' : `<button type="button" class="button-small" data-record-promote-field-worker data-record-index="${index}">${item.role === 'admin' ? 'Make field worker' : 'Promote to field worker'}</button>`}
        ${Number(item.id) !== Number(currentUserId) ? `<button type="button" class="button-small button-danger" data-record-delete="users" data-record-index="${index}">Delete account</button>` : '<span class="muted">Current account</span>'}` :
        `<button type="button" class="button-small" data-record-edit="${key}" data-record-index="${index}">Edit</button>
        <button type="button" class="button-small button-light" data-record-delete="${key}" data-record-index="${index}">Delete</button>`}
      </div>
      <div data-record-editor></div>
    </article>`;
    }).join('') || '<p>No records on this device.</p>';
  });
}
renderCollections();

document.addEventListener('click', async event => {
  const button = event.target.closest('[data-record-edit], [data-record-delete], [data-record-promote], [data-record-promote-field-worker]');
  if (!button) return;
  const key = button.dataset.recordEdit || button.dataset.recordDelete || button.dataset.recordPromote || (button.dataset.recordPromoteFieldWorker !== undefined ? 'users' : '');
  const index = Number(button.dataset.recordIndex);
  const collection = collections[key];
  const item = collection[index];
  if (item === undefined) { alert('This record no longer exists. Reload the page.'); return; }
  if (key === 'users' && button.dataset.recordPromote) {
    if (!confirm(`Make ${item.email} an administrator? They will receive admin access the next time the page loads.`)) return;
    button.disabled = true;
    try {
      await adminAction(`/api/admin/users/${item.id}/promote`, 'POST');
      window.location.reload();
    } catch (error) { button.disabled = false; alert(error.message); }
    return;
  }
  if (key === 'users' && button.dataset.recordPromoteFieldWorker !== undefined) {
    if (!confirm(`Promote ${item.email} to field worker? They will be able to sign in to the field worker application.`)) return;
    button.disabled = true;
    try {
      await adminAction(`/api/admin/users/${item.id}/promote-to-field-worker`, 'POST');
      window.location.reload();
    } catch (error) { button.disabled = false; alert(error.message); }
    return;
  }
  if (key === 'users' && button.dataset.recordDelete) {
    if (!confirm(`Permanently delete the account for ${item.email}? This cannot be undone.`)) return;
    button.disabled = true;
    try {
      await adminAction(`/api/admin/users/${item.id}`, 'DELETE');
      window.location.reload();
    } catch (error) { button.disabled = false; alert(error.message); }
    return;
  }
  if (button.dataset.recordDelete) {
    if (!confirm('Delete this local record? Related records will not be deleted.')) return;
    const current = key === 'inquiries' ? read('inquiries', []) : collection;
    if (key === 'inquiries' && JSON.stringify(current[index]) !== JSON.stringify(item)) {
      alert('The inquiry changed on this device. Reload the page before deleting.'); return;
    }
    const updated = current.filter((_, itemIndex) => itemIndex !== index);
    try { write(key, updated); }
    catch { alert('Unable to delete this record on this device.'); return; }
    window.location.reload();
    return;
  }
  if (button.dataset.recordPromote) {
    if (!confirm(`Promote ${item.email} to admin?`)) return;
    const updated = collection.slice();
    updated[index] = { ...item, role: 'admin' };
    try { write(key, updated); }
    catch { alert('Unable to promote this user on this device.'); return; }
    window.location.reload();
    return;
  }
  const editor = button.closest('.list-card').querySelector('[data-record-editor]');
  const fields = key === 'businesses' ? { name: businessName(item), description: '', relationship: '', attachedUserEmail: '', ...(typeof item === 'string' ? {} : item) } :
    typeof item === 'string' ? { name: item } :
    key === 'users' ? { firstName: '', lastName: '', ...item } :
    key === 'inquiries' ? Object.fromEntries(Object.entries({ status: 'Pending', adminMessage: '', ...item })
      .filter(([field]) => !['submittedAt', 'workflowStatus', 'ownerEmail', 'ownerName', 'responded', 'staffNotes', 'additionalContacts', 'projectUpdates', 'projectFollowups'].includes(field))) : item;
  editor.innerHTML = `<form class="form-card record-editor">
    ${Object.entries(fields).map(([field, value]) => {
      const label = escapeHtml(recordLabel(field));
      if (key === 'users' && field === 'role') {
        return `<label>${label}<select name="${escapeHtml(field)}"><option value="user" ${value === 'user' ? 'selected' : ''}>User</option><option value="admin" ${value === 'admin' ? 'selected' : ''}>Admin</option></select></label>`;
      }
      if (key === 'businesses' && field === 'relationship') {
        return `<label>${label}<select name="relationship">${['', 'Partner', 'Field worker'].map(type => `<option value="${type}" ${type === value ? 'selected' : ''}>${type || 'None'}</option>`).join('')}</select></label>`;
      }
      if (key === 'businesses' && field === 'attachedUserEmail') {
        const users = collections.users;
        const unavailable = value && !users.some(user => user.email === value);
        return `<label>Attached user<select name="attachedUserEmail"><option value="">None</option>${unavailable ? `<option value="${escapeHtml(value)}" selected>${escapeHtml(value)} (unavailable)</option>` : ''}${users.map(user => `<option value="${escapeHtml(user.email)}" ${user.email === value ? 'selected' : ''}>${escapeHtml(demoUserLabel(user))}</option>`).join('')}</select></label>`;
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
      updated.firstName = updated.firstName.trim();
      updated.lastName = updated.lastName.trim();
      if (Boolean(updated.firstName) !== Boolean(updated.lastName)) { alert('Enter both a first and last name, or leave both blank.'); return; }
      updated.email = updated.email.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+$/.test(updated.email)) { alert('Enter a valid email address.'); return; }
      if (collection.some((user, i) => i !== index && user.email.toLowerCase() === updated.email)) { alert('That user already exists.'); return; }
      if (updated.email !== item.email.toLowerCase() && inquiries.some(inquiry => String(inquiry.email || '').trim().toLowerCase() === item.email.toLowerCase())) {
        alert('Cannot change an email while it is linked to inquiries.'); return;
      }
      if (updated.email !== item.email.toLowerCase() && collections.businesses.some(business => typeof business !== 'string' && business.attachedUserEmail === item.email)) {
        alert('Cannot change an email while it is attached to a business.'); return;
      }
    }
    if (key === 'fieldProjects' || key === 'universityProjects') {
      updated.name = updated.name.trim();
      if (!updated.name || !updated.desc.trim()) { alert('Project name and description are required.'); return; }
      if (!pillars.includes(updated.pillar)) { alert('Use a valid project pillar.'); return; }
      if (collection.some((project, i) => i !== index && project.name.toLowerCase() === updated.name.toLowerCase())) { alert('That project name already exists.'); return; }
      updated.id = item.id;
    }
    if (key === 'businesses') {
      updated.name = updated.name.trim();
      if (!updated.name) { alert('Enter a business name.'); return; }
      if (collection.some((business, i) => i !== index && businessName(business).toLowerCase() === updated.name.toLowerCase())) { alert('That business already exists.'); return; }
      if (updated.name !== businessName(item) && records.some(record => record.business === businessName(item))) {
        alert('Cannot rename a business while field records reference it.'); return;
      }
      if (!['', 'Partner', 'Field worker'].includes(updated.relationship)) { alert('Choose a valid attachment type.'); return; }
      if (Boolean(updated.relationship) !== Boolean(updated.attachedUserEmail)) { alert('Choose both an attachment type and a user, or neither.'); return; }
      if (updated.attachedUserEmail && !collections.users.some(user => user.email === updated.attachedUserEmail) && updated.attachedUserEmail !== item.attachedUserEmail) {
        alert('Select an existing user for the attachment.'); return;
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
    next[index] = key === 'businesses' && typeof item === 'string' ? updated :
      typeof item === 'string' ? updated.name : { ...item, ...updated };
    if (key === 'inquiries') {
      if (!saveInquiryChanges([{ index, updated: next[index] }])) return;
      window.location.reload();
      return;
    }
    try { write(key, next); }
    catch { alert('Unable to save this record on this device.'); return; }
    window.location.reload();
  });
});
