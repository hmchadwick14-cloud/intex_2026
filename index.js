//For the 403 comments:
/*
  comments in this file explain our library imports, setting up ejs files, 
  body parsing, express session, session middleware, user and admin login process,
  checking login credentials against a database, as well as a get and post route.

  for knex and connection to the database look in services/database

  there are also some specific ejs notes on in /views/admin-messages.ejs
*/

//this brings in the required libraries for the website, and assigns them to variables
const express = require('express');
const session = require('express-session');
const PgSessionStore = require('connect-pg-simple')(session);
const { connectionOptions: sessionDbConnection } = require('./services/database');
const crypto = require('crypto');
const path = require('path');
const db = require('./services/database');
const { getPublicImpactMetrics } = require('./services/impactService');
const { emailPattern, hashPassword, verifyPassword, safeNext, requireUser, requireAdmin } = require('./services/auth');
const { createInquiryRateLimiter } = require('./services/inquiryRateLimiter');
const createInquiryRoutes = require('./routes/submissionRoutes');
const createAdminSubmissionRoutes = require('./routes/adminSubmissionRoutes');
const createAdminMessageRoutes = require('./routes/adminMessageRoutes');
const createAdminProjectRoutes = require('./routes/adminProjectRoutes');
const createAdminPageContentRoutes = require('./routes/adminPageContentRoutes');
const createAdminSiteContentRoutes = require('./routes/adminSiteContentRoutes');
const projectService = require('./services/projectService');
const pageContent = require('./services/pageContentService');
const createPartnerMessageRoutes = require('./routes/partnerMessageRoutes');
const conversations = require('./services/conversationService');

function createApp({ sessionSecret = process.env.SESSION_SECRET } = {}) {
  if (!sessionSecret || sessionSecret.length < 32) throw new Error('Set SESSION_SECRET to at least 32 characters.');
  const app = express();
  //this allows us to use ejs and puts our pages in the views folder
  app.set('view engine', 'ejs');
  app.set('views', path.join(__dirname, 'views'));
  //the .urlencoded means that the server can read url encoded data. 
  //the extended:false means the server will not parse nested objects
  //the limit restricts the size of the objects that can be sent in the request
  //this is how we set up the body parsing for incoming requests
  app.use(express.urlencoded({ extended: false, limit: '32kb' }));
  app.use(express.json({ limit: '32kb', type: req => !req.path.endsWith('/image-upload') && !req.path.endsWith('/projects/import') }));
  app.use(express.static(path.join(__dirname, 'public')));

  //this sets up the session for the app. it configures the session secret and cookie settings
  const isProduction = process.env.NODE_ENV === 'production';
  const sessionOptions = {
    secret: sessionSecret,

    name: isProduction ? 'connect.sid' : `srca.dev.${crypto.randomBytes(6).toString('hex')}`,
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: 'lax', maxAge: 8 * 60 * 60 * 1000 }
  };

  if (isProduction) {
    sessionOptions.store = new PgSessionStore({
      conObject: sessionDbConnection,
      createTableIfMissing: true
    });
  }
