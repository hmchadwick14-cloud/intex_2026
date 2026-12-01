const pillars = ['Education', 'Basic Human Needs', 'Job Creation'];
const read = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem(key)) || fallback; }
  catch { return fallback; }
};
const write = (key, value) => localStorage.setItem(key, JSON.stringify(value));
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[char]));
const businessName = business => typeof business === 'string' ? business : business.name;
const demoUserLabel = user => {
  const name = [user.firstName, user.lastName].filter(Boolean).join(' ').trim();
  return name ? `${name} (${user.email})` : user.email;
};

const projects = read('projects', []);
const records = read('records', []);

document.querySelectorAll('[data-password-toggle]').forEach(container => {
  const checkbox = container.querySelector('input[type="checkbox"]');
  const password = document.getElementById(checkbox.getAttribute('aria-controls'));
  checkbox.addEventListener('change', () => {
    password.type = checkbox.checked ? 'text' : 'password';
  });
  container.hidden = false;
});

const adminTablist = document.querySelector('[data-admin-tabs]');
const adminTabs = adminTablist ? Array.from(adminTablist.querySelectorAll('[role="tab"]')) : [];
const activateAdminTab = (tab, updateUrl = true) => {
  if (!tab) return;
  adminTabs.forEach(item => {
    const active = item === tab;
    item.setAttribute('aria-selected', String(active));
    item.tabIndex = active ? 0 : -1;
    document.getElementById(item.getAttribute('aria-controls')).hidden = !active;
  });
  if (updateUrl) history.replaceState(null, '', `#${tab.getAttribute('aria-controls')}`);
};
if (adminTablist) {
  const tabForHash = () => adminTabs.find(tab => `#${tab.getAttribute('aria-controls')}` === window.location.hash);
  activateAdminTab(tabForHash() || adminTabs[0], false);
  adminTablist.addEventListener('click', event => {
    const tab = event.target.closest('[role="tab"]');
    if (tab) activateAdminTab(tab);
  });
  adminTablist.addEventListener('keydown', event => {
    const current = adminTabs.indexOf(event.target);
    if (current < 0 || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const index = event.key === 'Home' ? 0 : event.key === 'End' ? adminTabs.length - 1
      : (current + (event.key === 'ArrowRight' ? 1 : -1) + adminTabs.length) % adminTabs.length;
    activateAdminTab(adminTabs[index]);
    adminTabs[index].focus();
  });
  window.addEventListener('hashchange', () => activateAdminTab(tabForHash() || adminTabs[0], false));
}

document.querySelectorAll('[data-project-options]').forEach(select => {
  select.innerHTML = projects.map(project => `<option>${escapeHtml(project.name)}</option>`).join('');
});

document.querySelectorAll('[data-pillar-options]').forEach(select => {
  select.innerHTML = pillars.map(pillar => `<option>${pillar}</option>`).join('');
});

document.addEventListener('click', event => {
  const link = event.target.closest('a[href="/inquiry"]');
  if (link && window.location.pathname !== '/inquiry') sessionStorage.setItem('inquirySource', window.location.pathname);
});

const inquiryProject = document.querySelector('#inquiry-form select[name="project"]');
if (inquiryProject) {
  const projectId = new URLSearchParams(window.location.search).get('project');
  if (projectId && Array.from(inquiryProject.options).some(option => option.value === projectId)) inquiryProject.value = projectId;
}

const inquiries = read('inquiries', []);
const tasks = read('tasks', []);

const saveInquiryChanges = changes => {
  const latest = read('inquiries', []);
  if (changes.some(({ index }) => JSON.stringify(latest[index]) !== JSON.stringify(inquiries[index]))) {
    alert('The inquiry changed on this device. Reload the page before saving.');
    return false;
  }
  changes.forEach(({ index, updated }) => { latest[index] = updated; });
  try { write('inquiries', latest); }
  catch { alert('Unable to save the inquiry on this device.'); return false; }
  changes.forEach(({ index, updated }) => { inquiries[index] = updated; });
  return true;
};

const businessForm = document.querySelector('#business-form');
if (businessForm) {
  const users = read('users', []);
  const select = businessForm.elements.attachedUserEmail;
  users.forEach(user => select.add(new Option(demoUserLabel(user), user.email)));
  const updateAttachment = () => {
    select.disabled = !businessForm.elements.relationship.value;
    select.required = !select.disabled;
    if (select.disabled) select.value = '';
  };
  businessForm.elements.relationship.addEventListener('change', updateAttachment);
  updateAttachment();
  businessForm.addEventListener('submit', event => {
    event.preventDefault();
    const name = businessForm.elements.name.value.trim();
    const businesses = read('businesses', []);
    if (!name) { alert('Enter a business name.'); return; }
    if (businesses.some(business => businessName(business).toLowerCase() === name.toLowerCase())) {
      alert('That business already exists.'); return;
    }
    const relationship = businessForm.elements.relationship.value;
    const attachedUserEmail = select.value;
    if (relationship && !users.some(user => user.email === attachedUserEmail)) {
      alert('Select an existing demo user for the attachment.'); return;
    }
    const business = { name, description: businessForm.elements.description.value.trim(), relationship, attachedUserEmail };
    try { write('businesses', [...businesses, business]); }
    catch { alert('Unable to save this business on this device.'); return; }
    window.location.reload();
  });
}

const inquiryForm = document.querySelector('#inquiry-form');

if (inquiryForm) {
  const inquiryPillars = inquiryForm.querySelector('[data-inquiry-pillars]');
  const countryCodes = 'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'.split(' ');
  const regionNames = new Intl.DisplayNames(['en'], { type: 'region' });
  const country = inquiryForm.elements.country;
  countryCodes.map(code => ({ code, name: regionNames.of(code) })).sort((a, b) => a.name.localeCompare(b.name))
    .forEach(item => country.add(new Option(item.name, item.name)));
  const states = 'Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|District of Columbia|Florida|Georgia|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Hampshire|New Jersey|New Mexico|New York|North Carolina|North Dakota|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South Carolina|South Dakota|Tennessee|Texas|Utah|Vermont|Virginia|Washington|West Virginia|Wisconsin|Wyoming'.split('|');
  states.forEach(state => inquiryForm.elements.state.add(new Option(state, state)));
  const source = sessionStorage.getItem('inquirySource');
  let referrerPath = '/inquiry';
  if (document.referrer) {
    const referrer = new URL(document.referrer);
    if (referrer.origin === window.location.origin) referrerPath = referrer.pathname;
  }
  inquiryForm.elements.sourcePage.value = new URLSearchParams(window.location.search).has('project') ? '/projects' : (source || referrerPath);
  sessionStorage.removeItem('inquirySource');
  const updateInquiryFields = () => {
    const conditions = [
      ['[data-organization]', inquiryForm.elements.representingOrganization.value === 'Yes'],
      ['[data-state]', country.value === regionNames.of('US')],
      ['[data-giving-range]', ['Donor', 'Funder'].includes(inquiryForm.elements.type.value)],
      ['[data-university]', inquiryForm.elements.type.value === 'University']
    ];
    conditions.forEach(([selector, visible]) => {
      const wrapper = inquiryForm.querySelector(selector);
      const input = wrapper.querySelector('input, select');
      wrapper.hidden = !visible;
      input.required = visible;
      input.disabled = !visible;
      if (!visible) input.value = '';
    });
    const application = inquiryForm.querySelector('[data-project-application]');
    const isProject = Boolean(inquiryProject.value);
    inquiryPillars.hidden = Boolean(isProject);
    inquiryPillars.disabled = Boolean(isProject);
    application.hidden = !isProject;
    application.disabled = !isProject;
    inquiryForm.querySelector('[data-general-message]').hidden = Boolean(isProject);
    inquiryForm.elements.message.required = !isProject;
    inquiryForm.elements.message.disabled = Boolean(isProject);
  };
  inquiryForm.addEventListener('change', updateInquiryFields);
  updateInquiryFields();
    inquiryForm.addEventListener('submit', async event => {
    event.preventDefault();

    const data = new FormData(inquiryForm);

    for (const name of ['name', 'organization', 'university', 'message']) {
      const input = inquiryForm.elements.namedItem(name);

      if (input.required && !input.value.trim()) {
        alert(`Enter ${name === 'organization' ? 'an organization and role' : name === 'university' ? 'a university and program' : `a ${name}`}.`);
        input.focus();
        return;
      }
    }

    const pillarsSelected = data.getAll('pillars');
    const supportSelected = data.getAll('support');

    if (!inquiryPillars.disabled && !pillarsSelected.length && !supportSelected.length) {
      alert('Select at least one pillar and one type of support.');
      return;
    }
    if (!inquiryPillars.disabled && !pillarsSelected.length) {
      alert('Select at least one pillar.');
      return;
    }
    if (!supportSelected.length) {
      alert('Select at least one type of support.');
      return;
    }

    const inquiry = Object.fromEntries(data);
    inquiry.pillars = pillarsSelected;
    inquiry.support = supportSelected;
    inquiry.status = 'Pending';
    inquiry.submittedAt = new Date().toISOString();

    const button = inquiryForm.querySelector('button[type="submit"]');
    button.disabled = true;

    try {
      const response = await fetch('/api/submissions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': document.querySelector('meta[name="csrf-token"]').content
        },
        body: JSON.stringify(inquiry)
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        alert(result.errors?.join('\n') ||
              result.message ||
              'Unable to submit inquiry.');
        return;
      }

      const sourcePage = inquiryForm.elements.sourcePage.value;

      inquiryForm.reset();
      inquiryForm.elements.sourcePage.value = sourcePage;
      updateInquiryFields();

      alert('Submission saved. You can view its status in the service portal.');

    } catch (error) {
      alert('Unable to connect to the server. Please try again.');
    } finally {
      button.disabled = false;
    }
  });
}

