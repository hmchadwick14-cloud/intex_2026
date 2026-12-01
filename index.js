const express = require('express');
const path = require('path');
const inquiryRoutes = require('./routes/inquiryRoutes');

const app = express();
const port = process.env.PORT || 3000;

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.use('/api/inquiries', inquiryRoutes);

app.get('/', (req, res) => {
  res.render('home');
});
app.get('/home', (req, res) => {
  res.redirect('/');
});

const publicPages = {
  '/about': 'about',
  '/work': 'work',
  '/impact': 'impact',
  '/projects': 'projects',
  '/inquiry': 'inquiry',
  '/login': 'login'
};

for (const [route, view] of Object.entries(publicPages)) {
  app.get(route, (req, res) => {
    res.render(view);
  });
}

app.get('/admin', (req, res) => res.redirect('/admin/tasks'));
app.get('/admin/:section', (req, res, next) => {
  const section = req.params.section;
  if (!['tasks', 'board', 'review', 'records'].includes(section)) return next();
  res.render('admin', { section });
});

app.get('/service', (req, res) => res.render('service'));

app.use((req, res) => {
  res.status(404).render('404');
});

app.listen(port, () => {
  console.log(`Server listening on http://localhost:${port}`);
});