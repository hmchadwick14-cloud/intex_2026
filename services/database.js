

const fs = require('node:fs');
const path = require('node:path');
//imports knex library for database acces and allows us to query the database
const knex = require('knex');

// This connects us to the database! we used environment variables for the password so that it would 
//stay secure while sharing with others and using AI for coding.
const connection = {
  host: process.env.PGHOST || 'localhost',
  port: Number(process.env.PGPORT || 5432),
  user: process.env.PGUSER || 'postgres',
  database: process.env.PGDATABASE || 'srca_test',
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