const projectForm = document.querySelector('#project-form');
if (projectForm) {
  projectForm.addEventListener('submit', event => {
    event.preventDefault();
    const form = new FormData(projectForm);
    const project = { name: form.get('name').trim(), pillar: form.get('pillar'), desc: form.get('desc').trim() };
    if (!project.name || !project.desc) { alert('Enter a project name and description.'); return; }
    const index = form.get('index');
    if (projects.some((item, i) => item.name.toLowerCase() === project.name.toLowerCase() && String(i) !== index)) {
      alert('A project with that name already exists.');
      return;
    }
    if (index !== '') {
      if ([['tasks', tasks], ['records', records], ['inquiries', inquiries]].some(([key, snapshot]) =>
        JSON.stringify(read(key, [])) !== JSON.stringify(snapshot))) {
        alert('Related records changed on this device. Reload before editing this project.');
        return;
      }
      const oldName = projects[Number(index)].name;
      [tasks, records, inquiries].forEach(collection => {
        collection.forEach(item => { if (item.project === oldName) item.project = project.name; });
      });
      write('tasks', tasks);
      write('records', records);
      write('inquiries', inquiries);
      projects[Number(index)] = project;
    } else {
      projects.push(project);
    }
    write('projects', projects);
    window.location.reload();
  });
  document.querySelector('[data-cancel-project-edit]').addEventListener('click', () => {
    projectForm.reset();
    projectForm.elements.index.value = '';
    document.querySelector('[data-cancel-project-edit]').hidden = true;
  });
}

