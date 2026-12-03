// Provides database access application services.

const fs = require('node:fs');
const path = require('node:path');
const knex = require('knex');

// Connection settings come from the environment so local and production databases can differ.
const connection = {
  host: process.env.PGHOST || 'localhost',
  port: Number(process.env.PGPORT || 5432),
  user: process.env.PGUSER || 'postgres',
  database: process.env.PGDATABASE || 'srca_test',
  password: process.env.PGPASSWORD
};

// Production TLS verifies the database server using the bundled CA certificate.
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
