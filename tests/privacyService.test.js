// Covers masking personal contact details and removing identifiers from AI input.

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  maskEmail,
  maskPhone,
  prepareInquiryForAI
} = require('../services/privacyService');

test('Masks email addresses', () => {
  assert.equal(
    maskEmail('sarah@example.com'),
    's***@example.com'
  );
});

test('Rejects invalid email input', () => {
  assert.equal(maskEmail('invalid-email'), '');
  assert.equal(maskEmail(null), '');
});

test('Masks phone numbers', () => {
  assert.equal(
    maskPhone('8011234567'),
    '***-***-4567'
  );
});

test('Handles missing phone numbers', () => {
  assert.equal(maskPhone(null), '');
});

test('Removes personal information from AI input', () => {
  const inquiry = {
    name: 'Sarah Miller',
    email: 'sarah@example.com',
    phone: '8011234567',
    message: 'My personal information',
    photo: 'private-photo.jpg',
    type: 'Donor',
    pillars: ['Education'],
    support: ['Funding']
  };

  const result = prepareInquiryForAI(inquiry);

  assert.deepEqual(result, {
    type: 'Donor',
    pillars: ['Education'],
    support: ['Funding']
  });
});

test('Rejects unrecognized AI input categories', () => {
  const result = prepareInquiryForAI({
    type: 'Private information',
    pillars: ['Education', 'Personal address'],
    support: ['Funding', 'Private phone number']
  });

  assert.deepEqual(result, {
    type: 'Other',
    pillars: ['Education'],
    support: ['Funding']
  });
});

test('Handles empty inquiry data safely', () => {
  assert.deepEqual(prepareInquiryForAI(), {
    type: 'Other',
    pillars: [],
    support: []
  });
});

test('Handles null inquiry data safely', () => {
  assert.deepEqual(prepareInquiryForAI(null), {
    type: 'Other',
    pillars: [],
    support: []
  });
});