// this applies the session middleware to the app
  app.use(session(sessionOptions));
  app.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  app.use(async (req, res, next) => {
    const pageByPath = { '/': 'home', '/about': 'about', '/work': 'work', '/impact': 'impact',
      '/projects': 'projects', '/inquiry': 'inquiry', '/login': 'login' };
    if (req.path.startsWith('/api/')) return next();
    const pathname = req.path.replace(/\/+$/, '') || '/';
    const page = pageByPath[pathname];
    try {
      res.locals.sitePageContent = await pageContent.readPublished(db, page ? ['shared', page] : ['shared']);
      const render = res.render.bind(res);
      res.render = (view, locals, callback) => {
        if (typeof locals === 'function') { callback = locals; locals = {}; }
        return render(view, locals || {}, (error, html) => {
          if (error) return callback ? callback(error) : next(error);
          const output = pageContent.renderPublishedHtml(html, res.locals.sitePageContent, page);
          if (callback) return callback(null, output);
          return res.send(output);
        });
      };
      next();
    } catch (error) { next(error); }
  });
  app.use(async (req, res, next) => {
    if (!req.session.csrfToken) req.session.csrfToken = crypto.randomBytes(32).toString('hex');
    res.locals.csrfToken = req.session.csrfToken;
    res.locals.currentUser = null;
    //this checks if the user is logged in using accountId, which is stored in the session
    //This is similar to the 403 isLoggedIn we used in class
    if (req.session.accountId) {
      const account = await db('user_account as u')
        .leftJoin('staff_user as s', 's.userid', 'u.accountid')
        .select('u.accountid', 'u.userfirstname', 'u.userlastname', 'u.useremail', 's.staffrole')
        .where({ 'u.accountid': req.session.accountId, 'u.accountisactive': true }).first();
      if (account) {
        req.user = { id: account.accountid, firstName: account.userfirstname, lastName: account.userlastname,
          email: account.useremail, isAdmin: String(account.staffrole || '').toLowerCase() === 'admin' };
        res.locals.currentUser = req.user;
        // Admins see the admin menu in the site header, with a count of partners waiting for a reply.
        if (req.user.isAdmin) res.locals.adminAwaitingCount = await conversations.countAwaitingThreads(db);
      } else {
        delete req.session.accountId;
      }
    }
    next();
  });
  app.use((req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    const token = req.get('X-CSRF-Token') || (req.body && req.body._csrf);
    if (typeof token !== 'string' || token !== req.session.csrfToken) {
      return res.status(403).send('Invalid or expired request token. Reload the page and try again.');
    }
    next();
  });

  // Limit repeated registration and sign-in attempts.
  const authLimiter = createInquiryRateLimiter({ maxRequests: 20 });

  //this is a get route that will render the login page
  //it also passes parameters to the page for rendering
  app.get('/login', (req, res) => res.render('login', {
    error: null, next: safeNext(req.query.next), mode: req.query.mode === 'register' ? 'register' : 'login', values: {}
  }));
  //this is a post route for registering a new user
  // it checks if the account details are valid and meet requirements, 
  //then adds the user to teh database if the checks all pass
  app.post('/register', authLimiter, async (req, res) => {
    const firstName = String(req.body.firstName || '').trim();
    const lastName = String(req.body.lastName || '').trim();
    const email = String(req.body.email || '').trim().toLowerCase();
    const country = String(req.body.country || '').trim();
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    const next = safeNext(req.body.next);
    if (!firstName || !lastName || `${firstName} ${lastName}`.length > 100 ||
        !emailPattern.test(email) || email.length > 254 || !country || country.length > 255 ||
        password.length < 12 || password.length > 128) {
      return res.status(400).render('login', { error: 'Enter valid account details and a password of 12 to 128 characters.', next, mode: 'register', values: { firstName, lastName, email, country } });
    }
    const passwordhash = await hashPassword(password);
    const account = await db.transaction(async trx => {
      await trx.raw('SELECT pg_advisory_xact_lock(hashtext(?))', [email]);
      if (await trx('user_account').whereRaw('lower(useremail) = ?', [email]).first()) return null;
      const [created] = await trx('user_account').insert({
        userfirstname: firstName, userlastname: lastName, useremail: email, country, passwordhash
      }).returning('accountid');
      return created;
    });
    if (!account) return res.status(409).render('login', { error: 'An account with that email already exists. Sign in instead.', next, mode: 'login', values: { email } });
    req.session.regenerate(err => {
      if (err) return res.status(500).send('Unable to start a session.');
      req.session.accountId = account.accountid;
      res.redirect(next);
    });
  });
  //this is the authentication for logging in, and making an account
  //it queries the database to check if the user exists and if credentials are correct
  
  app.post('/login', authLimiter, async (req, res) => {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = typeof req.body.password === 'string' && req.body.password.length <= 128 ? req.body.password : '';
    const next = safeNext(req.body.next);
    const account = await db('user_account as u').leftJoin('staff_user as s', 'u.accountid', 's.userid')
      .select('u.accountid', 'u.passwordhash', 'u.accountisactive', 's.staffrole')
      .whereRaw('lower(u.useremail) = ?', [email]).first();
      //if the credentials are valid then the user is successfully logged in
    const valid = await verifyPassword(password, account && account.passwordhash);
    if (!account || !valid || !account.accountisactive) {
      return res.status(401).render('login', { error: 'Sign-in failed. Check your credentials.', next, mode: 'login', values: { email } });
    }
    req.session.regenerate(err => {
      if (err) return res.status(500).send('Unable to start a session.');
      req.session.accountId = account.accountid;
      res.redirect(next);
    });
  });
  app.post('/logout', (req, res, next) => req.session.destroy(err => {
    if (err) return next(err);
    res.clearCookie(sessionOptions.name);
    res.redirect('/');
  }));

  app.use('/api/submissions', requireUser, createInquiryRoutes(db));
  app.use('/api/admin', requireAdmin, createAdminSubmissionRoutes(db));
  app.get('/api/site-content/:page', async (req, res) => {
    if (!pageContent.validPage(req.params.page)) return res.status(404).json({ success: false, message: 'Page not found.' });
    res.json({ success: true, content: await pageContent.readPublished(db, [req.params.page]) });
  });
  app.use('/api/admin/site-content', requireAdmin, createAdminPageContentRoutes(db));
  app.get('/', (req, res) => res.render('home'));
  app.get('/home', (req, res) => res.redirect('/'));
 app.get('/about', (req, res) => res.render('about'));
 app.get('/privacy', (req, res) => res.render('privacy'));
