// Mask an email address for limited-access displays.
// Masking helpers reduce direct identifiers before data is displayed or shared.
function maskEmail(email) {
  if (typeof email !== 'string') return '';

  const parts = email.trim().split('@');

  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return '';
  }

  return `${parts[0][0]}***@${parts[1]}`;
}

// Mask a phone number, keeping only the last four digits.
function maskPhone(phone) {
  if (typeof phone !== 'string') return '';

  const digits = phone.replace(/\D/g, '');

  if (digits.length < 5) return '****';

  return `***-***-${digits.slice(-4)}`;
}

// Only allow recognized, non-personal categories in AI input.
// AI preparation removes personal details and limits the fields sent onward.
function prepareInquiryForAI(inquiry = {}) {
  if (!inquiry || typeof inquiry !== 'object') inquiry = {};
  const allowedTypes = [
    'Donor',
    'Funder',
    'University',
    'Business',
    'Volunteer',
    'Mentor',
    'Volunteer/Mentor',
    'Other'
  ];

  const allowedPillars = [
    'Education',
    'Basic Human Needs',
    'Job Creation'
  ];

  const allowedSupport = [
    'Funding',
    'Student projects',
    'Mentoring',
    'Expertise',
    'In-kind'
  ];

  return {
    type: allowedTypes.includes(inquiry.type)
      ? inquiry.type
      : 'Other',

    pillars: Array.isArray(inquiry.pillars)
      ? inquiry.pillars.filter(
          pillar => allowedPillars.includes(pillar)
        )
      : [],

    support: Array.isArray(inquiry.support)
      ? inquiry.support.filter(
          support => allowedSupport.includes(support)
        )
      : []
  };
}

module.exports = {
  maskEmail,
  maskPhone,
  prepareInquiryForAI
};