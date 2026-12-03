// Implements the browser-side inquiry tools interactions.

const inquiryStatuses = ['New', 'Contacted', 'In conversation', 'Partner/Donor', 'Closed'];

const inquiryColumns = [
  ['Inquiry type', 'type'], ['Name', 'name'], ['Email', 'email'], ['Phone', 'phone'],
  ['Representing an organization', 'representingOrganization'], ['Organization and role', 'organization'],
  ['Country', 'country'], ['State', 'state'], ['Pillars of interest', 'pillars'],
  ['Type of support', 'support'], ['Giving range', 'givingRange'], ['University and program', 'university'],
  ['University project', 'universityProjectId'], ['Project completion plan', 'projectPlan'], ['Assistance needed', 'projectAssistance'],
  ['Other project details', 'projectDetails'], ['Message', 'message'], ['Status', 'status'], ['Submitted', 'submittedAt'], ['Owner', 'owner'], ['Admin message', 'adminMessage'], ['Newsletter opt-in', 'newsletter'],
  ['Contact consent', 'contactConsent'], ['Source page', 'sourcePage'], ['Funding plan (legacy)', 'funding'],
  ['Inquiry status', 'workflowStatus'], ['Owner', 'ownerName'], ['Staff notes', 'staffNotes'],
  ['Additional contacts', 'additionalContacts'], ['Admin response', 'responded'],
  ['Project updates', 'projectUpdates'], ['Project requests and milestones', 'projectFollowups']
];

const inquiryWorkflowStatuses = inquiryStatuses;
const staffInquiryFields = ['workflowStatus', 'ownerName', 'staffNotes', 'additionalContacts', 'responded', 'projectUpdates', 'projectFollowups'];

// Inquiry helpers derive display state, filter records, and prepare safe CSV exports.
function inquiryValues(inquiry, field) {
  const value = inquiry[field];
  if (field === 'universityProjectId') return [(typeof universityProjects !== 'undefined' && universityProjects.find(project => project.id === value)?.name) || value].filter(Boolean);
  if (field === 'contactConsent' || field === 'newsletter') return [value && value !== 'false' ? 'Yes' : 'No'];
  if (field === 'workflowStatus') return [value || 'New'];
  if (field === 'responded') return [value === true ? 'Responded' : 'Not responded'];
  if (field === 'additionalContacts') return (Array.isArray(value) ? value : []).map(contact =>
    [contact.name, contact.email, contact.phone].filter(Boolean).join(' · '));
  if (field === 'projectUpdates' || field === 'projectFollowups') return (Array.isArray(value) ? value : []).map(entry => JSON.stringify(entry));
  return (Array.isArray(value) ? value : [value]).filter(item => item !== undefined && item !== null && item !== '').map(String);
}

function inquiryResponseState(inquiry, now = new Date()) {
  if (inquiry.responded === true) return 'responded';
  if (!inquiry.submittedAt) return 'unknown';
  const submitted = new Date(inquiry.submittedAt);
  if (Number.isNaN(submitted.getTime()) || Number.isNaN(now.getTime())) return 'unknown';
  const deadline = new Date(submitted.getFullYear(), submitted.getMonth(), submitted.getDate(), 12);
  let weekdays = 0;
  while (weekdays < 5) {
    deadline.setDate(deadline.getDate() + 1);
    if (deadline.getDay() !== 0 && deadline.getDay() !== 6) weekdays++;
  }
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
  return today >= deadline ? 'overdue' : 'waiting';
}

function inquiriesForEmail(inquiries, email) {
  const normalized = String(email || '').trim().toLowerCase();
  return normalized ? inquiries.filter(inquiry =>
    String(inquiry.email || '').trim().toLowerCase() === normalized) : [];
}

function approvedProjectApplications(applications) {
  return applications.map((application, index) => ({ inquiry: application, index }))
    .filter(({ inquiry }) => inquiry.status === 'Approved' && inquiry.universityProjectId);
}

function projectRecipients(accepted, project, recipient) {
  return accepted.filter(({ inquiry, index }) => inquiry.universityProjectId === project &&
    (recipient === 'all' || recipient === String(index)));
}

function filterInquiries(inquiries, query, field, filters = {}, columns = inquiryColumns) {
  const search = query.trim().toLowerCase();
  return inquiries.filter(inquiry => {
    const fields = field ? [field] : columns.map(([, key]) => key);
    const matchesSearch = !search || fields.some(key =>
      inquiryValues(inquiry, key).some(value => value.toLowerCase().includes(search)));
    return matchesSearch && Object.entries(filters).every(([key, selected]) => {
      const values = inquiryValues(inquiry, key);
      return !selected.length || (values.length ? values.some(value => selected.includes(value)) : selected.includes(''));
    });
  });
}

function csvCell(value) {
  let text = String(value ?? '');
  if (/^[\s]*[=+\-@\t\r\n]/.test(text)) text = "'" + text;
  return `"${text.replace(/"/g, '""')}"`;
}

function inquiriesToCsv(inquiries, columns = inquiryColumns) {
  const rows = inquiries.map(inquiry => columns.map(([, field]) =>
    csvCell(inquiryValues(inquiry, field).join('; '))
  ).join(','));
  return [columns.map(([label]) => csvCell(label)).join(','), ...rows].join('\r\n');
}

const applicationColumns = [
  ['University project', 'project'], ['Name', 'name'], ['Email', 'email'], ['Phone', 'phone'], ['Status', 'status'],
  ['Applicant type', 'type'], ['Organization and role', 'organization'], ['University and program', 'university'],
  ['Country', 'country'], ['State', 'state'], ['Type of support', 'support'], ['Giving range', 'givingRange'],
  ['Project completion plan', 'projectPlan'], ['Assistance needed', 'projectAssistance'], ['Other project details', 'projectDetails'],
  ['Contact consent', 'contactConsent'], ['Submitted', 'submittedAt']
];

function applicationsToCsv(applications) {
  return inquiriesToCsv(applications, applicationColumns);
}

function recordsToCsv(records) {
  const rows = records.map(record => typeof record === 'string' ? { name: record } : record);
  const fields = [...new Set(rows.flatMap(row => Object.keys(row)))];
  return [fields.map(csvCell).join(','), ...rows.map(row => fields.map(field => {
    const value = row[field];
    return csvCell(value !== null && typeof value === 'object' ? JSON.stringify(value) : value);
  }).join(','))].join('\r\n');
}

function downloadCsv(csv, filename) {
  const url = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

if (typeof module !== 'undefined') module.exports = { inquiryStatuses, inquiryColumns, inquiryValues, inquiriesForEmail, filterInquiries, inquiriesToCsv, applicationsToCsv, inquiryResponseState, recordsToCsv, approvedProjectApplications, projectRecipients };
