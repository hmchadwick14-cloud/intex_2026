const test = require('node:test');
const assert = require('node:assert/strict');
const { filterInquiries, inquiriesToCsv } = require('../public/js/inquiry-tools');

const inquiries = [
  { name: 'Alice', email: 'alice@example.test', type: 'Donor', project: 'Water', message: 'Help schools', funding: 'Local' },
  { name: 'Bob', email: 'bob@example.test', type: 'Business', project: 'Schools', message: 'Water access' }
];

test('search combines case-insensitive field matches with the inquiry type filter', () => {
  assert.deepEqual(filterInquiries(inquiries, '  WATER ', '', ''), inquiries);
  assert.deepEqual(filterInquiries(inquiries, 'water', 'project', ''), [inquiries[0]]);
  assert.deepEqual(filterInquiries(inquiries, 'water', '', 'Business'), [inquiries[1]]);
  assert.deepEqual(filterInquiries(inquiries, 'water', 'project', 'Business'), []);
  assert.deepEqual(filterInquiries(inquiries, '', 'funding', ''), inquiries);
});

test('CSV escapes special characters and neutralizes spreadsheet formulas', () => {
  const csv = inquiriesToCsv([{
    name: 'Doe, "Jane"', email: 'jane@example.test', type: 'Donor', project: 'Water',
    message: 'First line\nSecond line', funding: ' =1+1', contactConsent: 'on'
  }]);
  assert.equal(csv, '"Name","Email","Inquiry type","Project","Message","Funding plan","Contact consent"\r\n' +
    '"Doe, ""Jane""","jane@example.test","Donor","Water","First line\nSecond line","\' =1+1","Yes"');
  assert.match(inquiriesToCsv([{ name: '\t@formula' }]), /"'\t@formula"/);
  assert.match(inquiriesToCsv([{}]), /"No"$/);
});
