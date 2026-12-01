function filterInquiries(inquiries, query, field, type) {
  const search = query.trim().toLowerCase();
  return inquiries.filter(inquiry => {
    const values = field ? [inquiry[field]] : Object.values(inquiry);
    return (!type || inquiry.type === type) &&
      (!search || values.some(value => String(value ?? '').toLowerCase().includes(search)));
  });
}

function inquiriesToCsv(inquiries) {
  const columns = [
    ['Name', 'name'],
    ['Email', 'email'],
    ['Inquiry type', 'type'],
    ['Project', 'project'],
    ['Message', 'message'],
    ['Funding plan', 'funding'],
    ['Contact consent', 'contactConsent']
  ];
  const cell = value => {
    let text = String(value ?? '');
    if (/^[\s]*[=+\-@\t\r\n]/.test(text)) text = "'" + text;
    return `"${text.replace(/"/g, '""')}"`;
  };
  const rows = inquiries.map(inquiry => columns.map(([, field]) =>
    cell(field === 'contactConsent' ? (inquiry[field] ? 'Yes' : 'No') : inquiry[field])
  ).join(','));
  return [columns.map(([label]) => cell(label)).join(','), ...rows].join('\r\n');
}

if (typeof module !== 'undefined') module.exports = { filterInquiries, inquiriesToCsv };
