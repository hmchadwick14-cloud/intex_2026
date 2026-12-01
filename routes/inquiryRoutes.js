const express = require('express');

const {
    normalizeEmail,
    validateInquiry
} = require('../services/inquiryService');

const {
    createInquiryRateLimiter
} = require('../services/inquiryRateLimiter');

const router = express.Router();

const rateLimiter = createInquiryRateLimiter();

// Validate and rate-limit inquiry submissions on the server.
router.post('/validate', rateLimiter, (req, res) => {
    const inquiry = req.body || {};
    const validation = validateInquiry(inquiry);

    if (!validation.valid) {
        return res.status(400).json({
            success: false,
            errors: validation.errors
        });
    }

    return res.status(200).json({
        success: true,
        email: normalizeEmail(inquiry.email)
    });
});

module.exports = router;