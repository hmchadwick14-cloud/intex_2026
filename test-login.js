const { createApp } = require('./index');
const http = require('http');

const app = createApp({ sessionSecret: 'test-session-secret-at-least-32-characters-long-yes' });
const server = http.createServer(app);

server.listen(8081, '127.0.0.1', () => {
  console.log('Test server listening on http://localhost:8081');
  
  // Test the login endpoint
  const postData = JSON.stringify({
    email: 'thesallyspecial@gmail.com',
    password: 'test123'  // wrong password but we want to see if it even connects
  });

  const options = {
    hostname: 'localhost',
    port: 8081,
    path: '/login',
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'Content-Length': Buffer.byteLength(postData)
    }
  };

  const req = http.request(options, (res) => {
    console.log('\n✅ Got response from /login!');
    console.log('Status:', res.statusCode);
    
    let data = '';
    res.on('data', chunk => data += chunk);
    res.on('end', () => {
      console.log('Response length:', data.length, 'chars');
      if (res.statusCode === 500) {
        console.log('❌ Got 500 error');
      } else if (res.statusCode === 401) {
        console.log('✅ Got 401 (expected for wrong password)');
      }
      server.close();
      process.exit(0);
    });
  });

  req.on('error', (err) => {
    console.error('❌ Request error:', err.message);
    server.close();
    process.exit(1);
  });

  req.write('email=thesallyspecial@gmail.com&password=test123');
  req.end();
});
