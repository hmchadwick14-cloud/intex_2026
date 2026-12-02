const pillars = ['Education', 'Basic Human Needs', 'Job Creation'];

const pillarButtons = document.querySelectorAll('[data-open-pillar]');
if (pillarButtons.length) {
  const pillarSections = document.querySelectorAll('.pillar-detail');
  pillarButtons.forEach(button => button.addEventListener('click', () => {
    const selectedId = button.dataset.openPillar;
    pillarSections.forEach(section => { section.hidden = section.id !== selectedId; });
    pillarButtons.forEach(item => item.setAttribute('aria-expanded', String(item === button)));
    document.getElementById(selectedId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }));
}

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

const stableIds = items => items.map(item => ({ ...item, id: item.id || crypto.randomUUID() }));
const migrateLocalProjects = () => {
  if (localStorage.getItem('project-separation-v1')) return;
  const oldProjects = read('projects', []);
  const oldTasks = read('tasks', []);
  const oldRecords = read('records', []);
  const oldInquiries = read('inquiries', []);
  const universityProjects = stableIds(read('universityProjects', oldProjects));
  const fieldProjects = stableIds(read('fieldProjects', []));
  const fieldByName = new Map(fieldProjects.map(project => [project.name, project]));
  [...oldTasks, ...oldRecords].map(item => item.project).filter(Boolean).forEach(name => {
    if (!fieldByName.has(name)) {
      const old = oldProjects.find(project => project.name === name) || {};
      const entry = { id: crypto.randomUUID(), name, pillar: old.pillar || pillars[0], desc: old.desc || '' };
      fieldProjects.push(entry);
      fieldByName.set(name, entry);
    }
  });
  const tasks = oldTasks.map(task => ({ ...task, fieldProjectId: task.fieldProjectId || fieldByName.get(task.project)?.id }));
  const records = oldRecords.map(record => ({ ...record, fieldProjectId: record.fieldProjectId || fieldByName.get(record.project)?.id }));
  const applications = read('applications', []);
  const universityByName = new Map(universityProjects.map(project => [project.name, project]));
  const inquiries = [];
  oldInquiries.forEach(inquiry => {
    const linked = universityByName.get(inquiry.project);
    if (linked) applications.push({ ...inquiry, universityProjectId: linked.id });
    else inquiries.push(inquiry);
  });
  write('fieldProjects', fieldProjects);
  write('universityProjects', universityProjects);
  write('tasks', tasks);
  write('records', records);
  write('inquiries', inquiries);
  write('applications', applications);
  localStorage.setItem('project-separation-v1', 'complete');
};
migrateLocalProjects();
const universityProjects = stableIds(read('universityProjects', []));
const fieldProjects = stableIds(read('fieldProjects', []));
const records = read('records', []);
const tasks = read('tasks', []);
const inquiries = read('inquiries', []);
const applicationsData = read('applications', []);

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

document.querySelectorAll('[data-pillar-metrics-output]').forEach(container => {
    const pillar = container.dataset.pillarMetricsOutput;
    const approved = records.filter(record => record.status === 'Approved' && record.pillar === pillar);
    const totals = new Map();
    const peopleServed = approved.reduce((total, record) => total + Number(record.people || 0), 0);
    if (peopleServed) totals.set('People served', peopleServed);
    approved.forEach(record => (record.metrics || []).forEach(metric => {
      if (metric.name !== 'People served' && Number.isFinite(Number(metric.value))) {
        totals.set(metric.name, (totals.get(metric.name) || 0) + Number(metric.value));
      }
    }));
    container.innerHTML = totals.size
      ? [...totals].map(([name, value]) => `<article class="card metric-card"><span class="metric">${value}</span>${escapeHtml(name)}</article>`).join('')
      : '<p class="metric-empty">No approved success metrics have been recorded for this pillar yet.</p>';
/*
  container.innerHTML = pillars.map(pillar => {
    const people = records
      .filter(record => record.status === 'Approved' && record.pillar === pillar)
      .reduce((total, record) => total + Number(record.people || 0), 0);
    return `<article class="card metric-card"><span class="metric">${people}</span>${pillar} Â· people served</article>`;
  }).join('');
*/
});

document.querySelectorAll('[data-university-pillar-options]').forEach(select => {
  select.innerHTML = pillars.map(pillar => `<option>${pillar}</option>`).join('');
});
document.querySelectorAll('[data-field-pillar-options]').forEach(select => {
  select.innerHTML = pillars.map(pillar => `<option>${pillar}</option>`).join('');
});

document.addEventListener('click', event => {
  const link = event.target.closest('a[href="/inquiry"]');
  if (link && window.location.pathname !== '/inquiry') sessionStorage.setItem('inquirySource', window.location.pathname);
});

const inquiryProject = document.querySelector('#inquiry-form [data-university-project-options]');
if (inquiryProject) {
  universityProjects.forEach(project => inquiryProject.add(new Option(`${project.name} (local university project)`, `local:${project.id}`)));
  const projectId = new URLSearchParams(window.location.search).get('universityProjectId');
  if (projectId && Array.from(inquiryProject.options).some(option => option.value === projectId)) inquiryProject.value = projectId;
}
const localUniversityProjectList = document.querySelector('[data-local-university-projects]');
if (localUniversityProjectList) {
  localUniversityProjectList.innerHTML = universityProjects.map(project => `
    <article class="card">
      <small>${escapeHtml(project.pillar)}</small><h3>${escapeHtml(project.name)}</h3>
      <p>${escapeHtml(project.desc)}</p>
      <a class="button" href="/inquiry?universityProjectId=local:${encodeURIComponent(project.id)}">Apply to partner</a>
    </article>`).join('');
}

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
const saveApplicationChanges = changes => {
  const latest = read('applications', []);
  if (changes.some(({ index }) => JSON.stringify(latest[index]) !== JSON.stringify(applicationsData[index]))) {
    alert('The application changed on this device. Reload the page before saving.');
    return false;
  }
  changes.forEach(({ index, updated }) => { latest[index] = updated; });
  try { write('applications', latest); }
  catch { alert('Unable to save the application on this device.'); return false; }
  changes.forEach(({ index, updated }) => { applicationsData[index] = updated; });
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
  inquiryForm.elements.sourcePage.value = new URLSearchParams(window.location.search).has('universityProjectId') ? '/projects' : (source || referrerPath);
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
      if (String(inquiry.universityProjectId || '').startsWith('local:')) {
        inquiry.universityProjectId = inquiry.universityProjectId.slice('local:'.length);
        const existingIndex = applicationsData.findIndex(application =>
          application.email?.toLowerCase() === inquiry.email.toLowerCase() &&
          application.universityProjectId === inquiry.universityProjectId);
        if (existingIndex >= 0) applicationsData[existingIndex] = { ...applicationsData[existingIndex], ...inquiry, status: applicationsData[existingIndex].status || 'Pending' };
        else applicationsData.push(inquiry);
        write('applications', applicationsData);
        const sourcePage = inquiryForm.elements.sourcePage.value;
        inquiryForm.reset();
        inquiryForm.elements.sourcePage.value = sourcePage;
        updateInquiryFields();
        alert('Application saved on this device.');
        return;
      }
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

      alert('Submission saved. You can view its status in your portal.');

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
    const project = { id: form.get('id') || crypto.randomUUID(), name: form.get('name').trim(), pillar: form.get('pillar'), desc: form.get('desc').trim() };
    if (!project.name || !project.desc) { alert('Enter a project name and description.'); return; }
    const index = universityProjects.findIndex(item => item.id === project.id);
    if (universityProjects.some((item, i) => item.name.toLowerCase() === project.name.toLowerCase() && i !== index)) {
      alert('A project with that name already exists.');
      return;
    }
    if (index >= 0) universityProjects[index] = project;
    else universityProjects.push(project);
    write('universityProjects', universityProjects);
    window.location.reload();
  });
  document.querySelector('[data-cancel-project-edit]').addEventListener('click', () => {
    projectForm.reset();
    projectForm.elements.id.value = '';
    document.querySelector('[data-cancel-project-edit]').hidden = true;
  });
}

