// Covers request-window limits and client separation in the inquiry rate limiter.

const test = require('node:test');
const assert = require('node:assert/strict');

const {
    createInquiryRateLimiter
} = require('../services/inquiryRateLimiter');

function simulateRequest(limiter, ip) {
    const req = { ip };

    const result = {
        allowed: false,
        status: 200,
        headers: {}
    };

    const res = {
        set(name, value) {
            result.headers[name] = value;
            return this;
        },
        status(code) {
            result.status = code;
            return this;
        },
        json(body) {
            result.body = body;
            return this;
        }
    };

    limiter(req, res, () => {
        result.allowed = true;
    });

    return result;
}

test('Allows the first five submissions', () => {
    const limiter = createInquiryRateLimiter();

    for (let i = 0; i < 5; i++) {
        const result = simulateRequest(limiter, '192.0.2.1');
        assert.equal(result.allowed, true);
    }
});

test('Blocks the sixth submission with HTTP 429', () => {
    const limiter = createInquiryRateLimiter();

    for (let i = 0; i < 5; i++) {
        simulateRequest(limiter, '192.0.2.1');
    }

    const result = simulateRequest(limiter, '192.0.2.1');

    assert.equal(result.allowed, false);
    assert.equal(result.status, 429);
    assert.ok(Number(result.headers['Retry-After']) > 0);
});

test('Tracks different IP addresses separately', () => {
    const limiter = createInquiryRateLimiter({
        maxRequests: 1
    });

    assert.equal(
        simulateRequest(limiter, '192.0.2.1').allowed,
        true
    );

    assert.equal(
        simulateRequest(limiter, '192.0.2.1').allowed,
        false
    );

    assert.equal(
        simulateRequest(limiter, '192.0.2.2').allowed,
        true
    );
});