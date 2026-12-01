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

const projects = read('projects', [
  { name: 'Education support', pillar: 'Education', desc: 'Help students access learning.' },
  { name: 'Community water access', pillar: 'Basic Human Needs', desc: 'Support safe water infrastructure.' },
  { name: 'Local livelihoods', pillar: 'Job Creation', desc: 'Build sustainable employment opportunities.' }
]);
const records = read('records', []);

document.querySelectorAll('[data-demo-login]').forEach(button => {
  button.addEventListener('click', () => {
    sessionStorage.removeItem('demoEmail');
    sessionStorage.setItem('role', button.dataset.demoLogin);
    window.location.href = '/' + button.dataset.demoLogin;
  });
});

const demoUserLogin = document.querySelector('#demo-user-login');
if (demoUserLogin) {
  demoUserLogin.addEventListener('submit', event => {
    event.preventDefault();
    const email = demoUserLogin.elements.email.value.trim().toLowerCase();
    const users = read('users', []);
    let user = users.find(item => item.email.toLowerCase() === email);
    if (!user) {
      user = { email, role: 'user' };
      try { write('users', [...users, user]); }
      catch { alert('Unable to save the demo user on this device.'); return; }
    }
    sessionStorage.setItem('demoEmail', user.email);
    sessionStorage.setItem('role', user.role);
    window.location.href = user.role === 'admin' ? '/admin' : '/service';
  });
}

document.querySelectorAll('[data-sign-out]').forEach(button => {
  button.addEventListener('click', () => {
    sessionStorage.removeItem('role');
    sessionStorage.removeItem('demoEmail');
    window.location.href = '/login';
  });
});

const pageRole = document.body.dataset.role;
if (pageRole) {
  if ((pageRole === 'admin' && sessionStorage.getItem('role') !== 'admin') ||
      (pageRole === 'user' && !sessionStorage.getItem('demoEmail'))) {
    window.location.replace('/login');
  }
}
if (sessionStorage.getItem('role') === 'admin') {
  document.querySelectorAll('[data-admin-link]').forEach(link => { link.hidden = false; });
}
if (sessionStorage.getItem('demoEmail')) {
  document.querySelectorAll('[data-service-link]').forEach(link => { link.hidden = false; });
}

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
    return `<article class="card metric-card"><span class="metric">${people}</span>${pillar} · people served</article>`;
  }).join('');
*/
});

document.querySelectorAll('[data-project-options]').forEach(select => {
  select.innerHTML = projects.map(project => `<option>${escapeHtml(project.name)}</option>`).join('');
});

document.querySelectorAll('[data-pillar-options]').forEach(select => {
  select.innerHTML = pillars.map(pillar => `<option>${pillar}</option>`).join('');
});

document.querySelectorAll('[data-project-list]').forEach(container => {
  container.innerHTML = projects.map((project, index) => `
    <article class="card">
      <small>${escapeHtml(project.pillar)}</small>
      <h3>${escapeHtml(project.name)}</h3>
      <p>${escapeHtml(project.desc)}</p>
      <button type="button" data-project-index="${index}">Apply to partner</button>
    </article>
  `).join('');
});

document.querySelectorAll('[data-project-index]').forEach(button => {
  button.addEventListener('click', () => {
    sessionStorage.setItem('project', button.dataset.projectIndex);
    sessionStorage.setItem('inquirySource', window.location.pathname);
    window.location.href = '/inquiry';
  });
});

document.addEventListener('click', event => {
  const link = event.target.closest('a[href="/inquiry"]');
  if (link && window.location.pathname !== '/inquiry') sessionStorage.setItem('inquirySource', window.location.pathname);
});

const inquiryProject = document.querySelector('#inquiry-form select[name="project"]');
if (inquiryProject) {
  const selectedIndex = sessionStorage.getItem('project');
  inquiryProject.innerHTML = '<option>General inquiry</option>' +
    projects.map(project => `<option>${escapeHtml(project.name)}</option>`).join('');
  if (selectedIndex !== null) {
    const selected = projects[Number(selectedIndex)];
    if (selected) inquiryProject.value = selected.name;
    sessionStorage.removeItem('project');
  }
}

