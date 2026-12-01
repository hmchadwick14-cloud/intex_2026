const pillars = ['Education', 'Basic Human Needs', 'Job Creation'];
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
    sessionStorage.setItem('role', button.dataset.demoLogin);
    window.location.href = '/' + button.dataset.demoLogin;
  });
});

document.querySelectorAll('[data-sign-out]').forEach(button => {
  button.addEventListener('click', () => {
    sessionStorage.removeItem('role');
    window.location.href = '/login';
  });
});

const pageRole = document.body.dataset.role;
if (pageRole) {
  if (sessionStorage.getItem('role') !== pageRole) {
    window.location.replace('/login');
  }
}
if (sessionStorage.getItem('role') === 'admin') {
  document.querySelectorAll('[data-admin-link]').forEach(link => { link.hidden = false; });
}

document.querySelectorAll('[data-metrics]').forEach(container => {
  container.innerHTML = pillars.map(pillar => {
    const people = records
      .filter(record => record.status === 'Approved' && record.pillar === pillar)
      .reduce((total, record) => total + Number(record.people || 0), 0);
    return `<article class="card metric-card"><span class="metric">${people}</span>${pillar} · people served</article>`;
  }).join('');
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
    window.location.href = '/inquiry';
  });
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

document.querySelectorAll('[data-project-options]').forEach(select => {
  const routeName = window.location.pathname;
  if (routeName === '/inquiry') {
    select.innerHTML = '<option>General inquiry</option>' +
      projects.map(project => `<option>${escapeHtml(project.name)}</option>`).join('');
  } else {
    select.innerHTML = projects.map(project => `<option>${escapeHtml(project.name)}</option>`).join('');
  }
});

const inquiries = read('inquiries', []);
const tasks = read('tasks', []);

const inquiryForm = document.querySelector('#inquiry-form');

if (inquiryForm) {
  inquiryForm.addEventListener('submit', async event => {
    event.preventDefault();

    const inquiry = Object.fromEntries(new FormData(inquiryForm));
    const button = inquiryForm.querySelector('button[type="submit"]');

    button.disabled = true;

    try {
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

      inquiries.push(inquiry);
      write('inquiries', inquiries);

      inquiryForm.reset();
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
    projectForm.scrollIntoView();
    projectForm.elements.name.focus();
  });
}

const applications = document.querySelector('[data-applications]');
if (applications) {
  const projectInquiries = inquiries.filter(inquiry => inquiry.project && inquiry.project !== 'General inquiry');
  applications.innerHTML = projectInquiries.map(inquiry => `
    <article class="card list-card"><h3>${escapeHtml(inquiry.project)}</h3>
      <p>${escapeHtml(inquiry.name)} · ${escapeHtml(inquiry.type)} · ${escapeHtml(inquiry.email)}</p>
      <p class="preserve-lines">${escapeHtml(inquiry.message)}</p>
      ${inquiry.funding ? `<p>Funding plan: ${escapeHtml(inquiry.funding)}</p>` : ''}
    </article>`).join('') || '<p>No project applications on this device.</p>';
}

const reviewRecords = document.querySelector('[data-review-records]');
if (reviewRecords) {
  reviewRecords.innerHTML = records.map((record, index) => `
    <article class="card list-card">
      <h3>${escapeHtml(record.project)} · ${escapeHtml(record.status)}</h3>
      <p>${escapeHtml(record.pillar)} · ${escapeHtml(record.location)} · ${escapeHtml(record.people)} people served</p>
      <p class="preserve-lines">${escapeHtml(record.notes)}</p>
      ${record.photo ? `<img class="review-photo" src="${escapeHtml(record.photo)}" alt="Submitted photo">` : ''}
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
  const typeFilter = document.querySelector('#inquiry-type-filter');
  const searchField = document.querySelector('#inquiry-search-field');
  const exportButton = document.querySelector('#inquiry-export');
  const count = document.querySelector('#inquiry-count');
  const getMatches = () => filterInquiries(inquiries, inquiryFilter.value, searchField.value, typeFilter.value);
  const renderInquiries = () => {
    const matches = getMatches();
    count.textContent = `${matches.length} matching ${matches.length === 1 ? 'inquiry' : 'inquiries'}`;
    exportButton.disabled = matches.length === 0;
    inquiryList.innerHTML = matches
      .map(inquiry => `
        <div class="card list-card">
          <b>${escapeHtml(inquiry.type)} · ${escapeHtml(inquiry.name)}</b>
          <p>${escapeHtml(inquiry.email)} · ${escapeHtml(inquiry.project)}</p>
          <p class="preserve-lines">${escapeHtml(inquiry.message)}</p>
          ${inquiry.funding ? `<p>Funding plan: ${escapeHtml(inquiry.funding)}</p>` : ''}
          <p>Contact consent: ${inquiry.contactConsent ? 'Yes' : 'No'}</p>
        </div>
      `).join('') || '<p>No matching inquiries on this device.</p>';
  };
  inquiryFilter.addEventListener('input', renderInquiries);
  searchField.addEventListener('change', renderInquiries);
  typeFilter.addEventListener('change', renderInquiries);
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

const taskList = document.querySelector('[data-task-list]');
if (taskList) {
  const visibleTasks = tasks.filter(task => task.status !== 'Draft');
  taskList.innerHTML = visibleTasks.length
    ? visibleTasks.map(task => `<div class="card">${escapeHtml(task.name)} · ${escapeHtml(task.project)} · Due ${escapeHtml(task.due)}<p class="preserve-lines">${escapeHtml(task.items || '')}</p></div>`).join('')
    : '<p>No assigned tasks.</p>';
}

const connectionStatus = document.querySelector('[data-connection-status]');
if (connectionStatus) {
  connectionStatus.textContent = `${navigator.onLine ? 'Online' : 'Offline'} · Records saved on this device`;
}

const recordForm = document.querySelector('#record-form');
const myRecords = document.querySelector('[data-my-records]');
if (recordForm) {
  recordForm.addEventListener('submit', async event => {
    event.preventDefault();
    const formData = new FormData(recordForm);
    const record = Object.fromEntries(formData);
    record.status = 'Pending';

    const photoFile = formData.get('photo');
    delete record.photo;
    if (photoFile && photoFile.size) {
      if (!record.photoConsent) {
        alert('Photo consent is required.');
        return;
      }
      try {
        const image = await createImageBitmap(photoFile);
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, 700 / Math.max(image.width, image.height));
        canvas.width = image.width * scale;
        canvas.height = image.height * scale;
        canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
        record.photo = canvas.toDataURL('image/jpeg', 0.65);
      } catch {
        alert('Unable to read photo.');
        return;
      }
    }

    records.push(record);
    write('records', records);
    recordForm.reset();
    window.location.reload();
  });
}

if (myRecords) {
  myRecords.innerHTML = records.length
    ? records.map(record => `
        <div class="card">
          ${escapeHtml(record.project)} · ${escapeHtml(record.status)}
          ${record.feedback ? `<p>${escapeHtml(record.feedback)}</p>` : ''}
        </div>
      `).join('')
    : '<p>No field records submitted.</p>';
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
