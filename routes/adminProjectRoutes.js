// Defines HTTP endpoints for administrative  projects.

const express = require('express');
const projects = require('../services/projectService');
const { logAdminChange } = require('../services/auditService');

// Add and edit university projects from the admin University projects page. Mounted at /admin/projects behind requireAdmin.
// Forms post here and redirect back to the matching University projects tab with a notice.
// Route registration groups the endpoints for this feature behind shared database access and middleware.
module.exports = db => {
  const router = express.Router();
  const isValidId = value => /^[1-9]\d*$/.test(value) && Number(value) <= 2147483647;

  const checkProject = async (body, exceptId = null) => {
    const pillarIds = (await projects.listPillars(db)).map(pillar => pillar.id);
    const { project, errors } = projects.validateProject(body, pillarIds);
    if (!errors.length && await projects.findNameClash(db, project.name, exceptId)) {
      errors.push('Another university project already has that name.');
    }
    return { project, errors };
  };

  router.post('/', async (req, res) => {
    const { project, errors } = await checkProject(req.body);
    if (errors.length) {
      req.session.projectNotice = { tab: 'add', error: true, text: errors.join(' '), values: project };
      return res.redirect('/admin/board#project-editor');
    }
    const projectId = await projects.createUniversityProject(db, project);
    await logAdminChange(db, { actorId: req.user.id, action: 'create', table: 'university_project', recordId: projectId,
      details: { name: project.name, status: project.status, pillarId: project.pillarId } });
    req.session.projectNotice = {
      tab: 'edit', error: false,
      text: `Added "${project.name}". ${project.status === 'published' ? 'It now appears on the public University Projects page.' : 'It is not shown publicly until you publish it.'}`
    };
    res.redirect('/admin/board#edit-projects');
  });

  router.post('/:id/delete', async (req, res) => {
    const id = req.params.id;
    if (!isValidId(id)) return res.status(404).render('404');
    const result = await projects.deleteUniversityProject(db, Number(id));
    if (!result.found) {
      req.session.projectNotice = { tab: 'edit', error: true, text: 'That project could not be found.' };
    } else if (!result.deleted) {
      req.session.projectNotice = {
        tab: 'edit', error: true,
        text: `"${result.name}" can't be deleted because it has ${result.applicationCount} ${result.applicationCount === 1 ? 'application' : 'applications'}. Set it to Archived to hide it instead.`
      };
    } else {
      await logAdminChange(db, { actorId: req.user.id, action: 'delete', table: 'university_project', recordId: id,
        details: { name: result.name } });
    }
    res.redirect('/admin/board#edit-projects');
  });

  router.post('/:id', async (req, res) => {
    const id = req.params.id;
    if (!isValidId(id)) return res.status(404).render('404');
    const { project, errors } = await checkProject(req.body, Number(id));
    if (errors.length) {
      req.session.projectNotice = { tab: 'edit', projectId: Number(id), error: true, text: errors.join(' '), values: project };
      return res.redirect(`/admin/board#edit-projects`);
    }
    const before = await db('project').where({ project_id: Number(id), project_type: 'university' }).first('name', 'publication_status');
    if (!await projects.updateUniversityProject(db, Number(id), project)) {
      req.session.projectNotice = { tab: 'edit', error: true, text: 'That project could not be found.' };
      return res.redirect('/admin/board#edit-projects');
    }
    await logAdminChange(db, { actorId: req.user.id, action: 'update', table: 'university_project', recordId: id,
      details: { from: before && { name: before.name, status: before.publication_status }, to: { name: project.name, status: project.status, pillarId: project.pillarId } } });
    req.session.projectNotice = { tab: 'edit', projectId: Number(id), error: false, text: `Saved changes to "${project.name}".` };
    res.redirect('/admin/board#edit-projects');
  });

  return router;
};
