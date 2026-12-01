const pillars = [
    'Education',
    'Basic Human Needs',
    'Job Creation'
];

// Calculate impact metrics using approved records only.
function calculateImpactMetrics(records) {
    return pillars.map(pillar => {
        const approvedRecords = records.filter(record =>
            record.status === 'Approved' &&
            record.pillar === pillar
        );

        const peopleServed = approvedRecords.reduce(
            (total, record) => {
                const people = Number(record.people || 0);

                return total + (
                    Number.isFinite(people) && people >= 0
                        ? people
                        : 0
                );
            },
            0
        );

        return {
            pillar,
            peopleServed
        };
    });
}

module.exports = {
    calculateImpactMetrics
};