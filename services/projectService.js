// University projects shown on the public University Projects page. Each one is a row in `project`
// (project_type 'university') plus a matching row in `university_project`.

const publicationStatuses = ['published', 'draft', 'archived'];

// Validation and query helpers centralize project rules used by administrative routes.
function validateProject(input, pillarIds) {
  const text = value => (typeof value === 'string' ? value.trim() : '');
  const project = {
    name: text(input.name),
    description: text(input.description),
    pillarId: Number(input.pillarId),
    status: text(input.status) || 'published'
  };
  const errors = [];
  if (!project.name || project.name.length > 255) errors.push('Enter a project name of up to 255 characters.');
  if (!project.description || project.description.length > 5000) errors.push('Enter a description of up to 5,000 characters.');
  if (!pillarIds.includes(project.pillarId)) errors.push('Choose a pillar.');
  if (!publicationStatuses.includes(project.status)) errors.push('Choose whether the project is published, a draft or archived.');
  return { project, errors };
}

function listPillars(db) {
  return db('pillar').select('pillarid as id', 'pillarname as name').orderBy('pillarid');
}

function listUniversityProjects(db) {
  return db('project as p')
    .join('university_project as u', 'u.project_id', 'p.project_id')
    .join('pillar as pi', 'pi.pillarid', 'p.pillar_id')
    .leftJoin('project_application as a', 'a.university_project_id', 'p.project_id')
    .select('p.project_id as id', 'p.name', 'p.description', 'p.pillar_id as pillarId',
      'pi.pillarname as pillar', 'p.publication_status as status', 'p.created_at as createdAt')
    .count('a.applicationid as applicationCount')
    .groupBy('p.project_id', 'pi.pillarname')
    .orderByRaw("CASE p.publication_status WHEN 'published' THEN 0 WHEN 'draft' THEN 1 ELSE 2 END")
    .orderBy('p.name')
    .then(rows => rows.map(row => ({ ...row, applicationCount: Number(row.applicationCount) })));
}

// Another university project already using this name (case-insensitive), if any.
function findNameClash(db, name, exceptId = null) {
  const query = db('project as p').join('university_project as u', 'u.project_id', 'p.project_id')
    .whereRaw('lower(p.name) = lower(?)', [name]);
  if (exceptId) query.whereNot('p.project_id', exceptId);
  return query.first('p.project_id');
}

function createUniversityProject(db, project) {
  return db.transaction(async trx => {
    const [created] = await trx('project').insert({
      name: project.name, description: project.description, pillar_id: project.pillarId,
      publication_status: project.status, project_type: 'university'
    }).returning('project_id');
    await trx('university_project').insert({ project_id: created.project_id });
    return created.project_id;
  });
}

async function updateUniversityProject(db, id, project) {
  const updated = await db('project')
    .where({ project_id: id, project_type: 'university' })
    .update({ name: project.name, description: project.description, pillar_id: project.pillarId, publication_status: project.status });
  return updated > 0;
}

// Deletes a university project that nobody has applied to. Projects with applications are kept,
// because deleting them would remove partners' applications and message threads; archive those instead.
function deleteUniversityProject(db, id) {
  return db.transaction(async trx => {
    const project = await trx('project').where({ project_id: id, project_type: 'university' }).forUpdate().first('name');
    if (!project) return { found: false };
    const { count } = await trx('project_application').where('university_project_id', id).count('applicationid as count').first();
    if (Number(count) > 0) return { found: true, name: project.name, applicationCount: Number(count) };
    await trx('project').where('project_id', id).del();
    return { found: true, name: project.name, deleted: true };
  });
}

module.exports = {
  publicationStatuses, validateProject, listPillars, listUniversityProjects,
  findNameClash, createUniversityProject, updateUniversityProject, deleteUniversityProject
};
