// Provides impact application services.

const pillars = [
    'Education',
    'Basic Human Needs',
    'Job Creation'
];

// Calculate impact metrics using approved records only.
// Metric calculation aggregates project records into public impact totals.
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

// Database access supplies the records used by the public impact summary.
async function getPublicImpactMetrics(db) {
    const records = await db('field_entry as fe')
        .join('field_entry_metric as fm',
            'fe.entryid', 'fm.entryid')
        .join('field_project as fp',
            'fe.field_project_id', 'fp.project_id')
        .join('project as pr',
            'fp.project_id', 'pr.project_id')
        .join('pillar as p',
            'pr.pillar_id', 'p.pillarid')
        .where('fe.reviewstatus', 'approved')
        .where('fe.is_public', true)
        .where('pr.publication_status', 'published')
        .whereRaw('LOWER(fm.metrictype) = ?', ['people served'])
        .select(
            'p.pillarname as pillar',
            'fm.metricvalue as people'
        );

    return calculateImpactMetrics(
        records.map(record => ({
            ...record,
            status: 'Approved'
        }))
    );
}

module.exports = {
    calculateImpactMetrics,
    getPublicImpactMetrics
};