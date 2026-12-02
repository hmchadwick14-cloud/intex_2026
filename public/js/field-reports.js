(() => {
  const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
  const form = document.querySelector('[data-field-report-request]');
  const status = form && form.querySelector('[data-field-report-request-status]');
  const render = async () => {
    const response = await fetch('/api/admin/field-reports');
    if (!response.ok) throw new Error('Could not load field report data. Check the server connection and refresh.');
    const { projects, workers, tasks, entries } = await response.json();
    if (form) {
      form.elements.projectId.innerHTML = '<option value="">Choose a project</option>' + projects.map(project =>
        `<option value="${escape(project.id)}">${escape(project.name)}</option>`).join('');
      form.elements.workerId.innerHTML = '<option value="">Unassigned</option>' + workers.map(worker =>
        `<option value="${escape(worker.id)}">${escape(`${worker.firstName} ${worker.lastName}`.trim())} · ${escape(worker.role)}</option>`).join('');
    }
    const projectList = document.querySelector('[data-field-report-projects]');
    if (projectList) projectList.innerHTML = projects.map(project =>
      `<article class="card list-card"><h4>${escape(project.name)}</h4><p><strong>Pillar:</strong> ${escape(project.pillar)}</p><p>${escape(project.description)}</p></article>`).join('') || '<p>No field projects are set up yet.</p>';
    const taskList = document.querySelector('[data-field-report-tasks]');
    if (taskList) taskList.innerHTML = tasks.map(task => `
      <article class="card list-card">
        <h4>${escape(task.name)}</h4>
        <p><strong>Project:</strong> ${escape(task.projectName)} · <strong>Due:</strong> ${escape(task.dueDate || 'Not set')} · <strong>Status:</strong> ${escape(task.status)}</p>
        <p><strong>Assigned to:</strong> ${escape(task.worker || 'Unassigned')}</p>
        ${task.items.length ? `<ul>${task.items.map(item => `<li>${item.complete ? '☑' : '☐'} ${escape(item.text)}</li>`).join('')}</ul>` : '<p>No checklist instructions.</p>'}
      </article>`).join('') || '<p>No report requests yet.</p>';
    const entryList = document.querySelector('[data-field-report-entries]');
    if (entryList) entryList.innerHTML = entries.map(entry => `
      <article class="card list-card">
        <h4>${escape(entry.title || entry.type)}</h4>
        <p><strong>Project:</strong> ${escape(entry.projectName)} · <strong>Entry date:</strong> ${escape(entry.date)} · <strong>Review:</strong> ${escape(entry.status)}</p>
        <p><strong>Submitted by:</strong> ${escape(entry.reporter)}</p>
        ${entry.note ? `<p class="preserve-lines">${escape(entry.note)}</p>` : ''}
        ${entry.metrics.length ? `<ul>${entry.metrics.map(metric => `<li><strong>${escape(metric.name)}:</strong> ${escape(metric.value)} ${escape(metric.unit || metric.currency || '')}</li>`).join('')}</ul>` : ''}
      </article>`).join('') || '<p>No field entries have been submitted yet.</p>';
  };
  render().catch(error => {
    if (status) status.textContent = error.message;
    ['[data-field-report-projects]', '[data-field-report-tasks]', '[data-field-report-entries]'].forEach(selector => {
      const list = document.querySelector(selector);
      if (list) list.innerHTML = `<p role="alert">${escape(error.message)}</p>`;
    });
  });
  if (!form) return;
  form.addEventListener('submit', async event => {
    event.preventDefault();
    status.textContent = 'Submitting request…';
    const body = {
      projectId: form.elements.projectId.value,
      name: form.elements.name.value,
      dueDate: form.elements.dueDate.value,
      workerId: form.elements.workerId.value,
      items: form.elements.items.value.split(/\r?\n/).map(item => item.trim()).filter(Boolean)
    };
    try {
      const response = await fetch('/api/admin/field-reports/requests', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not create the request.');
      form.reset();
      status.textContent = 'Report request created and saved to the database.';
      await render();
    } catch (error) { status.textContent = error.message; }
  });
})();