const taskForm = document.querySelector('#task-form');
if (taskForm) {
  taskForm.addEventListener('submit', event => {
    event.preventDefault();
    const task = Object.fromEntries(new FormData(taskForm));
    if (!task.name.trim() || !task.items.trim()) { alert('Enter a task name and items to complete.'); return; }
    task.status = 'Draft';
    tasks.push(task);
    write('tasks', tasks);
    window.location.reload();
  });
}

const adminTasks = document.querySelector('[data-admin-tasks]');
if (adminTasks) {
  adminTasks.innerHTML = tasks.length ? tasks.map((task, index) => `
    <article class="card list-card">
      <h3>${escapeHtml(task.name)}</h3>
      <p>${escapeHtml(task.project)} · Due ${escapeHtml(task.due)} · ${escapeHtml(task.status || 'Assigned (legacy demo)')}</p>
      <p class="preserve-lines">${escapeHtml(task.items || 'No items specified.')}</p>
      ${task.status === 'Draft' ? `<button type="button" data-deploy-task="${index}">Mark ready for field app</button>` : ''}
    </article>`).join('') : '<p>No tasks yet.</p>';
  adminTasks.addEventListener('click', event => {
    const button = event.target.closest('[data-deploy-task]');
    if (!button) return;
    tasks[Number(button.dataset.deployTask)].status = 'Ready for field app';
    write('tasks', tasks);
    window.location.reload();
  });
}

