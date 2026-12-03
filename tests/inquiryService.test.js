// Covers inquiry normalization and validation for accepted and rejected submissions.

const test = require('node:test');
const assert = require('node:assert/strict');

const {
    normalizeEmail,
    findExistingContact,
    validateInquiry
} = require('../services/inquiryService');

const contacts = [
    { id: 1, name: 'Sarah', email: 'sarah@example.com' },
    { id: 2, name: 'Daniel', email: 'daniel@example.com' }
];

const validInquiry = {
    name: 'Sarah Miller',
    email: 'sarah@example.com',
    message: 'I would like to support education.',
    contactConsent: 'on'
};

test('Normalizes email addresses', () => {
    assert.equal(
        normalizeEmail('  SARAH@Example.COM  '),
        'sarah@example.com'
    );
});

test('Detects an existing contact by email', () => {
    const contact = findExistingContact(
        contacts,
        ' SARAH@example.com '
    );

    assert.equal(contact.id, 1);
});

test('Returns null for a new contact', () => {
    assert.equal(
        findExistingContact(contacts, 'new@example.com'),
        null
    );
});

test('Accepts a valid inquiry', () => {
    assert.equal(
        validateInquiry(validInquiry).valid,
        true
    );
});

test('Rejects an invalid email', () => {
    assert.equal(
        validateInquiry({
            ...validInquiry,
            email: 'invalid-email'
        }).valid,
        false
    );
});

test('Rejects an empty message', () => {
    assert.equal(
        validateInquiry({
            ...validInquiry,
            message: '   '
        }).valid,
        false
    );
});

test('Accepts a project application without a message but still limits provided messages', () => {
    assert.equal(validateInquiry({ ...validInquiry, project: 'Education support', message: '' }).valid, true);
    assert.equal(validateInquiry({ ...validInquiry, project: 'General inquiry', message: '' }).valid, false);
    assert.equal(validateInquiry({ ...validInquiry, project: 'Education support', message: 'a'.repeat(5001) }).valid, false);
});

test('Rejects an inquiry without consent', () => {
    assert.equal(
        validateInquiry({
            ...validInquiry,
            contactConsent: false
        }).valid,
        false
    );
});

test('Rejects an excessively long message', () => {
    assert.equal(
        validateInquiry({
            ...validInquiry,
            message: 'a'.repeat(5001)
        }).valid,
        false
    );
});