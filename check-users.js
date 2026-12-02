const db = require('./services/database');

console.log('Checking for user accounts...');

db('user_account')
  .select('*')
  .then(users => {
    console.log('User accounts found:', users.length);
    users.forEach(u => {
      console.log('  -', u.useremail, '(active:', u.accountisactive, ')');
    });
    if (users.length === 0) {
      console.log('\n⚠️  No user accounts in database!');
      console.log('You need to create an account first.');
    }
    process.exit(0);
  })
  .catch(err => {
    console.error('Error querying users:', err.message);
    process.exit(1);
  });
