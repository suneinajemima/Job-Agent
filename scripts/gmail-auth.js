'use strict';
// One-time setup on your own computer: gets a Gmail refresh token for the GitHub Actions run.
//   node scripts/gmail-auth.js <client id> <client secret>
// Opens nothing by itself: copy the printed URL into your browser, sign in, allow access, and the token is
// printed here. Store it as the GitHub secret GMAIL_REFRESH_TOKEN. It is never written to disk.
// Scopes: read mail (job alerts) and send mail (the digest to yourself). No delete, no modify.
const http = require('node:http');

const [clientId, clientSecret] = process.argv.slice(2);
if (!clientId || !clientSecret) {
  console.error('Usage: node scripts/gmail-auth.js <client id> <client secret>');
  process.exit(1);
}
const SCOPES = ['https://www.googleapis.com/auth/gmail.readonly', 'https://www.googleapis.com/auth/gmail.send'];

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  const code = url.searchParams.get('code');
  if (!code) { res.end(url.searchParams.get('error') || 'Waiting for Google...'); return; }
  const redirect = `http://127.0.0.1:${server.address().port}`;
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirect, grant_type: 'authorization_code' }),
  });
  const j = await r.json();
  if (!j.refresh_token) {
    res.end('No refresh token returned. See the terminal.');
    console.error('Google did not return a refresh token:', j.error || '', j.error_description || '');
  } else {
    res.end('Done. You can close this tab and go back to the terminal.');
    console.log('\nGMAIL_REFRESH_TOKEN (add it as a GitHub secret, then clear this window):\n');
    console.log(j.refresh_token);
  }
  server.close();
});

server.listen(0, '127.0.0.1', () => {
  const redirect = `http://127.0.0.1:${server.address().port}`;
  const auth = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  auth.search = new URLSearchParams({
    client_id: clientId, redirect_uri: redirect, response_type: 'code', scope: SCOPES.join(' '),
    access_type: 'offline', prompt: 'consent',
  }).toString();
  console.log('Open this URL in your browser and allow access:\n');
  console.log(auth.toString());
});