const adminProjects = document.querySelector('[data-admin-projects]');
if (adminProjects) {
  adminProjects.innerHTML = projects.map((project, index) => {
    const projectTasks = tasks.filter(task => task.project === project.name);
    const projectRecords = records.filter(record => record.project === project.name);
    return `<article class="card list-card">
      <h3>${escapeHtml(project.name)}</h3><p>${escapeHtml(project.pillar)} · ${escapeHtml(project.desc)}</p>
      <p>${projectTasks.length} task(s) · ${projectRecords.length} field record(s) · ${projectRecords.filter(record => record.status === 'Approved').length} approved</p>
      <button type="button" data-edit-project="${index}">Edit project</button>
    </article>`;
  }).join('') || '<p>No projects yet.</p>';
  adminProjects.addEventListener('click', event => {
    const button = event.target.closest('[data-edit-project]');
    if (!button) return;
    const index = Number(button.dataset.editProject);
    projectForm.elements.index.value = index;
    projectForm.elements.name.value = projects[index].name;
    projectForm.elements.pillar.value = projects[index].pillar;
    projectForm.elements.desc.value = projects[index].desc;
    document.querySelector('[data-cancel-project-edit]').hidden = false;
    activateAdminTab(document.querySelector('#tab-project-editor'));
    projectForm.scrollIntoView();
    projectForm.elements.name.focus();
  });
}

const inquiryDetailsHtml = (inquiry, excluded) => inquiryColumns.filter(([, field]) => !excluded.includes(field) && !staffInquiryFields.includes(field))
  .map(([label, field]) => {
    const value = inquiryValues(inquiry, field).join(', ');
    return value ? `<p class="preserve-lines"><strong>${escapeHtml(label)}:</strong> ${escapeHtml(value)}</p>` : '';
  }).join('');

const loadAdminList = async (path, key) => {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`Request failed (${response.status})`);
  const data = await response.json();
  if (!Array.isArray(data[key])) throw new Error('Invalid response from server');
  return data[key];
};

const applications = document.querySelector('[data-applications]');
if (applications) {
  loadAdminList('/api/admin/applications', 'applications').then(projectApplications => {
    applications.innerHTML = projectApplications.map(inquiry => `
    <details class="card list-card application-card">
      <summary>
        <strong>${escapeHtml(inquiry.name)} · ${escapeHtml(inquiry.project)}</strong>
        <span class="application-contact">Email: ${escapeHtml(inquiry.email || 'Not provided')} · Phone: ${escapeHtml(inquiry.phone || 'Not provided')}</span>
      </summary>
      ${inquiryDetailsHtml(inquiry, ['project', 'name', 'email', 'phone'])}
    </details>`).join('') || '<p>No project applications found.</p>';
  }).catch(error => {
    console.error('Unable to load project applications:', error);
    applications.textContent = 'Unable to load project applications. Reload the page or check your admin access.';
  });
}

