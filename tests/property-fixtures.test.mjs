import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFile, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import test from 'node:test';
const repoRoot = process.cwd();
const astroBin = resolve(repoRoot, 'node_modules/.bin/astro');
const publicEnv = [
  'PUBLIC_BUSINESS_NAME',
  'PUBLIC_BUSINESS_LOGO',
  'PUBLIC_BUSINESS_TAGLINE',
  'PUBLIC_PHONE',
  'PUBLIC_EMAIL',
  'PUBLIC_OWNER_NAME',
  'PUBLIC_BROAD_REGION',
  'PUBLIC_FORM_LOCATION',
  'PUBLIC_FORM_SERVICE_TAG',
  'PUBLIC_MAIN_LOCATION',
  'PUBLIC_MAIN_SERVICE_CATEGORY',
  'PUBLIC_STREET_ADDRESS',
  'PUBLIC_CITY',
  'PUBLIC_STATE',
  'PUBLIC_POSTCODE',
  'PUBLIC_COUNTRY',
  'PUBLIC_COUNTRY_CODE',
  'PUBLIC_HOURS_MONDAY',
  'PUBLIC_HOURS_TUESDAY',
  'PUBLIC_HOURS_WEDNESDAY',
  'PUBLIC_HOURS_THURSDAY',
  'PUBLIC_HOURS_FRIDAY',
  'PUBLIC_HOURS_SATURDAY',
  'PUBLIC_HOURS_SUNDAY',
  'PUBLIC_GOOGLE_MAPS_URL',
  'PUBLIC_GOOGLE_MAPS_EMBED',
  'PUBLIC_GOOGLE_MAPS_PLACE_ID',
  'PUBLIC_GOOGLE_MAPS_API_KEY',
  'PUBLIC_GOOGLE_PLACES_API_KEY',
  'PUBLIC_GOOGLE_ADS_TAG_ID',
  'PUBLIC_GOOGLE_ADS_CONVERSION_ID',
  'PUBLIC_ENTIRE_COUNTRY',
  'PUBLIC_SITE_URL',
  'PUBLIC_FORM_ENABLED',
];
async function buildFixture(name, env = {}) {
  const fixtureRoot = resolve(repoRoot, 'tests/fixtures', name);
  await rm(resolve(fixtureRoot, 'dist'), { recursive: true, force: true });
  const fixtureEnv = { ...process.env };
  for (const key of publicEnv) delete fixtureEnv[key];
  const result = spawnSync(astroBin, ['build'], {
    cwd: fixtureRoot,
    encoding: 'utf8',
    env: { ...fixtureEnv, ...env, NODE_ENV: 'test' },
  });
  assert.equal(result.status, 0, `Fixture ${name} failed\nSTDOUT:\n${result.stdout}\nSTDERR:\n${result.stderr}`);
  return {
    html: await readFile(resolve(fixtureRoot, 'dist/index.html'), 'utf8'),
    stdout: result.stdout,
  };
}
function fixtureComponent(html, name) {
  const start = `data-fixture-marker="${name}-start"`;
  const end = `data-fixture-marker="${name}-end"`;
  const startIndex = html.indexOf(start);
  const endIndex = html.indexOf(end, startIndex);
  assert.notEqual(startIndex, -1, `Missing ${name} start`);
  assert.notEqual(endIndex, -1, `Missing ${name} end`);
  return html.slice(startIndex + start.length, endIndex);
}
test('fixture property: roof build carries window-exposed gtag, nationwide footer, static footer locations, and fixed phone/hours/email', async () => {
  const { html } = await buildFixture('site-roof', {
    PUBLIC_GOOGLE_ADS_TAG_ID: 'AW-TEST-123',
    PUBLIC_ENTIRE_COUNTRY: 'true',
  });
  const footer = fixtureComponent(html, 'footer');
  const businessHours = fixtureComponent(html, 'business-hours');
  const form = fixtureComponent(html, 'hero-with-form');
  assert.match(html, /googletagmanager\.com\/gtag\/js\?id=AW-TEST-123/);
  assert.match(html, /window\.gtag\s*=\s*window\.gtag\s*\|\|\s*function\(\)\{\s*window\.dataLayer\.push\(arguments\);\s*\}/);
  assert.match(html, /window\.gtag\('js', new Date\(\)\)/);
  assert.match(html, /window\.gtag\('config', tagId\)/);
  assert.match(footer, /<a href="\/locations\/" title="Nationwide service areas"[^>]*>\s*Nationwide Service\s*<\/a>/);
  assert.equal(footer.includes('Services in Gold Coast'), false);
  assert.match(footer, /class="text-gray-300 break-all"[\s\S]*?<a href="mailto:quotes@goldcoastroofcare\.example"/);
  assert.match(footer, /href="\/locations\/southport-qld-4215\/"/);
  assert.match(footer, /href="\/locations\/burleigh-heads-qld-4220\/"/);
  assert.equal(footer.includes('/locations/gold-coast'), false);
  assert.match(form, /pattern="\[0-9 \(\)\+-\]\{8,20\}"/);
  assert.match(form, /title="Please enter a phone number"/);
  assert.equal(businessHours.includes('status-badge'), false);
});
test('contact compatibility property: public env facts render when business.yaml contact fields are blank', async () => {
  const { html } = await buildFixture('site-pool', {
    PUBLIC_BUSINESS_NAME: 'Coastal Pool Care',
    PUBLIC_PHONE: '07 5555 7777',
    PUBLIC_EMAIL: 'hello@coastalpool.example',
    PUBLIC_STREET_ADDRESS: '5 Ocean Road',
    PUBLIC_CITY: 'Miami',
    PUBLIC_STATE: 'QLD',
    PUBLIC_POSTCODE: '4220',
    PUBLIC_COUNTRY: 'Australia',
    PUBLIC_SITE_URL: 'https://coastalpool.example',
  });
  const header = fixtureComponent(html, 'header');
  const footer = fixtureComponent(html, 'footer');
  assert.match(header, /href="tel:0755557777"/);
  assert.match(header, /Call 07 5555 7777/);
  assert.match(footer, /href="tel:0755557777"/);
  assert.match(footer, /href="mailto:hello@coastalpool\.example"/);
  assert.match(footer, /5 Ocean Road, Miami QLD 4220/);
  assert.match(html, /"@type":"LocalBusiness"/);
  assert.equal(html.includes('(00) 0000 0000'), false);
  assert.equal(html.includes('info@example.com'), false);
});
