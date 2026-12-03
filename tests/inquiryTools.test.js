// Covers inquiry filtering, response state, recipient selection, and CSV output.

const test = require('node:test');
const assert = require('node:assert/strict');
const { filterInquiries, inquiriesToCsv, applicationsToCsv, inquiriesForEmail, inquiryResponseState, recordsToCsv, approvedProjectApplications, projectRecipients } = require('../public/js/inquiry-tools');

const inquiries = [
  { name: 'Alice', email: 'alice@example.test', type: 'Donor', project: 'Water', message: 'Help schools', funding: 'Local' },
  { name: 'Bob', email: 'bob@example.test', type: 'Business', project: 'Schools', message: 'Water access' }
];

test('search combines field matches with filters, OR within a category and AND across categories', () => {
  assert.deepEqual(filterInquiries(inquiries, '  WATER ', '', {}), inquiries);
  assert.deepEqual(filterInquiries(inquiries, 'water', 'project', {}), [inquiries[0]]);
  assert.deepEqual(filterInquiries(inquiries, 'water', '', { type: ['Business'] }), [inquiries[1]]);
  assert.deepEqual(filterInquiries(inquiries, 'water', 'project', { type: ['Business'] }), []);
  assert.deepEqual(filterInquiries(inquiries, '', '', { type: ['Donor', 'Business'], project: ['Water'] }), [inquiries[0]]);
  assert.deepEqual(filterInquiries(inquiries, '', 'funding', {}), inquiries);
  const multi = [{ name: 'Jane', pillars: ['Education', 'Job Creation'], support: ['Funding', 'Mentoring'] }];
  assert.deepEqual(filterInquiries(multi, '', '', { pillars: ['Job Creation'], support: ['Mentoring'] }), multi);
  assert.deepEqual(filterInquiries(multi, '', '', { pillars: ['Education'], support: ['Expertise'] }), []);
  assert.deepEqual(filterInquiries(inquiries, '', '', { funding: [''] }), [inquiries[1]]);
});

test('CSV escapes special characters and neutralizes spreadsheet formulas', () => {
  const csv = inquiriesToCsv([{
    name: 'Doe, "Jane"', email: 'jane@example.test', type: 'Donor', project: 'Water',
    message: 'First line\nSecond line', funding: ' =1+1', contactConsent: 'on'
  }]);
  assert.match(csv, /"Doe, ""Jane""","jane@example.test"/);
  assert.match(csv, /"First line\nSecond line"/);
  assert.match(csv, /"' =1\+1","New"/);
  assert.match(inquiriesToCsv([{ name: '\t@formula' }]), /"'\t@formula"/);
  assert.match(inquiriesToCsv([{ pillars: ['Education', 'Job Creation'], support: ['Funding', 'Mentoring'] }]), /"Education; Job Creation","Funding; Mentoring"/);
  assert.match(inquiriesToCsv([{}]), /"No","No"/);
});

test('project application details are searchable and included in CSV exports', () => {
  const application = { project: 'Water', projectPlan: 'Build a pump', projectAssistance: 'Materials', projectDetails: 'Local team' };
  assert.deepEqual(filterInquiries([application], 'pump', 'projectPlan'), [application]);
  assert.deepEqual(filterInquiries([application], 'materials', ''), [application]);
  assert.match(inquiriesToCsv([application]), /"Build a pump","Materials","Local team"/);
});

test('response flags count five weekdays after submission and handle missing dates', () => {
  const inquiry = { submittedAt: new Date(2026, 10, 23, 15).toISOString() };
  assert.equal(inquiryResponseState(inquiry, new Date(2026, 10, 27, 23)), 'waiting');
  assert.equal(inquiryResponseState(inquiry, new Date(2026, 10, 30, 0)), 'overdue');
  assert.equal(inquiryResponseState({ ...inquiry, responded: true }, new Date(2026, 10, 30)), 'responded');
  assert.equal(inquiryResponseState({}, new Date(2026, 10, 30)), 'unknown');
  assert.equal(inquiryResponseState({ submittedAt: 'invalid' }), 'unknown');
  assert.equal(inquiryResponseState({ submittedAt: new Date(2026, 10, 28).toISOString() }, new Date(2026, 11, 4)), 'overdue');
});

test('staff tracking can be searched and exported without affecting project status', () => {
  const record = { status: 'Approved', ownerName: 'Alex Smith', staffNotes: ['Discussed materials'], additionalContacts: [{ name: 'Taylor', email: 'taylor@example.test', phone: '' }] };
  assert.deepEqual(filterInquiries([record], '', '', { workflowStatus: ['New'] }), [record]);
  assert.deepEqual(filterInquiries([record], 'materials', 'staffNotes'), [record]);
  assert.deepEqual(filterInquiries([record], 'taylor@example.test', 'additionalContacts'), [record]);
  assert.match(inquiriesToCsv([record]), /"Approved".*"New","Alex Smith","Discussed materials","Taylor · taylor@example.test","Not responded"/);
});

test('collection exports preserve differing fields, nested values, and safe spreadsheet cells', () => {
  const csv = recordsToCsv([{ name: '=Formula', info: ['one', 'two'], count: 0 }, { name: 'Other', extra: 'text' }]);
  assert.equal(csv, '"name","info","count","extra"\r\n"\'=Formula","[""one"",""two""]","0",""\r\n"Other","","","text"');
  assert.equal(recordsToCsv(['Legacy business']), '"name"\r\n"Legacy business"');
});

test('project followups target only approved applications in the selected project', () => {
  const records = [
    { project: 'Water', status: 'Approved' }, { project: 'Water', status: 'Approved' },
    { project: 'Water', status: 'Pending' }, { project: 'Schools', status: 'Approved' },
    { project: 'General inquiry', status: 'Approved' }
  ];
  const accepted = approvedProjectApplications(records);
  assert.deepEqual(projectRecipients(accepted, 'Water', 'all').map(entry => entry.index), [0, 1]);
  assert.deepEqual(projectRecipients(accepted, 'Water', '1').map(entry => entry.index), [1]);
  assert.deepEqual(projectRecipients(accepted, 'Water', '2'), []);
  assert.deepEqual(projectRecipients(accepted, 'Water', '3'), []);
});

test('database inquiry search and export omit legacy-only tracking fields', () => {
  const columns = [['Name', 'name'], ['Status', 'status']];
  const entries = [{ name: 'Example', status: 'Contacted' }];
  assert.deepEqual(filterInquiries(entries, 'new', '', {}, columns), []);
  assert.deepEqual(filterInquiries(entries, 'contacted', '', {}, columns), entries);
  assert.equal(inquiriesToCsv(entries, columns), '"Name","Status"\r\n"Example","Contacted"');
});

test('university application CSV export lists the project, applicant and plan', () => {
  const csv = applicationsToCsv([{ project: 'Water study', name: 'Ana Lee', email: 'ana@example.test', status: 'Approved',
    support: ['funding', 'mentoring'], projectPlan: '=HYPERLINK("x")', contactConsent: true }]);
  const [header, row] = csv.split('\r\n');
  assert.match(header, /^"University project","Name","Email"/);
  assert.match(row, /^"Water study","Ana Lee","ana@example.test"/);
  assert.match(row, /"funding; mentoring"/);
  assert.match(row, /"'=HYPERLINK\(""x""\)"/);
  assert.match(row, /"Yes"/);
});