const taskForm = document.querySelector('#task-form');
const fieldProjectForm = document.querySelector('#field-project-form');
if (fieldProjectForm) {
  fieldProjectForm.addEventListener('submit', event => {
    event.preventDefault();
    const data = new FormData(fieldProjectForm);
    const project = { id: data.get('id') || crypto.randomUUID(), name: data.get('name').trim(), pillar: data.get('pillar'), desc: data.get('desc').trim() };
    const index = fieldProjects.findIndex(item => item.id === project.id);
    if (!project.name || !project.desc) { alert('Enter a field project name and description.'); return; }
    if (fieldProjects.some((item, i) => i !== index && item.name.toLowerCase() === project.name.toLowerCase())) { alert('That field project name already exists.'); return; }
    if (index >= 0) fieldProjects[index] = project; else fieldProjects.push(project);
    write('fieldProjects', fieldProjects);
    window.location.reload();
  });
  document.querySelector('[data-cancel-field-project]').addEventListener('click', () => { fieldProjectForm.reset(); fieldProjectForm.elements.id.value = ''; });
}
document.querySelectorAll('[data-field-project-options]').forEach(select => {
  select.innerHTML = '<option value="">Select a field project</option>' + fieldProjects.map(project => `<option value="${escapeHtml(project.id)}">${escapeHtml(project.name)}</option>`).join('');
});
const adminFieldProjects = document.querySelector('[data-admin-field-projects]');
if (adminFieldProjects) {
  adminFieldProjects.innerHTML = fieldProjects.map(project => {
    const projectTasks = tasks.filter(task => task.fieldProjectId === project.id);
    const projectRecords = records.filter(record => record.fieldProjectId === project.id);
    return `<article class="card list-card"><h3>${escapeHtml(project.name)}</h3><p>${escapeHtml(project.pillar)} Â· ${escapeHtml(project.desc)}</p><p>${projectTasks.length} field report(s) · ${projectRecords.length} field record(s) · ${projectRecords.filter(record => record.status === 'Approved').length} approved</p><button type="button" data-edit-field-project="${escapeHtml(project.id)}">Edit field project</button></article>`;
  }).join('') || '<p>No field projects yet.</p>';
  adminFieldProjects.addEventListener('click', event => {
    const project = fieldProjects.find(item => item.id === event.target.closest('[data-edit-field-project]')?.dataset.editFieldProject);
    if (!project) return;
    fieldProjectForm.elements.id.value = project.id;
    fieldProjectForm.elements.name.value = project.name;
    fieldProjectForm.elements.pillar.value = project.pillar;
    fieldProjectForm.elements.desc.value = project.desc;
    document.querySelector('[data-cancel-field-project]').hidden = false;
    fieldProjectForm.scrollIntoView();
  });
}
if (taskForm) {
  taskForm.addEventListener('submit', event => {
    event.preventDefault();
    const task = Object.fromEntries(new FormData(taskForm));
    task.fieldProjectId = taskForm.elements.fieldProjectId.value;
    if (!task.name.trim() || !task.items.trim()) { alert('Enter a report name and items to complete.'); return; }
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
      <p>${escapeHtml(fieldProjects.find(project => project.id === task.fieldProjectId)?.name || 'Unassigned field project')} Â· Due ${escapeHtml(task.due)} Â· ${escapeHtml(task.status || 'Assigned (legacy demo)')}</p>
      <p class="preserve-lines">${escapeHtml(task.items || 'No items specified.')}</p>
      ${task.status === 'Draft' ? `<button type="button" data-deploy-task="${index}">Mark ready for field app</button>` : ''}
    </article>`).join('') : '<p>No reports yet.</p>';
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
  adminProjects.innerHTML = universityProjects.map(project => {
    const projectApplications = applicationsData.filter(application => application.universityProjectId === project.id);
    return `<article class="card list-card">
      <h3>${escapeHtml(project.name)}</h3><p>${escapeHtml(project.pillar)} Â· ${escapeHtml(project.desc)}</p>
      <p>${projectApplications.length} application(s) · ${projectApplications.filter(application => application.status === 'Approved').length} approved</p>
      <button type="button" data-edit-project="${escapeHtml(project.id)}">Edit project</button>
    </article>`;
  }).join('') || '<p>No university projects yet.</p>';
  adminProjects.addEventListener('click', event => {
    const button = event.target.closest('[data-edit-project]');
    if (!button) return;
    const project = universityProjects.find(item => item.id === button.dataset.editProject);
    if (!project) return;
    projectForm.elements.id.value = project.id;
    projectForm.elements.name.value = project.name;
    projectForm.elements.pillar.value = project.pillar;
    projectForm.elements.desc.value = project.desc;
    document.querySelector('[data-cancel-project-edit]').hidden = false;
    activateAdminTab(document.querySelector('#tab-project-editor'));
    projectForm.scrollIntoView();
    projectForm.elements.name.focus();
  });
  fetch('/api/admin/university-project-progress').then(response => {
    if (!response.ok) throw new Error('Unable to load project progress');
    return response.json();
  }).then(({ projects: databaseProjects }) => {
    const heading = document.createElement('h3');
    heading.textContent = 'Published database university projects';
    const cards = databaseProjects.map(project => `<article class="card list-card">
      <h3>${escapeHtml(project.name)}</h3><p>${escapeHtml(project.pillar)} · ${escapeHtml(project.description)}</p>
      <p>${project.applicationCount} application(s) · ${project.approvedCount} approved</p>
    </article>`).join('') || '<p>No published database university projects.</p>';
    adminProjects.insertAdjacentElement('afterend', heading);
    heading.insertAdjacentHTML('afterend', cards);
  }).catch(() => {});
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

// Link from an inquiry or application card to its thread on the staff Messages page.
const messageLinkHtml = (kind, item) => {
  const count = Number(item.messageCount) || 0;
  return `<a class="button button-small button-light" href="/admin/messages?thread=${encodeURIComponent(`${kind}-${item.id}`)}">${count ? `Messages (${count})` : 'Message'}</a>
    ${item.awaitingReply ? '<span class="message-new">Waiting for reply</span>' : ''}`;
};
const formatDate = value => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
};

const applications = document.querySelector('[data-applications]');
if (applications) {
  loadAdminList('/api/admin/applications', 'applications').then(projectApplications => {
    const databaseCards = projectApplications.map(inquiry => `
    <details class="card list-card application-card">
      <summary>
        <strong>${escapeHtml(inquiry.name)} · ${escapeHtml(inquiry.project)}</strong>
        <span class="status-tag">${escapeHtml(inquiry.status)}</span>
        ${inquiry.awaitingReply ? '<span class="message-new">Waiting for reply</span>' : ''}
        <span class="application-contact">Email: ${escapeHtml(inquiry.email || 'Not provided')} · Phone: ${escapeHtml(inquiry.phone || 'Not provided')}</span>
      </summary>
      ${inquiryDetailsHtml(inquiry, ['project', 'name', 'email', 'phone', 'status'])}
      <div class="admin-card-actions">${messageLinkHtml('application', inquiry)}</div>
    </details>`).join('');
    const localCards = applicationsData.map(application => `
      <article class="card list-card application-card">
        <h3>${escapeHtml(universityProjects.find(project => project.id === application.universityProjectId)?.name || 'University project')} · ${escapeHtml(application.name)}</h3>
        <p>Local application · Status: <strong>${escapeHtml(application.status || 'Pending')}</strong></p>
        ${application.adminMessage ? `<p class="preserve-lines"><strong>Admin response:</strong> ${escapeHtml(application.adminMessage)}</p>` : ''}
        ${application.projectPlan ? `<p class="preserve-lines"><strong>Plan:</strong> ${escapeHtml(application.projectPlan)}</p>` : ''}
      </article>`).join('');
    applications.innerHTML = databaseCards + localCards || '<p>No project applications found.</p>';
  }).catch(error => {
    console.error('Unable to load project applications:', error);
    applications.textContent = 'Unable to load project applications. Reload the page or check your admin access.';
  });
}

const followupForm = document.querySelector('#project-followup-form');
if (followupForm) {
  const accepted = approvedProjectApplications(applicationsData);
  const projectIds = [...new Set(accepted.map(({ inquiry }) => inquiry.universityProjectId))];
  const projectSelect = followupForm.elements.universityProjectId;
  const recipientSelect = followupForm.elements.recipient;
  projectSelect.add(new Option(projectIds.length ? 'Select a project' : 'No approved applications', ''));
  projectIds.forEach(id => projectSelect.add(new Option(universityProjects.find(project => project.id === id)?.name || 'University project', id)));
  const updateRecipients = () => {
    recipientSelect.replaceChildren(new Option('Select a recipient', ''));
    const recipients = accepted.filter(({ inquiry }) => inquiry.universityProjectId === projectSelect.value);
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
      const current = projectRecipients(approvedProjectApplications(read('applications', [])), projectSelect.value, 'all').map(entry => entry.index);
      const shown = projectRecipients(accepted, projectSelect.value, 'all').map(entry => entry.index);
      if (JSON.stringify(current) !== JSON.stringify(shown)) {
        alert('Approved applicants changed on this device. Reload before saving.'); return;
      }
    }
    const recipients = projectRecipients(accepted, projectSelect.value, recipientSelect.value);
    if (!recipients.length) { alert('Select an approved applicant.'); return; }
    const entry = { kind, description, due: followupForm.elements.due.value, createdAt: new Date().toISOString() };
    const changes = recipients.map(({ index, inquiry }) => ({
      index, updated: { ...applicationsData[index], projectFollowups: [...(inquiry.projectFollowups || []), entry] }
    }));
    if (!saveApplicationChanges(changes)) return;
    alert('Saved locally for the selected applicants.');
    window.location.reload();
  });
  document.querySelector('[data-project-updates]').innerHTML = applicationsData
    .filter(inquiry => inquiry.universityProjectId && (inquiry.projectUpdates?.length || inquiry.projectFollowups?.length))
    .map(inquiry => `<article class="card list-card"><h3>${escapeHtml(universityProjects.find(project => project.id === inquiry.universityProjectId)?.name || 'University project')} · ${escapeHtml(inquiry.name)}</h3>
      <p>${escapeHtml(inquiry.email || 'No email')}</p>
      ${(inquiry.projectFollowups || []).map(entry => `<p class="preserve-lines"><strong>${entry.kind === 'milestone' ? 'Milestone' : 'Update request'}:</strong> ${escapeHtml(entry.description)}${entry.due ? ` Â· Due ${escapeHtml(entry.due)}` : ''}</p>`).join('')}
      ${(inquiry.projectUpdates || []).map(update => `<p class="preserve-lines"><strong>Update (${escapeHtml(new Date(update.createdAt).toLocaleString())}):</strong> ${escapeHtml(update.text)}</p>`).join('')}
    </article>`).join('') || '<p>No project activity on this device.</p>';
}

const reviewRecords = document.querySelector('[data-review-records]');
if (reviewRecords) {
  reviewRecords.innerHTML = records.map((record, index) => `
    <article class="card list-card">
      <h3>${escapeHtml(fieldProjects.find(project => project.id === record.fieldProjectId)?.name || record.business)} Â· ${escapeHtml(record.status)}</h3>
      <p>${escapeHtml(record.pillar)} Â· ${escapeHtml(record.location)}${record.people !== undefined ? ` Â· ${escapeHtml(record.people)} people served` : ''}</p>
      ${record.entryType ? `<p>${escapeHtml(record.entryType)} Â· ${escapeHtml(record.date)} Â· Recorded by ${escapeHtml(record.recordedBy)}</p>` : ''}
      ${record.metrics ? `<p>Metrics: ${record.metrics.map(metric => `${escapeHtml(metric.name)}: ${escapeHtml(metric.value)}`).join(' Â· ')}</p>` : ''}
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
  recordTable.innerHTML = '<tr><th>Field project</th><th>People</th><th>Status</th><th>Review</th></tr>' +
    records.map((record, index) => `
      <tr>
        <td>${escapeHtml(fieldProjects.find(project => project.id === record.fieldProjectId)?.name || '')}${record.photo ? `<br><img width="65" src="${escapeHtml(record.photo)}" alt="Submitted photo">` : ''}</td>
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
        <article class="card list-card">
          <div class="admin-card-header">
            <h3>${escapeHtml(inquiry.name)}</h3>
            <span class="muted">${escapeHtml(inquiry.type)} · submitted ${escapeHtml(formatDate(inquiry.submittedAt))}</span>
          </div>
          <p class="preserve-lines">${escapeHtml(inquiry.message)}</p>
          <details class="admin-card-details">
            <summary>Show details</summary>
            ${inquiryDetailsHtml(inquiry, ['type', 'name', 'status', 'message', 'submittedAt'])}
          </details>
          <div class="admin-card-actions">
            <form data-inquiry-status="${escapeHtml(inquiry.id)}">
              <label class="visually-hidden" for="inquiry-status-${escapeHtml(inquiry.id)}">Inquiry status</label>
              <select id="inquiry-status-${escapeHtml(inquiry.id)}" name="status" required ${pendingStatuses.has(inquiry.id) ? 'disabled' : ''}>
                ${!inquiryStatuses.includes(inquiry.status) ? `<option value="" selected disabled>Current status: ${escapeHtml(inquiry.status)}</option>` : ''}
                ${inquiryStatuses.map(status => `<option value="${escapeHtml(status)}" ${status === inquiry.status ? 'selected' : ''}>${escapeHtml(status)}</option>`).join('')}
              </select>
              <button type="submit" class="button-small" ${pendingStatuses.has(inquiry.id) ? 'disabled' : ''}>Save status</button>
            </form>
            ${messageLinkHtml('inquiry', inquiry)}
            ${typeof inquiry.email === 'string' && /^[^\s@]+@[^\s@]+$/.test(inquiry.email.trim())
              ? `<a class="button button-small button-light" href="${escapeHtml(inquiryEmailLink(inquiry.email.trim()))}">Email</a>`
              : '<span class="muted">No valid email address</span>'}
          </div>
        </article>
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

document.querySelectorAll('[data-carousel]').forEach(carousel => {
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
});
