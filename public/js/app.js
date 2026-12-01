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

document.querySelectorAll('[data-metrics]').forEach(container => {
  container.innerHTML = pillars.map(pillar => {
    const people = records
      .filter(record => record.status === 'Approved' && record.pillar === pillar)
      .reduce((total, record) => total + Number(record.people || 0), 0);
    return `<article class="card metric-card"><span class="metric">${people}</span>${pillar} · people served</article>`;
  }).join('');
});

document.querySelectorAll('[data-project-options]').forEach(select => {
  select.innerHTML = projects.map(project => `<option>${project.name}</option>`).join('');
});

document.querySelectorAll('[data-pillar-options]').forEach(select => {
  select.innerHTML = pillars.map(pillar => `<option>${pillar}</option>`).join('');
});

document.querySelectorAll('[data-project-list]').forEach(container => {
  container.innerHTML = projects.map((project, index) => `
    <article class="card">
      <small>${project.pillar}</small>
      <h3>${project.name}</h3>
      <p>${project.desc}</p>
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
  inquiryForm.addEventListener('submit', event => {
    event.preventDefault();
    inquiries.push(Object.fromEntries(new FormData(inquiryForm)));
    write('inquiries', inquiries);
    inquiryForm.reset();
    alert('Saved on this device.');
  });
}

const projectForm = document.querySelector('#project-form');
if (projectForm) {
  projectForm.addEventListener('submit', event => {
    event.preventDefault();
    projects.push(Object.fromEntries(new FormData(projectForm)));
    write('projects', projects);
    projectForm.reset();
    alert('Project published.');
  });
}

const taskForm = document.querySelector('#task-form');
if (taskForm) {
  taskForm.addEventListener('submit', event => {
    event.preventDefault();
    tasks.push(Object.fromEntries(new FormData(taskForm)));
    write('tasks', tasks);
    taskForm.reset();
    alert('Task assigned to the demo field worker.');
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
  const renderInquiries = () => {
    const filter = inquiryFilter.value.toLowerCase();
    inquiryList.innerHTML = inquiries
      .filter(inquiry => Object.values(inquiry).join(' ').toLowerCase().includes(filter))
      .map(inquiry => `
        <div class="card">
          <b>${escapeHtml(inquiry.type)} · ${escapeHtml(inquiry.name)}</b>
          <p>${escapeHtml(inquiry.email)} · ${escapeHtml(inquiry.project)}</p>
          <p>${escapeHtml(inquiry.message)}</p>
          <p class="muted">Suggested routing (rule-based demo): ${escapeHtml(inquiry.type)}</p>
        </div>
      `).join('');
  };
  inquiryFilter.addEventListener('input', renderInquiries);
  renderInquiries();
}

const taskList = document.querySelector('[data-task-list]');
if (taskList) {
  taskList.innerHTML = tasks.length
    ? tasks.map(task => `<div class="card">${escapeHtml(task.name)} · ${escapeHtml(task.project)} · Due ${escapeHtml(task.due)}</div>`).join('')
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
