// Limit repeated inquiry submissions to reduce spam.
// The middleware tracks request windows per client and limits repeated submissions.
function createInquiryRateLimiter({
    maxRequests = 5,
    windowMs = 15 * 60 * 1000
} = {}) {
    const requests = new Map();

    return function inquiryRateLimiter(req, res, next) {
        const now = Date.now();
        const key = req.ip;

        // Remove expired request records.
        for (const [ip, record] of requests) {
            if (now >= record.resetAt) {
                requests.delete(ip);
            }
        }

        let record = requests.get(key);

        if (!record) {
            record = {
                count: 0,
                resetAt: now + windowMs
            };

            requests.set(key, record);
        }

        if (record.count >= maxRequests) {
            res.set(
                'Retry-After',
                String(Math.ceil((record.resetAt - now) / 1000))
            );

            return res.status(429).json({
                success: false,
                message: 'Too many submissions. Please try again later.'
            });
        }

        record.count++;
        next();
    };
}

module.exports = { createInquiryRateLimiter };