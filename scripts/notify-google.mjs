import { createSign } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const account = JSON.parse(process.env.GOOGLE_INDEXING_SERVICE_ACCOUNT);
const statePath = '.indexing-cache/notified.json';
const previous = await readFile(statePath,'utf8').then(JSON.parse).catch(error => {
  if (error.code !== 'ENOENT') throw error;
  return {};
});
const liveUrl = 'https://furasapp.com/job-index-state.json';
const desired = JSON.parse(await readFile('dist/job-index-state.json','utf8'));
const changed = [...new Set([...Object.keys(desired), ...Object.keys(previous)])]
  .filter(url => desired[url] !== previous[url]);
if (!changed.length) process.exit(0);

async function requests(url, init) {
  const result = await fetch(url, {...init, signal: AbortSignal.timeout(15000)});
  if (!result.ok) throw new Error(new URL(url).hostname + ' returned HTTP ' + result.status);
  return result;
}

// Wait for Pages and its cache to serve the version that just deployed.
let liveMatches = false;
for (let attempt = 0; attempt < 6; attempt++) {
  const current = await requests(liveUrl + '?run=' + process.env.GITHUB_RUN_ID + '-' + attempt)
    .then(response => response.json()).catch(() => null);
  if (current && JSON.stringify(current) === JSON.stringify(desired)) {
    liveMatches = true;
    break;
  }
  await new Promise(resolve => setTimeout(resolve, 5000));
}
if (!liveMatches) throw new Error('Published sitemap state has not reached the custom domain');

const tokenUrl = 'https://oauth2.googleapis.com/token';
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
const now = Math.floor(Date.now()/1000);
const jwt = [
  encode({alg:'RS256',typ:'JWT'}),
  encode({iss:account.client_email,scope:'https://www.googleapis.com/auth/indexing',aud:tokenUrl,iat:now,exp:now+300}),
].join('.');
const signature = createSign('RSA-SHA256').update(jwt).sign(account.private_key,'base64url');
const credentials = await requests(tokenUrl, {method:'POST',body:new URLSearchParams({
  grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion:jwt + '.' + signature,
})}).then(result => result.json());
for (const url of changed) {
  if (!/^https:\/\/furasapp\.com\/(?:ar\/)?jobs\/[0-9a-f-]{36}\/$/.test(url)) throw new Error('Unexpected indexing URL');
  await requests('https://indexing.googleapis.com/v3/urlNotifications:publish', {
    method:'POST',headers:{Authorization:'Bearer ' + credentials.access_token,'Content-Type':'application/json'},
    body:JSON.stringify({url,type:desired[url] ? 'URL_UPDATED' : 'URL_DELETED'}),
  });
}
await mkdir('.indexing-cache',{recursive:true});
await writeFile(statePath,JSON.stringify(desired));
console.log('Sent ' + changed.length + ' Google Indexing API notifications');
