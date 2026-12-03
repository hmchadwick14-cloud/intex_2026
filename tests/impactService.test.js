// Covers impact metric aggregation and public metric retrieval.

const test = require('node:test');
const assert = require('node:assert/strict');

const {
    calculateImpactMetrics
} = require('../services/impactService');

test('Only approved records contribute to impact metrics', () => {
    const records = [
        { pillar: 'Education', status: 'Approved', people: 25 },
        { pillar: 'Education', status: 'Approved', people: 15 },
        { pillar: 'Education', status: 'Pending', people: 100 },
        { pillar: 'Education', status: 'Rejected', people: 50 },
        { pillar: 'Basic Human Needs', status: 'Approved', people: 40 }
    ];

    assert.deepEqual(calculateImpactMetrics(records), [
        { pillar: 'Education', peopleServed: 40 },
        { pillar: 'Basic Human Needs', peopleServed: 40 },
        { pillar: 'Job Creation', peopleServed: 0 }
    ]);
});

test('Empty records return zero metrics', () => {
    const result = calculateImpactMetrics([]);

    assert.ok(result.every(metric => metric.peopleServed === 0));
});

test('Invalid and negative values are excluded', () => {
    const records = [
        { pillar: 'Education', status: 'Approved', people: -10 },
        { pillar: 'Education', status: 'Approved', people: 'abc' }
    ];

    assert.equal(calculateImpactMetrics(records)[0].peopleServed, 0);
});