const inquiries = read('inquiries', []);
const tasks = read('tasks', []);

const inquiryForm = document.querySelector('#inquiry-form');

if (inquiryForm) {
  const inquiryPillars = inquiryForm.querySelector('[data-inquiry-pillars]');
  if (sessionStorage.getItem('demoEmail')) inquiryForm.elements.email.value = sessionStorage.getItem('demoEmail');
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
  inquiryForm.elements.sourcePage.value = source || referrerPath;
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
    const isProject = inquiryProject.value && inquiryProject.value !== 'General inquiry';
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

    const button = inquiryForm.querySelector('button[type="submit"]');
    button.disabled = true;

    try {
      // Validate the inquiry and apply spam protection on the server.
      const response = await fetch('/api/inquiries/validate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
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

      inquiry.email = result.email;

      // Temporary local storage until PostgreSQL is connected.
      try {
        write('inquiries', [...inquiries, inquiry]);
      } catch {
        alert('Unable to save the inquiry on this device.');
        return;
      }

      inquiries.push(inquiry);

      const sourcePage = inquiryForm.elements.sourcePage.value;

      inquiryForm.reset();
      if (sessionStorage.getItem('demoEmail')) inquiryForm.elements.email.value = sessionStorage.getItem('demoEmail');
      inquiryForm.elements.sourcePage.value = sourcePage;
      updateInquiryFields();

      alert('Inquiry validated and saved on this device.');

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

const inquiryDetailsHtml = (inquiry, excluded) => inquiryColumns.filter(([, field]) => !excluded.includes(field))
  .map(([label, field]) => {
    const value = inquiryValues(inquiry, field).join(', ');
    return value ? `<p class="preserve-lines"><strong>${escapeHtml(label)}:</strong> ${escapeHtml(value)}</p>` : '';
  }).join('');

const applications = document.querySelector('[data-applications]');
if (applications) {
  const projectInquiries = inquiries.map((inquiry, index) => ({ inquiry, index }))
    .filter(({ inquiry }) => inquiry.project && inquiry.project !== 'General inquiry');
  applications.innerHTML = projectInquiries.map(({ inquiry, index }) => `
    <details class="card list-card application-card">
      <summary>
        <strong>${escapeHtml(inquiry.name)} · ${escapeHtml(inquiry.project)}</strong>
        <span class="application-contact">Email: ${escapeHtml(inquiry.email || 'Not provided')} · Phone: ${escapeHtml(inquiry.phone || 'Not provided')}</span>
      </summary>
      ${inquiryDetailsHtml(inquiry, ['project', 'name', 'email', 'phone', 'status', 'adminMessage'])}
      <p>Status: <strong data-application-status>${escapeHtml(inquiry.status || 'Pending')}</strong></p>
      <form data-application-response="${index}" class="form-card">
        <label>Message to applicant<textarea name="adminMessage">${escapeHtml(inquiry.adminMessage || '')}</textarea></label>
        <div class="actions">
          <button type="submit" name="action" value="approve" ${inquiry.status === 'Approved' ? 'disabled' : ''}>Approve &amp; draft email</button>
          <button type="submit" name="action" value="message">Save message &amp; draft email</button>
        </div>
        <p class="muted">The email opens as a draft and must be sent manually.</p>
        <p role="status" data-response-status></p>
      </form>
    </details>`).join('') || '<p>No project applications on this device.</p>';
  applications.addEventListener('submit', event => {
    event.preventDefault();
    const form = event.target;
    const inquiry = inquiries[Number(form.dataset.applicationResponse)];
    const message = form.elements.adminMessage.value.trim();
    const action = event.submitter.value;
    const email = String(inquiry.email || '').trim();
    if (!/^[^\s@]+@[^\s@]+$/.test(email)) { alert('A valid applicant email is required to draft a response.'); return; }
    if (action === 'message' && !message) { alert('Enter a message to the applicant.'); return; }
    const updated = { ...inquiry, status: action === 'approve' ? 'Approved' : (inquiry.status || 'Pending'), adminMessage: message };
    const next = inquiries.slice();
    next[Number(form.dataset.applicationResponse)] = updated;
    try { write('inquiries', next); }
    catch { alert('Unable to save the response on this device.'); return; }
    Object.assign(inquiry, updated);
    form.closest('details').querySelector('[data-application-status]').textContent = updated.status;
    if (updated.status === 'Approved') form.querySelector('[value="approve"]').disabled = true;
    form.querySelector('[data-response-status]').textContent = 'Saved locally. Send the email draft to notify the applicant.';
    const body = `Hello ${inquiry.name},\r\n\r\nYour application for ${inquiry.project} is ${updated.status.toLowerCase()}.\r\n${message ? `\r\n${message}\r\n` : ''}\r\nSRC&A`;
    const link = document.createElement('a');
    link.href = inquiryEmailLink(email, body);
    link.click();
  });
}

const serviceSubmissions = document.querySelector('[data-service-submissions]');
if (serviceSubmissions) {
  const email = sessionStorage.getItem('demoEmail') || '';
  document.querySelector('[data-service-email]').textContent = email;
  const matches = inquiriesForEmail(inquiries, email);
  serviceSubmissions.innerHTML = matches.map(inquiry => `
    <article class="card list-card">
      <h3>${escapeHtml(inquiry.project && inquiry.project !== 'General inquiry' ? inquiry.project : 'General inquiry')}</h3>
      <p>Status: <strong>${escapeHtml(inquiry.status || 'Pending')}</strong></p>
      ${inquiry.adminMessage ? `<p class="preserve-lines"><strong>Admin message:</strong> ${escapeHtml(inquiry.adminMessage)}</p>` : ''}
      ${inquiryDetailsHtml(inquiry, ['status', 'adminMessage'])}
    </article>`).join('') || '<p>No inquiries or applications found for this demo email on this device.</p>';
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
  const dropdownFields = new Set(['type', 'representingOrganization', 'country', 'state', 'givingRange', 'project']);
  inquiryColumns.forEach(([label, field]) => {
    searchField.add(new Option(label, field));
    if (!dropdownFields.has(field)) return;
    const values = [...new Set(inquiries.flatMap(inquiry => {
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
    return filterInquiries(inquiries, inquiryFilter.value, searchField.value, filters);
  };
  const renderInquiries = () => {
    const matches = getMatches();
    count.textContent = `${matches.length} matching ${matches.length === 1 ? 'inquiry' : 'inquiries'}`;
    exportButton.disabled = matches.length === 0;
    inquiryList.innerHTML = matches
      .map(inquiry => `
        <div class="card list-card">
          <b>${escapeHtml(inquiry.type)} · ${escapeHtml(inquiry.name)}</b>
          ${inquiryDetailsHtml(inquiry, ['type', 'name'])}
          ${typeof inquiry.email === 'string' && /^[^\s@]+@[^\s@]+$/.test(inquiry.email.trim())
            ? `<a class="button button-small" href="${escapeHtml(inquiryEmailLink(inquiry.email.trim()))}">Email response</a>`
            : '<p class="muted">No valid email address available.</p>'}
          <div class="actions">
            <button type="button" class="button-small" data-record-edit="inquiries" data-record-index="${inquiries.indexOf(inquiry)}">Edit</button>
            <button type="button" class="button-small button-light" data-record-delete="inquiries" data-record-index="${inquiries.indexOf(inquiry)}">Delete</button>
          </div>
          <div data-record-editor></div>
        </div>
      `).join('') || '<p>No matching inquiries on this device.</p>';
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
  exportButton.addEventListener('click', () => {
    const csv = inquiriesToCsv(getMatches());
    const url = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'inquiries.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  renderInquiries();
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

const editablePaths = ['/', '/about', '/work', '/impact', '/projects', '/inquiry'];
if (editablePaths.includes(window.location.pathname)) {
  const main = document.querySelector('main');
  const elements = Array.from(main.querySelectorAll('h1, h2, h3, p, figcaption, img'))
    .filter(element => !element.closest('[data-metrics], [data-project-list], form, .notice'));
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

  if (sessionStorage.getItem('role') === 'admin') {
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
