const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const pages = ['index.html', 'index-ar.html', 'facebook/index.html', 'instagram/index.html', 'tiktok/index.html', 'download/index.html'];
for (const page of pages) {
  const html = fs.readFileSync(path.join(root, page), 'utf8');
  assert(!/onclick="[^"]*fbq/.test(html), page + ': no duplicate inline conversion');
  const scripts = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  const script = scripts.find(s => s.includes('CAPI_FN_URL'));
  const tracking = script.slice(script.indexOf('const CAPI_FN_URL'));
  for (const android of [true, false]) {
    const events = [], requests = [];
    const links = Array.from({length: 2}, () => ({style:{}, href:'', addEventListener(_, fn) { this.click = fn; }}));
    const context = {URL, URLSearchParams, navigator:{userAgent:android?'Android':'iPhone'},
      window:{location:{href:'https://furasapp.com/',search:''}},
      document:{cookie:'_fbp=browser; _fbc=click', querySelectorAll:()=>links,
        getElementById:id=>links[id.startsWith('android')?1:0]},
      fbq:(...args)=>events.push(args), fetch:(_, options)=>{requests.push(JSON.parse(options.body)); return Promise.resolve();}};
    vm.createContext(context); vm.runInContext(tracking, context);
    assert.equal(events.filter(e=>e[1]==='Lead').length, 0, page+': no Lead on load');
    events.length=0; requests.length=0;
    links[android?1:0].click();
    assert.equal(events.length,1,page+': one browser event per click');
    assert.equal(requests.length,1,page+': one server request per click');
    assert.equal(events[0][3].eventID,requests[0].event_id);
    assert.equal(requests[0].fbp,'browser'); assert.equal(requests[0].fbc,'click');
    context.fbq=()=>{throw Error('blocked');};
    links[0].click(); assert.equal(requests.length,2,'Pixel failure still allows CAPI');
  }
}
const attribution = fs.readFileSync(path.join(root,'attribution.js'),'utf8');
function decorate(search) {
  const links=[{href:'https://furas.onelink.me/WweV/8puqmdpc?pid=website&c=homepage_ios'},{href:'https://example.com/'}];
  vm.runInNewContext(attribution,{URL,URLSearchParams,window:{location:{search}},document:{querySelectorAll:()=>links}});
  assert.equal(links[1].href,'https://example.com/');
  return new URL(links[0].href);
}
let result=decorate('?utm_source=tiktok&utm_campaign=jobs&ttclid=click123&utm_content=creative&email=private');
assert.equal(result.pathname,'/WweV/8puqmdpc');
assert.equal(result.searchParams.get('pid'),'tiktok');
assert.equal(result.searchParams.get('c'),'jobs');
assert.equal(result.searchParams.get('ttclid'),'click123');
assert.equal(result.searchParams.get('af_ad'),'creative');
assert.equal(result.searchParams.has('email'),false);
result=decorate('?pid=explicit&utm_source=other&fbclid=meta123');
assert.equal(result.searchParams.get('pid'),'explicit');
assert.equal(result.searchParams.get('fbclid'),'meta123');
assert.equal(decorate('').searchParams.get('c'),'homepage_ios');
console.log('Passed: six landing pages on iOS/Android; deduplication, click timing, SDK failure, cookies, AppsFlyer parameters and fallbacks.');
