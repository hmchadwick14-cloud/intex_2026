// Implements the browser-side admin field reports interactions.

//This gets the elemets for the field reports pop up on the admin page
(() => {
  const form = document.querySelector('[data-field-project-create]');
  const status = form?.querySelector('[data-field-project-status]');
  const pageNotice = document.querySelector('[data-field-project-notice]');
  const projectDialog = document.getElementById('field-project-dialog');
  const projectEditDialog = document.getElementById('field-project-edit-dialog');
  const projectEditForm = document.querySelector('[data-field-project-edit]');
  const taskEditDialog = document.getElementById('field-task-edit-dialog');
  const taskEditForm = document.querySelector('[data-field-task-edit]');
  const assignmentDialog = document.getElementById('field-assignment-dialog');
  const assignmentForm = document.querySelector('[data-field-assignment-form]');
  let currentWorkers = [];
  document.querySelector('[data-open-field-project-dialog]')?.addEventListener('click', () => projectDialog?.showModal());
  document.querySelector('[data-close-field-project-dialog]')?.addEventListener('click', () => projectDialog?.close());
  projectDialog?.addEventListener('click', event => { if (event.target === projectDialog) projectDialog.close(); });
  const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
  const csrf = () => document.querySelector('meta[name="csrf-token"]')?.content || '';
  const request = async (url, method = 'GET', body) => {
    const response = await fetch(url, { method, headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(method !== 'GET' ? { 'X-CSRF-Token': csrf() } : {})
    }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || data.message || `Request failed (${response.status}).`);
    return data;
  };
  //this filters the cards based on the input from the admin
  const filterCards = (inputSelector, listSelector) => {
    const input = document.querySelector(inputSelector), list = document.querySelector(listSelector);
    if (!input || !list) return;
    if (!input.dataset.bound) {
      input.dataset.bound = 'true';
      input.addEventListener('input', () => {
        const query = input.value.trim().toLowerCase();
        list.querySelectorAll('[data-search-card]').forEach(card => { card.hidden = !card.textContent.toLowerCase().includes(query); });
      });
    }
    input.dispatchEvent(new Event('input'));
  };
  const consentLabel = consent => {
    const flags = [];
    if (consent.isChild) flags.push(consent.guardian ? 'guardian consent recorded' : 'guardian consent missing');
    if (consent.publicationAllowed === true) flags.push('publication allowed');
    if (consent.publicationAllowed === false) flags.push('not approved for publication');
    if (consent.withdrawn) flags.push('withdrawn');
    return `${consent.obtained ? 'consent obtained' : 'consent not confirmed'}${flags.length ? ` · ${flags.join(' · ')}` : ''}`;
  };
  //this renders the field projects for the admin page
  const render = async () => {
    const data = await request('/api/admin/field-reports');
    currentWorkers = data.workers;
    if (form) {
      form.elements.pillarId.innerHTML = '<option value="">Choose a pillar</option>' + data.pillars.map(pillar =>
        `<option value="${escape(pillar.id)}">${escape(pillar.name)}</option>`).join('');
      form.elements.workerId.innerHTML = '<option value="">Assign later with a report request</option>' + data.workers.map(worker =>
        `<option value="${escape(worker.id)}">${escape(`${worker.firstName} ${worker.lastName}`.trim())}</option>`).join('');
    }
    
    const projectList = document.querySelector('[data-field-project-list]');
    if (projectList) projectList.innerHTML = data.projects.map(project => `
      <article class="card list-card" data-search-card>
        <div class="admin-card-header"><h3>${escape(project.name)}</h3><span class="status-tag status-${escape(project.status)}">${escape(project.status)}</span></div>
        <p><strong>Pillar:</strong> ${escape(project.pillar)} · <strong>Reports:</strong> ${project.taskCount} assigned · ${project.submissionCount} submitted</p>
        <p>${escape(project.description)}</p>
        <p><strong>Assigned field workers:</strong> ${escape(project.workers.join(', ') || 'None')}</p>
        <div class="actions"><button type="button" class="button-small" data-edit-field-project="${escape(project.id)}" data-project-name="${escape(project.name)}" data-project-description="${escape(project.description)}" data-project-pillar="${escape(project.pillarId)}" data-project-status="${escape(project.status)}">Edit project</button></div>
      </article>`).join('') || '<p>No field projects yet. Create one above.</p>';
    if (projectEditForm) projectEditForm.elements.pillarId.innerHTML = data.pillars.map(pillar =>
      `<option value="${escape(pillar.id)}">${escape(pillar.name)}</option>`).join('');
    const taskList = document.querySelector('[data-field-task-list]');
    if (taskList) taskList.innerHTML = data.tasks.map(task => `
      <article class="card list-card" data-search-card>
        <h3>${escape(task.name)}</h3>
        <p><strong>Project:</strong> ${escape(task.projectName)} · <strong>Due:</strong> ${escape(String(task.dueDate).slice(0, 10))}</p>
        <p><strong>Assigned to:</strong> ${escape(task.worker || 'Unassigned')} · <strong>Status:</strong> ${escape(task.status)}</p>
        <details><summary>Instructions (${task.items.length})</summary>${task.items.length ? `<ul>${task.items.map(item => `<li>${item.complete ? 'Complete: ' : ''}${escape(item.text)}</li>`).join('')}</ul>` : '<p>No instructions attached.</p>'}</details>
              
        <div class="actions"><button type="button" class="button-small" data-edit-field-task="${escape(task.id)}" data-task-name="${escape(task.name)}" data-task-due="${escape(String(task.dueDate).slice(0, 10))}">Edit report</button>
          <button type="button" class="button-small button-light" data-assign-field-report="${escape(task.id)}" data-worker-id="${escape(task.workerId || '')}" data-report-name="${escape(task.name)}">Assign report</button></div>
      </article>`).join('') || '<p>No field reports assigned yet.</p>';
    
    // this gets the field report entries from the field app and renders them on the admin page
      const entryList = document.querySelector('[data-field-entry-list]');
    if (entryList) entryList.innerHTML = data.entries.map(entry => {
      const metrics = entry.metrics.length ? `<dl>${entry.metrics.map(metric => `<dt>${escape(metric.name)}</dt><dd>${escape(metric.value)} ${escape(metric.unit || metric.currency || '')}</dd>`).join('')}</dl>` : '<p>No impact metrics recorded.</p>';
      const location = [entry.community, entry.province, entry.island].filter(Boolean).join(', ') ||
        (entry.latitude != null && entry.longitude != null ? `${entry.latitude}, ${entry.longitude}` : 'Not recorded');
      const photos = entry.photos.length ? entry.photos.map(photo => `
        <article class="field-report-photo"><h4>Photo</h4>${photo.imageUrl ? `<img src="${escape(photo.imageUrl)}" alt="${escape(photo.altText || 'Field report photo')}">` : '<p>Photo data is stored outside the available website schema.</p>'}
          <p>${escape(photo.altText || 'No photo description')}</p>
          ${photo.consents.length ? `<ul>${photo.consents.map(consent => `<li>${escape(consent.person)}: ${escape(consentLabel(consent))}</li>`).join('')}</ul>` : '<p>No photo consent details available.</p>'}
        </article>`).join('') : '<p>No photos attached.</p>';
      const storyConsents = entry.storyConsents.length ? `<h4>Story consent</h4><ul>${entry.storyConsents.map(consent => `<li>${escape(consent.person)}: ${escape(consentLabel(consent))}</li>`).join('')}</ul>` : '';
      const reviewControls = entry.status === 'approved' ? '<p class="success-notice">Approved. This does not make the report public.</p>' : `
        <form class="field-report-review" data-review-entry="${escape(entry.id)}">
          <label>Reviewer feedback<textarea name="feedback" maxlength="5000" rows="2">${escape(entry.feedback || '')}</textarea></label>
          <div class="actions"><button type="submit" name="status" value="approved" ${!entry.uploadComplete ? 'disabled title="Waiting for photos to finish uploading"' : ''}>Approve report</button>
          <button type="submit" class="button-light" name="status" value="rejected">Request changes</button></div>
          ${!entry.uploadComplete ? '<p class="muted">Approval is disabled until the Field App finishes uploading this report’s photos.</p>' : ''}
          <p role="status"></p>
        </form>`;
      return `<article class="card list-card field-submission" data-search-card>
        <div class="admin-card-header"><h3>${escape(entry.title || entry.projectName)}</h3><span class="status-tag">${escape(entry.status)}${!entry.uploadComplete ? ' · photos pending' : ''}</span></div>
        <p><strong>Project:</strong> ${escape(entry.projectName)} · <strong>Submitted by:</strong> ${escape(entry.reporter)}</p>
        <p><strong>Entry type:</strong> ${escape(entry.type)} · <strong>Activity date:</strong> ${escape(String(entry.date).slice(0, 10))} · <strong>Location:</strong> ${escape(location)}</p>
        <p><strong>Submitted:</strong> ${escape(entry.submittedAt ? new Date(entry.submittedAt).toLocaleString() : 'Unknown')}${entry.assignment ? ` · <strong>Assignment:</strong> ${escape(entry.assignment)}` : ''}</p>
        <details><summary>Report details</summary>
          ${entry.description ? `<h4>Activity description</h4><p class="preserve-lines">${escape(entry.description)}</p>` : ''}
          ${entry.note ? `<h4>Additional notes</h4><p class="preserve-lines">${escape(entry.note)}</p>` : ''}
          <h4>Metrics</h4>${metrics}
          ${entry.storyConsents.length ? storyConsents : ''}
          <h4>Photos and consent</h4><div class="field-report-photos">${photos}</div>
          <p><strong>Public status:</strong> ${entry.isPublic ? 'Published' : 'Not public'}</p>
        </details>
        ${entry.feedback ? `<p><strong>Previous feedback:</strong> ${escape(entry.feedback)}</p>` : ''}
        ${reviewControls}
      </article>`;
    }).join('') || '<p>No field worker submissions yet. Confirm the Field App has synchronized its reports.</p>';
    filterCards('[data-field-project-filter]', '[data-field-project-list]');
    filterCards('[data-field-task-filter]', '[data-field-task-list]');
    filterCards('[data-field-entry-filter]', '[data-field-entry-list]');
  };
  render().catch(error => {
    if (status) status.textContent = error.message;
    for (const selector of ['[data-field-project-list]', '[data-field-task-list]', '[data-field-entry-list]']) {
      const target = document.querySelector(selector);
      if (target) target.innerHTML = `<p role="alert">${escape(error.message)}</p>`;
    }
  });
  document.querySelector('[data-close-field-project-edit]')?.addEventListener('click', () => projectEditDialog?.close());
  document.querySelector('[data-close-field-task-edit]')?.addEventListener('click', () => taskEditDialog?.close());
  projectEditDialog?.addEventListener('click', event => { if (event.target === projectEditDialog) projectEditDialog.close(); });
  taskEditDialog?.addEventListener('click', event => { if (event.target === taskEditDialog) taskEditDialog.close(); });
  // Field report controls gather and submit updates from the administrative interface.
  document.addEventListener('click', event => {
    const button = event.target.closest('[data-edit-field-project]');
    if (!button || !projectEditForm) return;
    projectEditForm.elements.projectId.value = button.dataset.editFieldProject;
    projectEditForm.elements.name.value = button.dataset.projectName;
    projectEditForm.elements.description.value = button.dataset.projectDescription;
    projectEditForm.elements.pillarId.value = button.dataset.projectPillar;
    projectEditForm.elements.status.value = button.dataset.projectStatus;
    projectEditForm.querySelector('[data-field-project-edit-status]').textContent = '';
    projectEditDialog?.showModal();
  });
  document.addEventListener('click', event => {
    const button = event.target.closest('[data-edit-field-task]');
    if (!button || !taskEditForm) return;
    taskEditForm.elements.taskId.value = button.dataset.editFieldTask;
    taskEditForm.elements.name.value = button.dataset.taskName;
    taskEditForm.elements.dueDate.value = button.dataset.taskDue;
    taskEditForm.querySelector('[data-field-task-edit-status]').textContent = '';
    taskEditDialog?.showModal();
  });
  projectEditForm?.addEventListener('submit', async event => {
    event.preventDefault();
    const message = projectEditForm.querySelector('[data-field-project-edit-status]');
    message.textContent = 'Saving project…';
    try {
      await request(`/api/admin/field-projects/${projectEditForm.elements.projectId.value}`, 'PATCH', {
        name: projectEditForm.elements.name.value, description: projectEditForm.elements.description.value,
        pillarId: projectEditForm.elements.pillarId.value, status: projectEditForm.elements.status.value
      });
      projectEditDialog?.close();
      await render();
    } catch (error) { message.textContent = error.message; }
  });
  taskEditForm?.addEventListener('submit', async event => {
    event.preventDefault();
    const message = taskEditForm.querySelector('[data-field-task-edit-status]');
    message.textContent = 'Saving report…';
    //this will assign a report to a field worker
    try {
      await request(`/api/admin/field-reports/tasks/${taskEditForm.elements.taskId.value}`, 'PATCH', {
        name: taskEditForm.elements.name.value, dueDate: taskEditForm.elements.dueDate.value
      });
      taskEditDialog?.close();
      await render();
    } catch (error) { message.textContent = error.message; }
  });
  document.querySelector('[data-close-field-assignment]')?.addEventListener('click', () => assignmentDialog?.close());
  assignmentDialog?.addEventListener('click', event => { if (event.target === assignmentDialog) assignmentDialog.close(); });
  document.addEventListener('click', event => {
    const button = event.target.closest('[data-assign-field-report]');
    if (!button || !assignmentForm) return;
    assignmentForm.elements.taskId.value = button.dataset.assignFieldReport;
    assignmentForm.elements.workerId.innerHTML = '<option value="">Choose a field worker</option>' + currentWorkers.map(worker =>
      `<option value="${escape(worker.id)}" ${String(worker.id) === button.dataset.workerId ? 'selected' : ''}>${escape(`${worker.firstName} ${worker.lastName}`.trim())}</option>`).join('');
    assignmentForm.querySelector('[data-field-assignment-name]').textContent = button.dataset.reportName;
    assignmentForm.querySelector('[data-field-assignment-status]').textContent = '';
    assignmentDialog?.showModal();
  });
  const saveAssignment = async workerId => {
    const status = assignmentForm.querySelector('[data-field-assignment-status]');
    const buttons = assignmentForm.querySelectorAll('button');
    buttons.forEach(button => { button.disabled = true; });
    status.textContent = 'Saving assignment…';
    try {
      await request(`/api/admin/field-reports/tasks/${assignmentForm.elements.taskId.value}/assignment`, 'PATCH', { workerId });
      assignmentDialog?.close();
      await render();
    } catch (error) {
      status.textContent = error.message;
      buttons.forEach(button => { button.disabled = false; });
    }
  };
  //this will submit the form to assign a field report to a worker
  assignmentForm?.addEventListener('submit', event => {
    event.preventDefault();
    if (assignmentForm.reportValidity()) saveAssignment(assignmentForm.elements.workerId.value);
  });
  assignmentForm?.querySelector('[data-unassign-field-report]')?.addEventListener('click', () => saveAssignment(null));
  form?.addEventListener('submit', async event => {
    event.preventDefault();
    status.textContent = 'Creating field project…';
    const values = { name: form.elements.name.value, pillarId: form.elements.pillarId.value,
      description: form.elements.description.value, workerId: form.elements.workerId.value };
    try {
      await request('/api/admin/field-projects', 'POST', values);
      form.reset();
      status.textContent = 'Field project created and available to the assigned worker.';
      if (pageNotice) pageNotice.textContent = status.textContent;
      projectDialog?.close();
      await render();
    } catch (error) { status.textContent = error.message; }
  });
  document.addEventListener('submit', async event => {
    const form = event.target.closest('[data-review-entry]');
    if (!form) return;
    event.preventDefault();
    const submitter = event.submitter;
    const statusMessage = form.querySelector('[role="status"]');
    const buttons = form.querySelectorAll('button');
    buttons.forEach(button => { button.disabled = true; });
    try {
      await request(`/api/admin/field-reports/entries/${form.dataset.reviewEntry}/review`, 'PATCH', {
        status: submitter.value, feedback: form.elements.feedback.value
      });
      await render();
    } catch (error) {
      statusMessage.textContent = error.message;
      buttons.forEach(button => { button.disabled = false; });
    }
  });
})();