const followupForm = document.querySelector('#project-followup-form');
if (followupForm) {
  const accepted = approvedProjectApplications(inquiries);
  const projectNames = [...new Set(accepted.map(({ inquiry }) => inquiry.project))];
  const projectSelect = followupForm.elements.project;
  const recipientSelect = followupForm.elements.recipient;
  projectSelect.add(new Option(projectNames.length ? 'Select a project' : 'No approved applications', ''));
  projectNames.forEach(name => projectSelect.add(new Option(name, name)));
  const updateRecipients = () => {
    recipientSelect.replaceChildren(new Option('Select a recipient', ''));
    const recipients = accepted.filter(({ inquiry }) => inquiry.project === projectSelect.value);
    if (recipients.length) recipientSelect.add(new Option('All approved applicants', 'all'));
    recipients.forEach(({ inquiry, index }) => recipientSelect.add(new Option(`${inquiry.name} (${inquiry.email || 'No email'})`, String(index))));
  };
  projectSelect.addEventListener('change', updateRecipients);
  updateRecipients();
  followupForm.addEventListener('submit', event => {
    event.preventDefault();
    const description = followupForm.elements.description.value.trim();
    const kind = followupForm.elements.kind.value;
    if (!description) { alert('Enter a description.'); return; }
    if (!['request', 'milestone'].includes(kind)) { alert('Choose a valid type.'); return; }
    if (recipientSelect.value === 'all') {
      const current = projectRecipients(approvedProjectApplications(read('inquiries', [])), projectSelect.value, 'all').map(entry => entry.index);
      const shown = projectRecipients(accepted, projectSelect.value, 'all').map(entry => entry.index);
      if (JSON.stringify(current) !== JSON.stringify(shown)) {
        alert('Approved applicants changed on this device. Reload before saving.'); return;
      }
    }
    const recipients = projectRecipients(accepted, projectSelect.value, recipientSelect.value);
    if (!recipients.length) { alert('Select an approved applicant.'); return; }
    const entry = { kind, description, due: followupForm.elements.due.value, createdAt: new Date().toISOString() };
    const changes = recipients.map(({ index }) => ({
      index, updated: { ...inquiries[index], projectFollowups: [...(inquiries[index].projectFollowups || []), entry] }
    }));
    if (!saveInquiryChanges(changes)) return;
    alert('Saved locally for the selected applicants.');
    window.location.reload();
  });
  document.querySelector('[data-project-updates]').innerHTML = inquiries
    .filter(inquiry => inquiry.project && inquiry.project !== 'General inquiry' && (inquiry.projectUpdates?.length || inquiry.projectFollowups?.length))
    .map(inquiry => `<article class="card list-card"><h3>${escapeHtml(inquiry.project)} · ${escapeHtml(inquiry.name)}</h3>
      <p>${escapeHtml(inquiry.email || 'No email')}</p>
      ${(inquiry.projectFollowups || []).map(entry => `<p class="preserve-lines"><strong>${entry.kind === 'milestone' ? 'Milestone' : 'Update request'}:</strong> ${escapeHtml(entry.description)}${entry.due ? ` · Due ${escapeHtml(entry.due)}` : ''}</p>`).join('')}
      ${(inquiry.projectUpdates || []).map(update => `<p class="preserve-lines"><strong>Update (${escapeHtml(new Date(update.createdAt).toLocaleString())}):</strong> ${escapeHtml(update.text)}</p>`).join('')}
    </article>`).join('') || '<p>No project activity on this device.</p>';
}

const reviewRecords = document.querySelector('[data-review-records]');
if (reviewRecords) {
  reviewRecords.innerHTML = records.map((record, index) => `
    <article class="card list-card">
      <h3>${escapeHtml(record.project || record.business)} · ${escapeHtml(record.status)}</h3>
      <p>${escapeHtml(record.pillar)} · ${escapeHtml(record.location)}${record.people !== undefined ? ` · ${escapeHtml(record.people)} people served` : ''}</p>
      ${record.entryType ? `<p>${escapeHtml(record.entryType)} · ${escapeHtml(record.date)} · Recorded by ${escapeHtml(record.recordedBy)}</p>` : ''}
      ${record.metrics ? `<p>Metrics: ${record.metrics.map(metric => `${escapeHtml(metric.name)}: ${escapeHtml(metric.value)}`).join(' · ')}</p>` : ''}
      <p class="preserve-lines">${escapeHtml(record.notes)}</p>
      ${(record.photos || (record.photo ? [record.photo] : [])).map(photo => `<img class="review-photo" src="${escapeHtml(photo)}" alt="Submitted photo">`).join('')}
      ${record.consentNames ? `<p class="preserve-lines">Consent recorded for: ${escapeHtml(record.consentNames)}</p>` : ''}
      ${record.feedback ? `<p>Feedback for reassignment: ${escapeHtml(record.feedback)}</p>` : ''}
      ${record.status === 'Pending' ? `<form data-review-form="${index}">
        <label>Feedback (required to reject)<textarea name="feedback"></textarea></label>
        <div class="actions"><button type="submit" name="decision" value="Approved">Accept</button>
        <button type="submit" name="decision" value="Rejected">Reject &amp; mark for reassignment</button></div>
      </form>` : ''}
    </article>`).join('') || '<p>No field records submitted on this device.</p>';
  reviewRecords.addEventListener('submit', event => {
    event.preventDefault();
    const form = event.target;
    const record = records[Number(form.dataset.reviewForm)];
    const decision = event.submitter.value;
    const feedback = form.elements.feedback.value.trim();
    if (decision === 'Rejected' && !feedback) { alert('Describe what needs to be corrected.'); return; }
    record.status = decision;
    record.feedback = decision === 'Rejected' ? feedback : '';
    write('records', records);
    window.location.reload();
  });
}

