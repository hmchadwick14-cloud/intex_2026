const db = require('./services/database');

console.log('Testing database connection...');
console.log('Connection config:', {
  host: process.env.PGHOST || 'localhost',
  port: process.env.PGPORT || 5432,
  user: process.env.PGUSER || 'postgres',
  database: process.env.PGDATABASE || 'srca_test',
  password: process.env.PGPASSWORD ? '***set***' : 'undefined (will use pgpass)'
});

db.raw('SELECT 1 as test')
  .then(result => {
    console.log('✅ Database connection SUCCESS!');
    console.log('Result:', result.rows);
    process.exit(0);
  })
  .catch(err => {
    console.error('❌ Database connection FAILED!');
    console.error('Error:', err.message);
    console.error('Code:', err.code);
    console.error('Full error:', err);
    process.exit(1);
  });
