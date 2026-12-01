const express = require('express');
const path = require('path');

const app = express();
const port = process.env.PORT || 3000;

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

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

app.get(['/admin', '/field'], (req, res) => {
  res.render(req.path.slice(1));
});

app.use((req, res) => {
  res.status(404).render('404');
});

app.listen(port, () => {
  console.log(`Server listening on http://localhost:${port}`);
});