const recordTable = document.querySelector('[data-record-table]');
if (recordTable) {
  recordTable.innerHTML = '<tr><th>Project</th><th>People</th><th>Status</th><th>Review</th></tr>' +
    records.map((record, index) => `
      <tr>
        <td>${escapeHtml(record.project)}${record.photo ? `<br><img width="65" src="${escapeHtml(record.photo)}" alt="Submitted photo">` : ''}</td>
        <td>${escapeHtml(record.people)}</td>
        <td>${escapeHtml(record.status)}</td>
        <td>
          <button type="button" data-review="${index}" data-status="Approved">Approve</button>
          <button type="button" data-review="${index}" data-status="Rejected">Reject</button>
        </td>
      </tr>
    `).join('');

  document.querySelectorAll('[data-review]').forEach(button => {
    button.addEventListener('click', () => {
      const index = Number(button.dataset.review);
      const status = button.dataset.status;
      if (status === 'Rejected') {
        const reason = prompt('What should be corrected?');
        if (reason === null) return;
        records[index].feedback = reason;
      }
      records[index].status = status;
      write('records', records);
      window.location.reload();
    });
  });
}

const inquiryFilter = document.querySelector('#inquiry-filter');
const inquiryList = document.querySelector('[data-inquiry-list]');
if (inquiryFilter && inquiryList) {
  const searchField = document.querySelector('#inquiry-search-field');
  const exportButton = document.querySelector('#inquiry-export');
  const count = document.querySelector('#inquiry-count');
  const filtersContainer = document.querySelector('[data-inquiry-filters]');
  const actionStatus = document.querySelector('#inquiry-action-status');
  const pendingStatuses = new Set();
  exportButton.disabled = true;
  loadAdminList('/api/admin/inquiries', 'inquiries').then(databaseInquiries => {
  const databaseColumns = inquiryColumns.filter(([, field]) => !staffInquiryFields.includes(field));
  const dropdownFields = new Set(['type', 'representingOrganization', 'country', 'state', 'givingRange', 'status']);
  databaseColumns.forEach(([label, field]) => {
    searchField.add(new Option(label, field));
    if (!dropdownFields.has(field)) return;
    const values = [...new Set(databaseInquiries.flatMap(inquiry => {
      const found = inquiryValues(inquiry, field);
      return found.length ? found : [''];
    }))].sort((a, b) => a.localeCompare(b));
    const details = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = label;
    summary.dataset.label = label;
    const options = document.createElement('div');
    options.className = 'inquiry-filter-options';
    values.forEach(value => {
      const option = document.createElement('label');
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.dataset.field = field;
      checkbox.value = value;
      option.append(checkbox, document.createTextNode(value || 'Not provided'));
      options.append(option);
    });
    if (!values.length) options.textContent = 'No values available.';
    details.append(summary, options);
    details.addEventListener('toggle', () => {
      if (details.open) filtersContainer.querySelectorAll('details').forEach(other => {
        if (other !== details) other.open = false;
      });
    });
    filtersContainer.append(details);
  });
  const getMatches = () => {
    const filters = {};
    filtersContainer.querySelectorAll('input:checked').forEach(input => {
      if (!filters[input.dataset.field]) filters[input.dataset.field] = [];
      filters[input.dataset.field].push(input.value);
    });
    return filterInquiries(databaseInquiries, inquiryFilter.value, searchField.value, filters, databaseColumns);
  };
  const renderInquiries = () => {
    const matches = getMatches();
    count.textContent = `${matches.length} matching ${matches.length === 1 ? 'inquiry' : 'inquiries'}`;
    exportButton.disabled = matches.length === 0;
    inquiryList.innerHTML = matches
      .map(inquiry => `
        <div class="card list-card">
          <b>${escapeHtml(inquiry.type)} · ${escapeHtml(inquiry.name)}</b>
          ${inquiryDetailsHtml(inquiry, ['type', 'name', 'status'])}
          <form data-inquiry-status="${escapeHtml(inquiry.id)}" class="form-card">
            <label>Inquiry status
              <select name="status" required ${pendingStatuses.has(inquiry.id) ? 'disabled' : ''}>
                ${!inquiryStatuses.includes(inquiry.status) ? `<option value="" selected disabled>Current status: ${escapeHtml(inquiry.status)}</option>` : ''}
                ${inquiryStatuses.map(status => `<option value="${escapeHtml(status)}" ${status === inquiry.status ? 'selected' : ''}>${escapeHtml(status)}</option>`).join('')}
              </select>
            </label>
            <button type="submit" class="button-small" ${pendingStatuses.has(inquiry.id) ? 'disabled' : ''}>Save status</button>
          </form>
          ${typeof inquiry.email === 'string' && /^[^\s@]+@[^\s@]+$/.test(inquiry.email.trim())
            ? `<a class="button button-small" href="${escapeHtml(inquiryEmailLink(inquiry.email.trim()))}">Email response</a>`
            : '<p class="muted">No valid email address available.</p>'}
        </div>
      `).join('') || '<p>No matching inquiries found.</p>';
  };
  inquiryFilter.addEventListener('input', renderInquiries);
  searchField.addEventListener('change', renderInquiries);
  filtersContainer.addEventListener('change', event => {
    const details = event.target.closest('details');
    const summary = details.querySelector('summary');
    const selected = details.querySelectorAll('input:checked').length;
    summary.textContent = summary.dataset.label + (selected ? ` (${selected})` : '');
    renderInquiries();
  });
  inquiryList.addEventListener('submit', async event => {
    const form = event.target.closest('form[data-inquiry-status]');
    if (!form) return;
    event.preventDefault();
    const id = Number(form.dataset.inquiryStatus);
    const inquiry = databaseInquiries.find(item => item.id === id);
    if (!inquiry || pendingStatuses.has(id)) return;
    const select = form.elements.namedItem('status');
    const selectedStatus = select.value;
    pendingStatuses.add(id);
    select.disabled = true;
    form.querySelector('button').disabled = true;
    actionStatus.textContent = 'Saving status...';
    try {
      const response = await fetch(`/api/admin/inquiries/${id}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': document.querySelector('meta[name="csrf-token"]').content
        },
        body: JSON.stringify({ status: selectedStatus })
      });
      if (!response.ok) throw new Error(`Request failed (${response.status})`);
      const result = await response.json();
      if (!inquiryStatuses.includes(result.status) || typeof result.changed !== 'boolean') throw new Error('Invalid response from server');
      inquiry.status = result.status;
      pendingStatuses.delete(id);
      renderInquiries();
      actionStatus.textContent = result.changed ? `Status saved: ${result.status}.` : 'Status unchanged.';
    } catch (error) {
      console.error('Unable to save inquiry status:', error);
      actionStatus.textContent = 'Unable to save status. Reload the page to verify the current status and try again.';
    } finally {
      pendingStatuses.delete(id);
      const currentForm = inquiryList.querySelector(`form[data-inquiry-status="${id}"]`);
      if (currentForm) {
        currentForm.elements.namedItem('status').disabled = false;
        currentForm.querySelector('button').disabled = false;
      }
    }
  });
  exportButton.addEventListener('click', () => {
    downloadCsv(inquiriesToCsv(getMatches(), databaseColumns), 'inquiries.csv');
  });
  renderInquiries();
  }).catch(error => {
    console.error('Unable to load inquiries:', error);
    count.textContent = '';
    inquiryList.textContent = 'Unable to load inquiries. Reload the page or check your admin access.';
  });
}

const carousel = document.querySelector('[data-carousel]');
if (carousel) {
  const slides = Array.from(carousel.querySelectorAll('.carousel-slide'));
  let currentSlide = 0;

  const showSlide = index => {
    currentSlide = (index + slides.length) % slides.length;
    slides.forEach((slide, slideIndex) => {
      slide.classList.toggle('active', slideIndex === currentSlide);
    });
  };

  carousel.querySelector('[data-carousel-prev]').addEventListener('click', () => showSlide(currentSlide - 1));
  carousel.querySelector('[data-carousel-next]').addEventListener('click', () => showSlide(currentSlide + 1));
}

const editablePaths = ['/', '/about', '/work', '/impact'];
if (document.body.dataset.role === 'admin' && editablePaths.includes(window.location.pathname)) {
  const main = document.querySelector('main');
  const elements = Array.from(main.querySelectorAll('h1, h2, h3, p, figcaption, img'))
    .filter(element => !element.closest('[data-project-list], form, .notice'));
  const key = `public-content:${window.location.pathname}`;
  const published = read(key, {});
  const applyContent = content => {
    elements.forEach((element, index) => {
      if (!Object.prototype.hasOwnProperty.call(content, index)) return;
      if (element.tagName === 'IMG') element.src = content[index];
      else element.textContent = content[index];
    });
  };
  applyContent(published);

  if (document.body.dataset.role === 'admin') {
    const toolbar = document.createElement('section');
    toolbar.className = 'public-editor content-section';
    toolbar.innerHTML = `
      <div class="card">
        <div class="actions"><strong>Public page editor · local prototype</strong>
          <button type="button" class="button-small" data-open-editor>Edit this page</button></div>
        <p class="muted">Edits are visible only in this browser. Project cards are edited on the admin project board.</p>
        <form data-content-editor hidden>
          <label>Page item<select name="item"></select></label>
          <label data-content-label>Content<textarea name="content" required></textarea></label>
          <p class="muted" data-image-help hidden>Use an HTTPS image URL or a path beginning with /images/. Provide descriptive alternative text in the page source.</p>
          <div class="actions"><button type="button" data-preview-content>Preview item</button>
            <button type="submit">Publish preview locally</button>
            <button type="button" class="button-light" data-discard-content>Discard preview</button></div>
          <p data-editor-status role="status"></p>
        </form>
      </div>`;
    main.prepend(toolbar);
    const form = toolbar.querySelector('[data-content-editor]');
    const select = form.elements.namedItem('item');
    const input = form.elements.content;
    const status = toolbar.querySelector('[data-editor-status]');
    const draft = { ...published };
    elements.forEach((element, index) => {
      const option = document.createElement('option');
      option.value = index;
      const label = element.tagName === 'IMG' ? `Image: ${element.alt || 'untitled'}` : `${element.tagName}: ${element.textContent.trim().slice(0, 60)}`;
      option.textContent = label;
      select.append(option);
    });
    const showItem = () => {
      const element = elements[Number(select.value)];
      const isImage = element.tagName === 'IMG';
      input.value = isImage ? element.getAttribute('src') : element.textContent;
      toolbar.querySelector('[data-content-label]').firstChild.textContent = isImage ? 'Image URL' : 'Text';
      toolbar.querySelector('[data-image-help]').hidden = !isImage;
    };
    toolbar.querySelector('[data-open-editor]').addEventListener('click', () => {
      form.hidden = !form.hidden;
      if (!form.hidden) showItem();
    });
    select.addEventListener('change', showItem);
    toolbar.querySelector('[data-preview-content]').addEventListener('click', () => {
      const value = input.value.trim();
      if (!value) { status.textContent = 'Enter content to preview.'; return; }
      if (elements[Number(select.value)].tagName === 'IMG' && !/^\/images\/[^/\\]+$/i.test(value)) {
        try {
          if (new URL(value).protocol !== 'https:') throw new Error('Invalid protocol');
        } catch {
          status.textContent = 'Use an HTTPS image URL or a path beginning with /images/.';
          return;
        }
      }
      draft[select.value] = value;
      applyContent(draft);
      status.textContent = 'Previewing changes. Publish to save them in this browser.';
    });
    form.addEventListener('submit', event => {
      event.preventDefault();
      try {
        write(key, draft);
        status.textContent = 'Preview published in this browser.';
      } catch {
        status.textContent = 'Unable to save changes in this browser.';
      }
    });
    toolbar.querySelector('[data-discard-content]').addEventListener('click', () => window.location.reload());
  }
}
