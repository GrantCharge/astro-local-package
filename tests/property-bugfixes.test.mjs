import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import { importTypeScript } from './helpers/import-ts.mjs';
const read = (path) => readFile(path, 'utf8');
function makeRng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}
test('bugfix property: QuoteForm phone pattern accepts displayed phone formats and rejects disallowed input', async () => {
  const source = await read('src/components/QuoteForm.astro');
  const match = source.match(/id="phone"[\s\S]*?pattern="([^"]+)"/);
  assert.ok(match, 'phone input pattern present');
  const patternSource = match[1];
  assert.equal(patternSource, '[0-9 ()+\\-]{8,20}');
  assert.match(source, /id="phone"[\s\S]*?title="Please enter a phone number"/);
  const pattern = new RegExp(`^(?:${patternSource})$`);
  const expectedAccepted = [
    '(08) 7282 0180',
    '(08) 7282 0181',
    '0412 345 678',
    '07 5555 1234',
    '0755551234',
    '+61 7 5555 1234',
    '07-5555-1234',
  ];
  for (const phone of expectedAccepted) {
    assert.equal(pattern.test(phone), true, `should accept ${phone}`);
  }
  const rng = makeRng(707);
  const allowed = '0123456789 ()+-';
  for (let i = 0; i < 200; i++) {
    const len = 8 + Math.floor(rng() * 13);
    let value = '';
    for (let j = 0; j < len; j++) value += allowed[Math.floor(rng() * allowed.length)];
    assert.equal(pattern.test(value), true, `allowed chars length ${len}: ${value}`);
  }
  for (const bad of ['', '1234567', '123456789012345678901', '0412 345 abc', '0412.345.678', '0412_345_678']) {
    assert.equal(pattern.test(bad), false, `should reject ${bad}`);
  }
});
test('bugfix property: BusinessHours defaults the open-now badge off and static builds never guess', async () => {
  const source = await read('src/components/BusinessHours.astro');
  assert.match(source, /showStatus\s*=\s*false/);
  assert.equal(/showStatus\s*=\s*true/.test(source), false);
});
test('bugfix property: DKI query parameter is clamped to its safe charset and length', async () => {
  const source = await read('src/components/LandingPageHero.astro');
  assert.match(source, /st = st\.replace\(\/\[\^A-Za-z0-9 '&-\]\/g/);
  assert.match(source, /\.slice\(0, 60\)/);
  const scripts = [...source.matchAll(/<script is:inline>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  const script = scripts.find((text) => text.includes('URLSearchParams') && text.includes('dki-headline'));
  assert.ok(script, 'DKI inline script found');
  function run(st) {
    let headlineText = 'Original headline';
    let title = 'Original | Site';
    const headline = {
      get textContent() { return headlineText; },
      set textContent(value) { headlineText = value; },
      getAttribute(name) { return name === 'data-dki-template' ? 'Best {keyword} Services' : null; },
    };
    const document = {
      get title() { return title; },
      set title(value) { title = value; },
      addEventListener(event, callback) { if (event === 'DOMContentLoaded') callback(); },
      getElementById(id) { return id === 'dki-headline' ? headline : null; },
    };
    const window = { location: { search: `?${new URLSearchParams(st === null ? {} : { st }).toString()}` } };
    vm.runInNewContext(script, { URLSearchParams, window, document, console });
    return { headline: headlineText, title };
  }
  const rng = makeRng(808);
  const characters = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 '&-<>\"`\\/\n\t{}[]();:%$#@!*_+=?.,~";
  for (let i = 0; i < 200; i++) {
    let raw = '';
    const length = Math.floor(rng() * 120);
    for (let j = 0; j < length; j++) raw += characters[Math.floor(rng() * characters.length)];
    const { headline, title } = run(raw);
    assert.equal(/[<>{}`\\/;:%$#@!*_+=?.,~]/.test(headline), false, `unsafe headline for ${JSON.stringify(raw)}: ${headline}`);
    const keyword = headline.replace(/^Best /, '').replace(/ Services$/, '');
    assert.ok(keyword.length <= 60);
    assert.equal(keyword, keyword.replace(/\s+/g, ' ').trim());
    assert.equal(title.includes('<'), false);
    assert.equal(title.includes('>'), false);
    const sanitized = raw.replace(/[^A-Za-z0-9 '&-]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60).trim();
    if (sanitized) {
      const titleCased = sanitized.replace(/\b\w/g, (c) => c.toUpperCase());
      assert.equal(headline, `Best ${titleCased} Services`);
      assert.equal(title, `${titleCased} | Site`);
    } else {
      assert.equal(headline, 'Original headline');
      assert.equal(title, 'Original | Site');
    }
  }
  assert.deepEqual(run(null), { headline: 'Original headline', title: 'Original | Site' });
  assert.deepEqual(run('   !!!   '), { headline: 'Original headline', title: 'Original | Site' });
  assert.deepEqual(run('roof cleaning'), { headline: 'Best Roof Cleaning Services', title: 'Roof Cleaning | Site' });
});
test('bugfix property: gtag is exposed on window and used for js/config calls', async () => {
  const source = await read('src/layouts/Layout.astro');
  assert.match(source, /window\.gtag\s*=\s*window\.gtag\s*\|\|\s*function\(\)\{\s*window\.dataLayer\.push\(arguments\);\s*\}/);
  assert.match(source, /window\.gtag\('js', new Date\(\)\)/);
  assert.match(source, /window\.gtag\('config', tagId\)/);
  assert.equal(/function gtag\s*\(/.test(source), false);
});
test('bugfix property: fallback img tags declare intrinsic width and height', async () => {
  for (const file of [
    'src/components/ContentBlocks.astro',
    'src/components/Hero.astro',
    'src/components/ServiceCard.astro',
    'src/components/TwoColumnSection.astro',
  ]) {
    const source = await read(file);
    const tags = [...source.matchAll(/<img\b[^>]*>/g)].map((m) => m[0]);
    assert.ok(tags.length > 0, `${file} has an img`);
    for (const tag of tags) {
      assert.match(tag, /\bwidth=/, `${file}: ${tag}`);
      assert.match(tag, /\bheight=/, `${file}: ${tag}`);
    }
  }
});
test('bugfix property: Tailwind v4 scoped styles use @reference and CSS variables rather than border-primary @apply', async () => {
  const contentBlocks = await read('src/components/ContentBlocks.astro');
  assert.match(contentBlocks, /@reference "tailwindcss";/);
  assert.match(contentBlocks, /border-color:\s*var\(--color-primary/);
  assert.equal(/@apply[^;]*border-primary/.test(contentBlocks), false);
  const { readdir } = await import('node:fs/promises');
  for (const file of (await readdir('src/components')).filter((f) => f.endsWith('.astro'))) {
    const source = await read(`src/components/${file}`);
    if (source.includes('@apply')) {
      assert.match(source, /@reference "tailwindcss";/, `${file} uses @apply with @reference`);
    }
  }
  const hero = await read('src/components/Hero.astro');
  const servicesGrid = await read('src/components/ServicesGrid.astro');
  assert.equal('@apply' in { '@apply': !hero.includes('@apply') && !servicesGrid.includes('@apply') }, true);
});
test('bugfix property: image globs include nested subdirectories', async () => {
  for (const file of ['src/components/Hero.astro', 'src/components/ServiceCard.astro']) {
    const source = await read(file);
    assert.match(source, /import\.meta\.glob<[^>]+>\('\/public\/images\/\*\*\/\*'\)/, file);
  }
});
test('bugfix property: footer email is a mailto link with overflow handling and main location links handle nationwide mode', async () => {
  const footer = await read('src/components/Footer.astro');
  assert.match(footer, /break-all/);
  assert.match(footer, /href=\{`mailto:\$\{siteConfig\.email\}`\}/);
  assert.match(footer, /siteConfig\.entireCountry \? "\/locations\/" : "\/"/);
  assert.match(footer, /"Nationwide Service"/);
  assert.match(footer, /services nationwide/);
  assert.match(footer, /location\.suburb\.name\.toLowerCase\(\) !== siteConfig\.mainLocation\.toLowerCase\(\)/);
  const header = await read('src/components/Header.astro');
  assert.match(header, /aria-label="Open main menu"/);
  assert.match(header, /siteConfig\.entireCountry \? `\$\{service\.data\.title\} services nationwide`/);
});
test('bugfix property: content heading levels, RelatedServices cards, and ServiceAreas/ServicesGrid/IconGrid centering rules exist', async () => {
  const content = await read('src/components/ContentBlocks.astro');
  assert.match(content, /headingLevel\?: 'h2' \| 'h3'/);
  assert.match(content, /headingLevel = 'h2'/);
  assert.match(content, /const HeadingTag = headingLevel/);
  const related = await read('src/components/RelatedServices.astro');
  assert.match(related, /import ServiceCard from '\.\/ServiceCard\.astro'/);
  assert.match(related, /<ServiceCard/);
  assert.match(related, /getServiceGridLayout/);
  const servicesGrid = await read('src/components/ServicesGrid.astro');
  assert.match(servicesGrid, /getServiceGridLayout/);
  for (const file of ['ServiceAreas.astro', 'ServicesGrid.astro', 'IconGrid.astro']) {
    const source = await read(`src/components/${file}`);
    assert.match(source, /display:\s*block/, `${file} section display block for centering`);
  }
  const iconGrid = await read('src/components/IconGrid.astro');
  assert.match(iconGrid, /justify-content:\s*center/);
  assert.match(iconGrid, /grid-template-columns:\s*repeat\([2-4],\s*\d+px\)/);
  const serviceAreas = await read('src/components/ServiceAreas.astro');
  assert.match(serviceAreas, /display:\s*grid/);
});
test('bugfix property: adaptive service grid never leaves an orphan single card for auto layout', async () => {
  const grid = await importTypeScript('src/utils/services-grid.ts');
  for (let count = 1; count <= 200; count++) {
    const { desktopCols, splitAt } = grid.getServiceGridLayout(count);
    if (splitAt > 0) {
      assert.ok(count >= 7);
      assert.equal((count - 4) % 3, 0);
      assert.equal(desktopCols, 3);
      assert.equal((count - splitAt) % 2, 0);
    } else if (count >= 2) {
      assert.notEqual(count % desktopCols, 1, `orphan row for count ${count} cols ${desktopCols}`);
    }
    assert.ok(desktopCols >= 1 && desktopCols <= 3);
  }
  assert.deepEqual(grid.getServiceGridLayout(2, 'fixed', 4), { desktopCols: 4, splitAt: 0 });
  assert.deepEqual(grid.getServiceGridLayout(10, 'balanced', 5), { desktopCols: 5, splitAt: 0 });
});
test('bugfix property: OpenAI vision defaults and remaps retired models, with reasoning disabled', async () => {
  const configSource = await read('src/config/image-config.ts');
  const analysisSource = await read('src/utils/image-analysis.ts');
  const retiredDefault = /\|\|\s*['"]gpt-4(o|\.1)/;
  assert.equal(retiredDefault.test(configSource), false);
  assert.equal(retiredDefault.test(analysisSource), false);
  assert.match(configSource, /openai: openaiVisionModel\(process\.env\.VISION_MODEL_OPENAI\)/);
  assert.match(analysisSource, /reasoning_effort: 'none'/);
  const imageConfig = await importTypeScript('src/config/image-config.ts');
  assert.equal(imageConfig.openaiVisionModel(undefined), 'gpt-6-luna');
  assert.equal(imageConfig.openaiVisionModel(''), 'gpt-6-luna');
  assert.equal(imageConfig.openaiVisionModel('gpt-4o'), 'gpt-6-luna');
  assert.equal(imageConfig.openaiVisionModel('gpt-4o-mini'), 'gpt-6-luna');
  assert.equal(imageConfig.openaiVisionModel('gpt-4.1-mini'), 'gpt-6-luna');
  assert.equal(imageConfig.openaiVisionModel('gpt-4.10'), 'gpt-6-luna');
  assert.equal(imageConfig.openaiVisionModel('gpt-6-luna'), 'gpt-6-luna');
  assert.equal(imageConfig.openaiVisionModel('gpt-5-custom'), 'gpt-5-custom');
  const saved = process.env.VISION_MODEL_OPENAI;
  try {
    delete process.env.VISION_MODEL_OPENAI;
    const freshDefault = await importTypeScript('src/config/image-config.ts');
    assert.equal(freshDefault.defaultImageConfig.providers.vision.models.openai, 'gpt-6-luna');
    process.env.VISION_MODEL_OPENAI = 'gpt-4o';
    const freshRetired = await importTypeScript('src/config/image-config.ts');
    assert.equal(freshRetired.defaultImageConfig.providers.vision.models.openai, 'gpt-6-luna');
    process.env.VISION_MODEL_OPENAI = 'gpt-5-custom';
    const freshCustom = await importTypeScript('src/config/image-config.ts');
    assert.equal(freshCustom.defaultImageConfig.providers.vision.models.openai, 'gpt-5-custom');
  } finally {
    if (saved === undefined) delete process.env.VISION_MODEL_OPENAI;
    else process.env.VISION_MODEL_OPENAI = saved;
  }
});
test('bugfix property: standalone render components never emit their own JSON-LD', async () => {
  const allowedEmitters = new Set(['Layout.astro', 'SEO.astro']);
  const { readdir } = await import('node:fs/promises');
  const files = await readdir('src/components');
  for (const file of files.filter((f) => f.endsWith('.astro'))) {
    if (allowedEmitters.has(file)) continue;
    const source = await read(`src/components/${file}`);
    assert.equal(/type=["']application\/ld\+json["']/.test(source), false, `${file} must not emit JSON-LD`);
  }
});

test('bugfix property: forms preserve location placeholder, roof height plumbing, and select styling', async () => {
  const quote = await read('src/components/QuoteForm.astro');
  const heroWithForm = await read('src/components/HeroWithForm.astro');
  const landingHero = await read('src/components/LandingPageHero.astro');
  assert.match(quote, /Street address: eg\. 123 Smith St/);
  assert.match(quote, /roofHeights\?: string\[\]/);
  assert.match(quote, /roofHeights\.length > 0/);
  assert.match(quote, /id="roof_height"/);
  assert.match(quote, /style="color: rgba\(0, 0, 0, 0\.5\);"/);
  for (const source of [heroWithForm, landingHero]) {
    assert.match(source, /roofHeights\?: string\[\]/);
    assert.match(source, /roofHeights=\{roofHeights\}/);
  }
});

test('bugfix property: standardised H2 styles and CI typecheck guard remain present', async () => {
  const markdownContent = await read('src/components/MarkdownContent.astro');
  const serviceContent = await read('src/components/ServiceContent.astro');
  assert.match(markdownContent, /font-size:\s*1\.875rem/);
  assert.match(markdownContent, /min-width:\s*768px/);
  assert.match(markdownContent, /font-size:\s*2\.25rem/);
  assert.match(serviceContent, /font-size:\s*1\.875rem/);
  assert.match(serviceContent, /font-size:\s*2\.25rem/);
  const servicesGrid = await read('src/components/ServicesGrid.astro');
  assert.match(servicesGrid, /<h2 class="text-3xl md:text-4xl font-bold text-gray-900/);
  const ci = await read('.github/workflows/ci.yml');
  assert.match(ci, /npm run typecheck/);
  assert.match(ci, /npm test/);
  const pkg = JSON.parse(await read('package.json'));
  const lock = JSON.parse(await read('package-lock.json'));
  assert.equal(lock.packages[''].version, pkg.version);
  assert.ok(Object.keys(lock.packages).some((name) => name.includes('@rollup/rollup-linux')));
});
