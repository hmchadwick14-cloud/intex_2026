const test = require('node:test');
const assert = require('node:assert/strict');
const { filterInquiries, inquiriesToCsv, inquiryEmailLink, inquiriesForEmail } = require('../public/js/inquiry-tools');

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
  assert.match(csv, /"' =1\+1"$/);
  assert.match(inquiriesToCsv([{ name: '\t@formula' }]), /"'\t@formula"/);
  assert.match(inquiriesToCsv([{ pillars: ['Education', 'Job Creation'], support: ['Funding', 'Mentoring'] }]), /"Education; Job Creation","Funding; Mentoring"/);
  assert.match(inquiriesToCsv([{}]), /"No","No"/);
});

test('response links encode the recipient and inquiry response subject', () => {
  assert.equal(inquiryEmailLink('jane+tag@example.test'),
    'mailto:jane%2Btag@example.test?subject=SRC%26A%20Inquiry%20Response');
});

test('service portal matches only the demo email and drafts include the response', () => {
  assert.deepEqual(inquiriesForEmail(inquiries, '  ALICE@example.test '), [inquiries[0]]);
  assert.deepEqual(inquiriesForEmail(inquiries, ''), []);
  assert.match(inquiryEmailLink('alice@example.test', 'Approved & ready'), /&body=Approved%20%26%20ready$/);
});

test('project application details are searchable and included in CSV exports', () => {
  const application = { project: 'Water', projectPlan: 'Build a pump', projectAssistance: 'Materials', projectDetails: 'Local team' };
  assert.deepEqual(filterInquiries([application], 'pump', 'projectPlan'), [application]);
  assert.deepEqual(filterInquiries([application], 'materials', ''), [application]);
  assert.match(inquiriesToCsv([application]), /"Build a pump","Materials","Local team"/);
});
