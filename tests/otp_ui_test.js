// Browser test of the OTP flow. The Firebase SDK (blocked here) is replaced by a stand-in module with the same API;
// the ID token it returns is a real RS256 token signed by the test key the server trusts in this test run.
const { chromium, devices } = require('playwright'); const { execFileSync } = require('child_process'); const fs = require('fs');
const D = process.argv[2], DATA = process.argv[3], U = 'http://127.0.0.1:8090';
const now = Math.floor(Date.now() / 1000);
const mint = (phone) => execFileSync('php', [__dirname + '/mint_token.php', D + '/key.pem', 'k1', JSON.stringify({ iss: 'https://securetoken.google.com/sovamart-test', aud: 'sovamart-test',
  auth_time: now, iat: now, exp: now + 3600, sub: 'u1', phone_number: phone })]).toString();
const fakeApp = 'export function initializeApp(c){ window.__fbConfig=c; return {c}; }';
const fakeAuth = (token) => `
export function getAuth(){ return { useDeviceLanguage(){} }; }
export class RecaptchaVerifier { constructor(a, el, o){ window.__rc=(window.__rc||0)+1; this.el=el; } clear(){} }
export async function signInWithPhoneNumber(auth, phone, v){ window.__sentTo=phone;
  if (!/^\\+91[6-9]\\d{9}$/.test(phone)) { const e=new Error('x'); e.code='auth/invalid-phone-number'; throw e; }
  return { confirm: async (code) => { if (code!=='123456') { const e=new Error('x'); e.code='auth/invalid-verification-code'; throw e; }
    return { user: { getIdToken: async () => ${JSON.stringify(token)} } }; } }; }
export async function signOut(){ window.__signedOut=true; }`;
const out = []; const ok = (n, c) => { out.push(c); console.log((c ? 'PASS ' : 'FAIL ') + n); };
(async () => {
  fs.writeFileSync(DATA + '/otp.json', JSON.stringify({ on: true, apiKey: 'AIzaSyTESTKEY_abcdefghijklmnopqrstu', authDomain: 'sovamart-test.firebaseapp.com', projectId: 'sovamart-test' }));
  const b = await chromium.launch(); const errs = []; setTimeout(()=>{console.log('TIMEOUT errs',errs);process.exit(2)},60000);
  const setup = async (ctx) => {
    await ctx.route('https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js', r => r.fulfill({ contentType: 'application/javascript', headers: { 'Access-Control-Allow-Origin': '*' }, body: fakeApp }));
    await ctx.route('https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js', r => r.fulfill({ contentType: 'application/javascript', headers: { 'Access-Control-Allow-Origin': '*' }, body: fakeAuth(mint('+919876543210')) }));
    await ctx.route('https://wa.me/**', r => r.fulfill({ body: 'wa' }));
    const p = await ctx.newPage();
    p.on('console', m => m.type() === 'error' && errs.push(m.text())); p.on('pageerror', e => errs.push(e.message)); p.on('console', m => console.log('console:', m.type(), m.text().slice(0,200))); p.on('requestfailed', r => console.log('reqfail', r.url().slice(0,100), r.failure().errorText));
    return p;
  };
  // 1. gated catalogue
  let ctx = await b.newContext({ ...devices['Pixel 7'] }); let p = await setup(ctx);
  await p.goto(U + '/catalogue/?c=remote-control-toys'); await p.waitForSelector('#gate:not([hidden])');
  await p.fill('#gate-form input[name=phone]', '9876543210'); await p.click('#gate-btn');
  await p.waitForSelector('#otp-step:not([hidden])');
  ok('Code step shown after START, SMS sent to +919876543210', (await p.evaluate(() => window.__sentTo)) === '+919876543210');
  ok('Firebase got the shop config', (await p.evaluate(() => window.__fbConfig.projectId)) === 'sovamart-test');
  await p.screenshot({ path: D + '/otp-1-code.png' });
  await p.fill('#gate-form input[name=code]', '000000'); await p.click('#gate-btn'); await p.waitForTimeout(300);
  ok('Wrong code shows an error', /Wrong code/.test(await p.textContent('#gate .err')));
  await p.fill('#gate-form input[name=code]', '123456'); await p.click('#gate-btn');
  await p.waitForSelector('.card', { timeout: 8000 });
  ok('Right code opens the catalogue', (await p.$$('.card')).length > 0 && await p.isHidden('#gate'));
  ok('Firebase session signed out after verifying', await p.evaluate(() => window.__signedOut === true));
  await p.screenshot({ path: D + '/otp-2-open.png' });
  await ctx.close();
  // 2. checkout from an open catalogue without a verified number
  ctx = await b.newContext({ ...devices['Pixel 7'] }); p = await setup(ctx);
  await p.goto(U + '/catalogue/?c=toys-below-200'); await p.waitForSelector('.card');
  await p.click('.card [data-pid] .add'); await p.click('#order-bar'); await p.waitForSelector('#review:not([hidden])');
  ok('Checkout hides the phone box (number comes from OTP)', await p.isHidden('#checkout .ph'));
  await p.fill('#checkout input[name=name]', 'Rupa'); await p.click('#checkout button');
  await p.waitForSelector('#gate:not([hidden])');
  ok('Send order asks to verify the number first, with Cancel', /send the order/.test(await p.textContent('#gate p')) && await p.isVisible('#gate-cancel'));
  await p.screenshot({ path: D + '/otp-3-checkout-gate.png' });
  await p.fill('#gate-form input[name=phone]', '9876543210'); await p.click('#gate-btn'); await p.waitForSelector('#otp-step:not([hidden])');
  await p.fill('#gate-form input[name=code]', '123456'); await p.click('#gate-btn'); await p.waitForSelector('#gate', { state: 'hidden' });
  ok('After verifying, the list is still open', await p.isVisible('#review'));
  const [pop] = await Promise.all([ctx.waitForEvent('page'), p.click('#checkout button')]);
  await p.waitForSelector('#done:not([hidden])');
  const orders = JSON.parse(fs.readFileSync(DATA + '/orders.json'));
  ok('Order saved with the verified number', orders[0].phone === '+919876543210' && orders[0].name === 'Rupa');
  await pop.waitForLoadState().catch(() => {});
  ok('WhatsApp message has the verified number', decodeURIComponent(pop.url()).includes('Phone: +919876543210'));
  await p.screenshot({ path: D + '/otp-4-done.png' });
  await ctx.close();
  ok('No console or CSP errors', errs.length === 0); if (errs.length) console.log(errs);
  await b.close(); console.log(`\n${out.filter(Boolean).length}/${out.length} passed`); process.exit(out.every(Boolean) ? 0 : 1);
})();
