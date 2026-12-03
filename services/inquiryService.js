// Normalize emails to identify repeat contacts consistently.
// Inquiry helpers normalize contact details and validate submitted form data.
function normalizeEmail(email) {
    return String(email ?? '').trim().toLowerCase();
}

// Find an existing contact using their email address.
function findExistingContact(contacts, email) {
    const normalizedEmail = normalizeEmail(email);

    if (!normalizedEmail) return null;

    return contacts.find(contact =>
        normalizeEmail(contact.email) === normalizedEmail
    ) || null;
}

// Validate inquiry data before saving it.
function validateInquiry(inquiry) {
    const errors = [];

    const name = String(inquiry.name ?? '').trim();
    const email = normalizeEmail(inquiry.email);
    const message = String(inquiry.message ?? '').trim();
    const project = String(inquiry.project ?? '').trim();
    const isProjectApplication = project && project !== 'General inquiry';

    if (!name || name.length > 100) {
        errors.push('Enter a valid name.');
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
        || email.length > 254) {
        errors.push('Enter a valid email address.');
    }

    if ((!isProjectApplication && !message) || message.length > 5000) {
        errors.push('Enter a valid message.');
    }

    if (inquiry.contactConsent !== true &&
        inquiry.contactConsent !== 'on') {
        errors.push('Contact consent is required.');
    }

    return {
        valid: errors.length === 0,
        errors
    };
}

// Export validation and normalization for route handlers and tests.
module.exports = {
    normalizeEmail,
    findExistingContact,
    validateInquiry
};