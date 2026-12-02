const fs = require('node:fs');
const path = require('node:path');
const knex = require('knex');

const connection = {
  host: process.env.PGHOST || 'x',
  port: Number(process.env.PGPORT || 5432),
  user: process.env.PGUSER || 'x',
  database: process.env.PGDATABASE || 'x',
  password: process.env.PGPASSWORD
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