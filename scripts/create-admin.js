const readline = require('node:readline');
const { Writable } = require('node:stream');
const { provisionAdmin, AdminSetupError } = require('../services/adminProvisioning');

async function main() {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new AdminSetupError('Run this command in an interactive terminal.');
  }
  if (!process.env.DB_PASSWORD) {
    throw new AdminSetupError('Set DB_PASSWORD in your terminal before running this command.');
  }

  let muted = false;
  const output = new Writable({
    write(chunk, encoding, callback) {
      if (!muted) process.stdout.write(chunk, encoding);
      callback();
    }
  });
  const rl = readline.createInterface({ input: process.stdin, output, terminal: true });
  const question = text => new Promise(resolve => rl.question(text, resolve));
  const secret = async text => {
    process.stdout.write(text);
    muted = true;
    try { return await question(''); }
    finally { muted = false; process.stdout.write('\n'); }
  };
  let details;
  try {
    details = {
      firstName: await question('First name: '),
      lastName: await question('Last name: '),
      email: await question('Email: '),
      country: await question('Country: '),
      password: await secret('Password (at least 12 characters): ')
    };
    const confirmation = await secret('Confirm password: ');
    if (details.password !== confirmation) throw new AdminSetupError('Passwords do not match.');
  } finally {
    rl.close();
  }

  const db = require('knex')({
    client: 'pg',
    connection: {
      host: process.env.DB_HOST || 'localhost',
      user: process.env.DB_USER || 'postgres',
      password: process.env.DB_PASSWORD,
      database: process.env.DB_NAME || 'srca',
      port: process.env.DB_PORT || 5432
    }
  });
  try {
    await provisionAdmin(db, details);
    console.log('Admin account created. Sign-in is not yet connected to this account.');
  } finally {
    await db.destroy();
  }
}

main().catch(error => {
  console.error('Admin setup failed:', error instanceof AdminSetupError ? error.message :
    `Database error${error.code ? ` (${error.code})` : ''}. Check the connection and database schema.`);
  process.exitCode = 1;
});
