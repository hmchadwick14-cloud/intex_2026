const fs = require('node:fs');
const path = require('node:path');
const knex = require('knex');

const connection = {
  host: process.env.PGHOST || 'localhost',
  port: Number(process.env.PGPORT || 5432),
  user: process.env.PGUSER || 'postgres',
  database: process.env.PGDATABASE || 'srca_test',
  password: process.env.PGPASSWORD || undefined
};

if (process.env.NODE_ENV === 'production') {
  connection.ssl = {
    ca: fs.readFileSync(
      path.join(__dirname, '..', 'certs', 'us-east-1-bundle.pem'),
      'utf8'
    ),
    rejectUnauthorized: true
  };
}

module.exports = knex({
  client: 'pg',
  connection
});

module.exports.connectionOptions = connection;