for (const page of ['work', 'impact']) {
    app.get(`/${page}`, async (req, res) => {
        const liveImpactMetrics = await getPublicImpactMetrics(db);
        res.render(page, { liveImpactMetrics });
    });
}
  app.get('/projects', async (req, res) => {
    const projects = await db('project as p').join('university_project as u', 'u.project_id', 'p.project_id')
      .join('pillar as pi', 'pi.pillarid', 'p.pillar_id')
      .select('p.project_id', 'p.name', 'p.description', 'pi.pillarname')
      .where({ 'p.publication_status': 'published' }).orderBy('p.project_id');
    res.render('projects', { projects });
  });
  // Details page for one published university project; drafts, archived and unknown projects are a 404.
  app.get('/projects/:id', async (req, res, next) => {
    const id = req.params.id;
    if (!/^[1-9]\d*$/.test(id) || Number(id) > 2147483647) return next();
    const published = () => db('project as p').join('university_project as u', 'u.project_id', 'p.project_id')
      .join('pillar as pi', 'pi.pillarid', 'p.pillar_id').where('p.publication_status', 'published');
    const project = await published().where('p.project_id', Number(id))
      .first('p.project_id', 'p.name', 'p.description', 'p.created_at', 'p.image_url', 'p.image_alt_text', 'p.pillar_id', 'pi.pillarname');
    if (!project) return next();
    const related = await published().where('p.pillar_id', project.pillar_id).whereNot('p.project_id', project.project_id)
      .select('p.project_id', 'p.name').orderBy('p.project_id').limit(3);
    // Only show images from this site or a secure web address.
    const imageUrl = typeof project.image_url === 'string' && /^(\/(?!\/)|https:\/\/)/.test(project.image_url) ? project.image_url : null;
    res.render('project-detail', { project, related, imageUrl });
  });
  // Get Involved (/inquiry) is the general inquiry form; /apply (opened from a project's Get Involved button) is the project application form.
  // Both submit to /api/submissions, which saves an inquiry or a project application.
  const renderInquiryForm = mode => async (req, res) => {
    if (mode === 'general' && req.query.universityProjectId) {
      return res.redirect(`/apply?universityProjectId=${encodeURIComponent(req.query.universityProjectId)}`);
    }
    const [projects, pillars] = await Promise.all([
      db('project as p').join('university_project as u', 'u.project_id', 'p.project_id')
        .select('p.project_id', 'p.name')
        .where('p.publication_status', 'published').orderBy('p.project_id'),
      db('pillar').select('pillarid', 'pillarname').orderBy('pillarid')
    ]);
    res.render('inquiry', { mode, projects, pillars, projectSelection: req.query.universityProjectId });
  };
  app.get('/inquiry', renderInquiryForm('general'));
  app.get('/apply', renderInquiryForm('team'));
  app.get('/admin', requireAdmin, (req, res) => res.redirect('/admin/inquiries'));
  app.use('/admin/messages', requireAdmin, createAdminMessageRoutes(db));
  app.use('/admin/site-content', requireAdmin, createAdminSiteContentRoutes(db));
  app.use('/admin/projects', requireAdmin, createAdminProjectRoutes(db));
  app.get('/admin/:section', requireAdmin, async (req, res, next) => {
    const section = req.params.section;
    if (!['board', 'review', 'records', 'inquiries', 'businesses', 'audit'].includes(section)) return next();
    let board = null;
    if (section === 'board') {
      const [universityProjects, pillars] = await Promise.all([
        projectService.listUniversityProjects(db), projectService.listPillars(db)
      ]);
      board = { universityProjects, pillars, statuses: projectService.publicationStatuses, notice: req.session.projectNotice || null };
      delete req.session.projectNotice;
    }
    res.render('admin', { section, board });
  });
  app.get('/partner', requireUser, async (req, res) => {
    const [inquiries, applications, inquirySupport, inquiryPillars, applicationSupport, profile] = await Promise.all([
      db('inquiry as i').join('contact_profile as c', 'c.contact_id', 'i.contact_id')
        .where('c.account_id', req.user.id)
        .select('i.inquiryid', 'i.inquirytype', 'i.inquirystatus', 'i.message_body', 'i.inquirydate', 'i.givingrange', 'i.sourcepage')
        .orderBy('i.inquirydate', 'desc'),
      db('project_application as a').join('contact_profile as c', 'c.contact_id', 'a.contact_id')
        .join('project as p', 'p.project_id', 'a.university_project_id')
        .where('c.account_id', req.user.id)
        .select('a.applicationid', 'a.applicationstatus', 'a.inquirytype', 'a.givingrange', 'a.projectplan', 'a.assistanceneeded', 'a.otherdetails', 'a.submittedat', 'a.sourcepage', 'p.name')
        .orderBy('a.submittedat', 'desc'),
      db('inquiry_support as s').join('inquiry as i', 'i.inquiryid', 's.inquiryid')
        .join('contact_profile as c', 'c.contact_id', 'i.contact_id')
        .where('c.account_id', req.user.id).select('s.inquiryid', 's.supporttype'),
      db('inquiry_pillar_interest as ip').join('inquiry as i', 'i.inquiryid', 'ip.inquiryid')
        .join('contact_profile as c', 'c.contact_id', 'i.contact_id').join('pillar as p', 'p.pillarid', 'ip.pillarid')
        .where('c.account_id', req.user.id).select('ip.inquiryid', 'p.pillarname'),
      db('project_application_support as s').join('project_application as a', 'a.applicationid', 's.applicationid')
        .join('contact_profile as c', 'c.contact_id', 'a.contact_id')
        .where('c.account_id', req.user.id).select('s.applicationid', 's.supporttype'),
      db('contact_profile').where('account_id', req.user.id)
        .select('first_name', 'last_name', 'email', 'phone', 'organization_name', 'organization_role', 'country', 'state_province', 'university_and_program', 'newsletter_opt_in').first()
    ]);
    const threads = await conversations.listPartnerThreads(db, req.user.id);
    const threadSummary = Object.fromEntries(threads.map(thread => [thread.key, thread]));
    res.render('service', { inquiries, applications, inquirySupport, inquiryPillars, applicationSupport, profile, threadSummary });
  });
  app.use('/partner/messages', requireUser, createPartnerMessageRoutes(db));
  app.use((req, res) => res.status(404).render('404'));
  app.use((err, req, res, next) => {
    console.error('Request failed:', err.message || err.code || err.name);
    console.error('Full error:', err);
    if (res.headersSent) return next(err);
    if (req.originalUrl.startsWith('/api/')) return res.status(500).json({ success: false, message: 'Server error. Please try again later.' });
    res.status(500).send('Server error. Please try again later.');
  });
  return app;
}

if (require.main === module) {
  createApp().listen(process.env.PORT || 8080, '127.0.0.1', () => console.log(`Server listening on http://localhost:${process.env.PORT || 8080}`));
}

// Export the factory so tests and the production entry point can create the same app.
module.exports = { createApp };
