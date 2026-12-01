const inquiryColumns = [
  ['Inquiry type', 'type'], ['Name', 'name'], ['Email', 'email'], ['Phone', 'phone'],
  ['Representing an organization', 'representingOrganization'], ['Organization and role', 'organization'],
  ['Country', 'country'], ['State', 'state'], ['Pillars of interest', 'pillars'],
  ['Type of support', 'support'], ['Giving range', 'givingRange'], ['University and program', 'university'],
  ['University project', 'universityProjectId'], ['Project completion plan', 'projectPlan'], ['Assistance needed', 'projectAssistance'],
  ['Other project details', 'projectDetails'], ['Message', 'message'], ['Status', 'status'], ['Admin message', 'adminMessage'], ['Newsletter opt-in', 'newsletter'],
  ['Contact consent', 'contactConsent'], ['Source page', 'sourcePage'], ['Funding plan (legacy)', 'funding']
];

function inquiryValues(inquiry, field) {
  const value = inquiry[field];
  if (field === 'universityProjectId') return [universityProjects.find(project => project.id === value)?.name || value].filter(Boolean);
  if (field === 'contactConsent' || field === 'newsletter') return [value && value !== 'false' ? 'Yes' : 'No'];
  return (Array.isArray(value) ? value : [value]).filter(item => item !== undefined && item !== null && item !== '').map(String);
}

function inquiryEmailLink(email, body = '') {
  const bodyParam = body ? `&body=${encodeURIComponent(body)}` : '';
  return `mailto:${encodeURIComponent(email).replace(/%40/i, '@')}?subject=${encodeURIComponent('SRC&A Inquiry Response')}${bodyParam}`;
}

function inquiriesForEmail(inquiries, email) {
  const normalized = String(email || '').trim().toLowerCase();
  return normalized ? inquiries.filter(inquiry =>
    String(inquiry.email || '').trim().toLowerCase() === normalized) : [];
}

function filterInquiries(inquiries, query, field, filters = {}) {
  const search = query.trim().toLowerCase();
  return inquiries.filter(inquiry => {
    const fields = field ? [field] : inquiryColumns.map(([, key]) => key);
    const matchesSearch = !search || fields.some(key =>
      inquiryValues(inquiry, key).some(value => value.toLowerCase().includes(search)));
    return matchesSearch && Object.entries(filters).every(([key, selected]) => {
      const values = inquiryValues(inquiry, key);
      return !selected.length || (values.length ? values.some(value => selected.includes(value)) : selected.includes(''));
    });
  });
}

function inquiriesToCsv(inquiries) {
  const cell = value => {
    let text = String(value ?? '');
    if (/^[\s]*[=+\-@\t\r\n]/.test(text)) text = "'" + text;
    return `"${text.replace(/"/g, '""')}"`;
  };
  const rows = inquiries.map(inquiry => inquiryColumns.map(([, field]) =>
    cell(inquiryValues(inquiry, field).join('; '))
  ).join(','));
  return [inquiryColumns.map(([label]) => cell(label)).join(','), ...rows].join('\r\n');
}

if (typeof module !== 'undefined') module.exports = { inquiryColumns, inquiryValues, inquiryEmailLink, inquiriesForEmail, filterInquiries, inquiriesToCsv };
