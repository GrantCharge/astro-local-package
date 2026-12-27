import assert from 'node:assert/strict';
import test from 'node:test';
import { importTypeScript } from './helpers/import-ts.mjs';
const schema = await importTypeScript('src/utils/schema.ts');
const cost = await importTypeScript('src/content/cost/schema.ts');
const alt = await importTypeScript('src/utils/image-alt-generator.ts');
const templates = await importTypeScript('src/utils/template-processor.ts');
const spintax = await importTypeScript('src/utils/spintax.ts');
function makeRng(seed = 0x5eed1234) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}
function pick(rng, values) {
  return values[Math.floor(rng() * values.length)];
}
function randomWord(rng, length = 4) {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz';
  let word = '';
  for (let i = 0; i < length; i++) word += alphabet[Math.floor(rng() * alphabet.length)];
  return word;
}
const realConfig = {
  businessName: 'Gold Coast Roof Care',
  tagline: 'Roof cleaning for local homes',
  siteUrl: 'https://example.com',
  phone: '07 5555 1234',
  email: 'quotes@example.com',
  mainLocation: 'Gold Coast',
  address: {
    street: '12 Marine Parade',
    city: 'Southport',
    state: 'QLD',
    postcode: '4215',
    country: 'Australia',
  },
  hours: {
    monday: '8:00 AM - 5:00 PM',
    tuesday: '8:00 AM - 5:00 PM',
    saturday: 'Closed',
    sunday: '',
  },
  locationPages: { centerLat: -28.0167, centerLng: 153.4, serviceRadiusKm: 40 },
};
test('schema property: only one FAQPage, deduped by normalised question, and answer blocks fall back to answer', () => {
  const rng = makeRng(101);
  for (let iteration = 0; iteration < 40; iteration++) {
    const baseQuestion = `${randomWord(rng)} question ${iteration}`;
    const variants = [
      baseQuestion,
      `  ${baseQuestion.toUpperCase()}  `,
      `${baseQuestion}!!!`,
      baseQuestion.replace(/ /g, '   '),
    ];
    const faqs = Array.from({ length: 8 }, (_, index) => ({
      question: pick(rng, variants),
      answer: `Answer ${index}`,
    }));
    const answerBlocks = [
      { type: 'answer', question: `${baseQuestion}?`, shortAnswer: '   ', answer: 'Fallback answer' },
      { type: 'answer', question: `${baseQuestion}!`, shortAnswer: 'Short answer' },
      { type: 'content', question: 'Ignored', shortAnswer: 'Ignored' },
    ];
    const graph = schema.buildPageSchema({
      siteConfig: realConfig,
      faqs: [...faqs, ...schema.faqEntriesFromAnswerBlocks(answerBlocks)],
      schemaItems: [
        { '@context': 'https://schema.org', '@type': 'Service', name: 'Roof cleaning' },
        { '@type': 'FAQPage', mainEntity: [{ name: `${baseQuestion}?`, acceptedAnswer: { text: 'Duplicate' } }] },
      ],
    });
    assert.equal(graph['@context'], 'https://schema.org');
    const nodes = graph['@graph'];
    assert.equal(nodes.filter((node) => node['@type'] === 'FAQPage').length, 1);
    assert.equal(nodes.filter((node) => node['@type'] === 'LocalBusiness').length, 1);
    const faqPage = nodes.find((node) => node['@type'] === 'FAQPage');
    const normalized = faqPage.mainEntity.map((entry) => schema.normalizeQuestion(entry.name));
    assert.equal(new Set(normalized).size, normalized.length);
    assert.ok(normalized.every((q) => q.length > 0));
    assert.equal(nodes[0]['@type'], 'LocalBusiness');
    assert.equal(nodes[nodes.length - 1]['@type'], 'FAQPage');
    assert.equal(nodes.some((node) => node['@type'] === 'Service' && '@context' in node), false);
  }
  const blocks = schema.faqEntriesFromAnswerBlocks([
    { type: 'answer', question: 'Q1', shortAnswer: '  ', answer: 'A1' },
    { type: 'answer', question: 'Q2', shortAnswer: '', answer: 'A2' },
    { type: 'answer', question: 'Q3', shortAnswer: 'A3' },
    { type: 'answer', question: '   ', shortAnswer: 'A4' },
  ]);
  assert.deepEqual(blocks, [
    { question: 'Q1', answer: 'A1' },
    { question: 'Q2', answer: 'A2' },
    { question: 'Q3', answer: 'A3' },
  ]);
});
test('schema property: any missing or placeholder identity field suppresses LocalBusiness but keeps FAQPage', () => {
  const fields = ['businessName', 'siteUrl', 'phone', 'email'];
  const addressFields = ['street', 'city', 'state', 'postcode', 'country'];
  const placeholders = ['', '   ', 'Your Business Name', 'Professional Services', 'https://your-website.com',
    '(00) 0000 0000', '0000000000', 'info@example.com', '123 Main Street', 'Your City', 'State'];
  const expectSuppressed = (config) => {
    const graph = schema.buildPageSchema({
      siteConfig: config,
      faqs: [{ question: 'Is there a quote?', answer: 'Yes, call us.' }],
    });
    const nodes = graph['@graph'];
    assert.equal(nodes.some((node) => node['@type'] === 'LocalBusiness'), false);
    assert.equal(nodes.filter((node) => node['@type'] === 'FAQPage').length, 1);
  };
  for (const field of fields) {
    for (const value of placeholders) {
      expectSuppressed({ ...realConfig, [field]: value });
    }
  }
  for (const field of addressFields) {
    for (const value of placeholders) {
      expectSuppressed({ ...realConfig, address: { ...realConfig.address, [field]: value } });
    }
  }
  assert.equal(schema.hasRealLocalBusinessIdentity(realConfig), true);
  assert.equal(schema.hasRealLocalBusinessIdentity(null), false);
});
test('schema property: opening hours and areaServed are derived only from valid values', () => {
  const node = schema.createLocalBusinessSchema({
    ...realConfig,
    hours: {
      monday: '8:00 AM - 5:00 PM',
      tuesday: 'Closed',
      wednesday: '',
      thursday: '9:00 AM - 12:00 PM - extra',
      friday: 'No separator',
      saturday: '10:00 AM - 2:00 PM',
      sunday: 'CLOSED',
    },
  }, 'https://example.com/page#hash');
  assert.ok(node);
  assert.equal(node['@id'], 'https://example.com/page#localbusiness');
  const days = node.openingHoursSpecification.map((entry) => entry.dayOfWeek);
  assert.deepEqual(days, ['Monday', 'Thursday', 'Saturday']);
  for (const entry of node.openingHoursSpecification) {
    assert.ok(entry.opens && entry.closes);
    assert.equal(entry.opens.includes(' - '), false);
  }
  const area = node.areaServed;
  assert.ok(Array.isArray(area));
  assert.equal(area[0]['@type'], 'GeoCircle');
  assert.equal(area[0].geoRadius, '40000');
  assert.equal(area[1]['@type'], 'City');
  assert.equal(schema.createLocalBusinessSchema({ ...realConfig, phone: '123' }), null);
  const noArea = schema.createLocalBusinessSchema({
    ...realConfig,
    locationPages: {},
    mainLocation: '',
  });
  assert.equal('areaServed' in noArea, false);
});
test('schema property: normaliseQuestion is idempotent and insensitive to punctuation, case, and spacing', () => {
  const rng = makeRng(202);
  const punctuation = [' ', '  ', '-', '_', '.', ',', '!', '?', '—', '/'];
  for (let i = 0; i < 100; i++) {
    const parts = Array.from({ length: 1 + Math.floor(rng() * 5) }, () => randomWord(rng, 1 + Math.floor(rng() * 6)));
    const raw = parts.map((part, idx) => idx === 0 ? part : pick(rng, punctuation) + part).join('');
    const normalized = schema.normalizeQuestion(raw);
    assert.equal(schema.normalizeQuestion(raw.toUpperCase()), normalized);
    assert.equal(schema.normalizeQuestion(normalized), normalized);
    assert.equal(normalized.includes('  '), false);
    assert.equal(normalized, normalized.trim());
  }
});
test('schema property: FAQPage inputs with no usable entries are omitted', () => {
  for (const schemaItems of [[], null, undefined, [{ '@type': 'FAQPage', mainEntity: [] }], [{ '@type': 'FAQPage' }]]) {
    const graph = schema.buildPageSchema({
      siteConfig: null,
      faqs: [],
      schemaItems,
    });
    assert.equal(graph['@graph'].length, 0);
  }
  assert.equal(schema.breadcrumbSchemaFromItems([], 'https://example.com'), null);
  const crumbs = schema.breadcrumbSchemaFromItems([
    { label: 'Home', href: '/' },
    { label: 'Services', href: '/services/' },
    { label: 'Current', current: true },
  ], 'https://example.com');
  assert.equal(crumbs.itemListElement.length, 3);
  assert.deepEqual(crumbs.itemListElement.map((item) => item.position), [1, 2, 3]);
  assert.equal(crumbs.itemListElement[0].item, 'https://example.com/');
  assert.equal('item' in crumbs.itemListElement[2], false);
});
function validCostEntry(overrides = {}) {
  return {
    title: 'Roof cleaning cost',
    service: 'Roof cleaning',
    question: 'How much does roof cleaning cost?',
    short_answer: 'Most jobs cost $450 to $900.',
    detail: 'Final pricing depends on assessment.',
    service_area: 'Gold Coast',
    cost_ranges: [{ label: 'Tile roof', min: 450, max: 900, unit: 'job', currency: 'AUD' }],
    disclaimer: cost.COST_ESTIMATE_DISCLAIMER,
    last_reviewed: '2026-06-24',
    assumptions: ['Safe roof access is available'],
    inclusions: ['Roof cleaning'],
    exclusions: ['Repairs'],
    approved_by: 'Mark Coster',
    source_notes: [{ label: 'Quote review', note: 'Reviewed local ranges.' }],
    ...overrides,
  };
}
test('cost schema property: valid entries pass and any governance/range/pricing mutation fails', () => {
  const rng = makeRng(303);
  for (let i = 0; i < 50; i++) {
    const min = Math.floor(rng() * 1000);
    const max = min + Math.floor(rng() * 1000);
    const entry = validCostEntry({
      cost_ranges: [{ label: `Range ${i}`, min, max, unit: 'job', currency: 'AUD' }],
    });
    assert.equal(cost.validateCostEntry(entry).valid, true);
    assert.deepEqual(cost.validateCostEntry(entry).errors, []);
  }
  const requiredStrings = ['title', 'service', 'question', 'short_answer', 'service_area', 'last_reviewed', 'approved_by'];
  for (const field of requiredStrings) {
    const entry = validCostEntry();
    entry[field] = field === 'last_reviewed' ? '2026/06/24' : '   ';
    const result = cost.validateCostEntry(entry);
    assert.equal(result.valid, false, field);
    assert.match(result.errors.join('\n'), new RegExp(field));
  }
  for (const badRange of [
    { label: 'Bad', min: 900, max: 450, unit: 'job' },
    { label: 'Bad', min: -1, max: 10, unit: 'job' },
    { label: 'Bad', min: 10, max: Number.POSITIVE_INFINITY, unit: 'job' },
    { label: '', min: 1, max: 2, unit: 'job' },
    { label: 'Bad', min: 1, max: 2, unit: '' },
    { label: 'Bad', min: 1, max: 2, unit: 'job', currency: ' ' },
  ]) {
    const result = cost.validateCostEntry(validCostEntry({ cost_ranges: [badRange] }));
    assert.equal(result.valid, false, JSON.stringify(badRange));
    assert.ok(result.errors.length > 0);
  }
  assert.equal(cost.validateCostEntry(validCostEntry({ disclaimer: 'Prices vary.' })).valid, false);
  assert.equal(cost.validateCostEntry(validCostEntry({ source_notes: [] })).valid, false);
  assert.equal(cost.validateCostEntry(validCostEntry({ assumptions: [' '] })).valid, false);
  assert.equal(JSON.stringify(cost).includes('PriceSpecification'), false);
});
test('alt text property: non-empty filenames generate readable alt text with directory and extension stripped', () => {
  const rng = makeRng(404);
  const extensions = ['jpg', 'JPEG', 'png', 'Gif', 'webp', 'svg', 'avif', 'ico', 'bmp', 'tiff'];
  for (let i = 0; i < 100; i++) {
    const stem = `${randomWord(rng, 3)}-${randomWord(rng, 4)}_ROOF`;
    const ext = pick(rng, extensions);
    const generated = alt.generateAltTextFromPath(`/images/nested/${stem}.${ext}`);
    assert.ok(generated.length > 0);
    assert.equal(generated.includes('/'), false);
    assert.equal(generated.includes('_'), false);
    assert.equal(generated.includes('-'), false);
    assert.equal(generated.toLowerCase().endsWith(`.${ext.toLowerCase()}`), false);
    assert.equal(generated.includes('  '), false);
    assert.ok(generated.includes('ROOF'));
    assert.equal(alt.isAutoGeneratedAlt(generated, `x/${stem}.${ext}`), true);
    assert.equal(alt.getAltText('  provided alt  ', '/x/foo.jpg'), '  provided alt  ');
    assert.equal(alt.getAltText('   ', `/x/${stem}.${ext}`), generated);
    assert.equal(alt.getAltText(undefined, '', 'Fallback'), 'Fallback');
    assert.equal(alt.generateAltTextFromPath(''), '');
  }
});
test('template property: literal placeholders and $ values are replaced without regex or replacement-pattern bugs', () => {
  const data = {
    businessName: 'A$&B $1 $$ Company',
    'key+plus': 'literal $& key',
    phone: '07 1234 5678',
    city: 'Repeat City',
    state: 'QLD',
    postcode: '4000',
  };
  const processor = new templates.TemplateProcessor(data);
  const repeated = processor.processString(
    '{{businessName}} | {{businessName}} | {{key+plus}} | {{phone}} | {{unknown}}',
  );
  assert.equal(
    repeated,
    'A$&B $1 $$ Company | A$&B $1 $$ Company | literal $& key | 07 1234 5678 | {{unknown}}',
  );
  assert.deepEqual(processor.process({ a: ['{{businessName}}', null, 3], b: { c: '{{phone}}' } }), {
    a: ['A$&B $1 $$ Company', null, 3],
    b: { c: '07 1234 5678' },
  });
  assert.equal(processor.getData().formattedPhone, '0712345678');
  assert.equal(processor.getData().mainLocation, 'Repeat City, QLD 4000');
  assert.equal(processor.getData().governingState, 'Queensland');
  assert.equal(processor.getData().governingCity, 'Brisbane');
  const updated = new templates.TemplateProcessor({ city: 'One', state: 'NSW', postcode: '2000' });
  updated.updateData({ city: 'Two' });
  assert.equal(updated.processString('{{mainLocation}}'), 'Two, NSW 2000');
  const service = new templates.ServiceTemplateProcessor({
    title: 'Title $& literal',
    description: 'Desc $1',
    slug: 'a-b',
    image: '/x$&.jpg',
    excerpt: 'Excerpt $$',
  });
  assert.equal(
    service.processString('{{serviceTitle}}|{{serviceTitle}}|{{serviceDescription}}|{{serviceSlug}}|{{serviceImage}}|{{serviceExcerpt}}'),
    'Title $& literal|Title $& literal|Desc $1|a-b|/x$&.jpg|Excerpt $$',
  );
  assert.deepEqual(templates.findUnprocessedVariables('{{a}} {{b:2}}'), ['{{a}}', '{{b:2}}']);
  assert.deepEqual(templates.validateTemplateData({ a: 'x' }, ['a', 'b']), { valid: false, missing: ['b'] });
});
test('location template property: zero-valued coordinates/distances, missing postcodes, and repeated nearby tokens are handled', () => {
  const suburb = {
    id: 1,
    name: 'Town $&',
    postcode: undefined,
    state: 'QLD',
    latitude: 0,
    longitude: -1,
    distanceKm: 0,
    direction: 'N',
  };
  const nearby = [{ name: 'Near $&' }, { name: 'Other' }, { name: 'Third' }, { name: 'Fourth' }];
  const processor = new templates.LocationTemplateProcessor({
    suburb,
    nearbySuburbs: nearby,
    centralLat: 0,
    centralLng: 0,
  });
  const output = processor.processString(
    '{{suburb}}|{{postcode}}|{{postcodeSpace}}|{{postcodeWithComma}}|{{distance}}|{{direction}}|{{nearbySuburbs:2}}|{{nearbySuburbs:3}}|{{randomNearby}}|{{randomNearby}}',
  );
  assert.equal(output.includes('undefined'), false);
  assert.match(output, /^Town \$&?\|/);
  assert.ok(output.startsWith('Town $&|'));
  assert.ok(output.includes('|0 km|'));
  assert.ok(output.includes('|W|'));
  assert.ok(output.includes('Near $&, Other|Near $&, Other, Third|'));
  assert.equal(output.match(/Near \$&, Other, Third/g).length, 1);
  assert.equal(output.includes('{{nearbySuburbs'), false);
  assert.equal(output.includes('{{randomNearby}}'), false);
  const noPostcode = processor.processString('{{postcodeWithComma}}');
  assert.equal(noPostcode, ', ');
  const halfCoords = new templates.LocationTemplateProcessor({
    suburb: { ...suburb, distanceKm: 12.4 },
    centralLat: 0,
    centralLng: undefined,
  });
  assert.equal(halfCoords.processString('{{direction}}'), '{{direction}}');
});
test('spintax property: seeded output is deterministic, handles zeros/missing optional fields, and keeps $ values literal', () => {
  const baseSuburb = {
    id: 1,
    name: 'Suburb $& Name',
    postcode: undefined,
    state: 'QLD',
    latitude: 0,
    longitude: 0,
    distanceKm: 0,
    direction: 'E',
  };
  const data = {
    suburb: baseSuburb,
    nearbySuburbs: [{ name: 'Near $&' }, { name: 'Second' }],
    businessName: 'Biz $1',
    serviceRadius: 30,
  };
  const engine = new spintax.LocationSpintax('seed-1');
  const template = '{{suburb}} {{businessName}} {{distance}} {{distanceFormatted}} {{direction}} {{postcode}} {{postcodeWithComma}} {{postcodeSpace}} {{nearbySuburbs:1}} {{randomNearby}} {one|two|three}';
  const first = engine.generateContent(template, data);
  const second = engine.generateContent(template, data);
  assert.equal(first, second);
  assert.ok(first.includes('Suburb $& Name'));
  assert.ok(first.includes('Biz $1'));
  assert.ok(first.includes('less than 1km'));
  assert.ok(first.includes('Near $&'));
  assert.equal(first.includes('undefined'), false);
  assert.equal(/\{(one|two|three)\}/.test(first), false);
  const missing = engine.generateContent('{{distance}}|{{distanceFormatted}}|{{direction}}', {
    ...data,
    suburb: { ...baseSuburb, distanceKm: undefined, direction: undefined },
  });
  assert.equal(missing, '||');
  for (const km of [0, 0.25, 1, 2.5, 30]) {
    const out = new spintax.LocationSpintax('x').generateContent('{{distanceFormatted}}', {
      ...data,
      suburb: { ...baseSuburb, distanceKm: km },
    });
    if (km < 1) assert.equal(out, 'less than 1km');
    else assert.equal(out, `${km}km`);
  }
  assert.equal(spintax.LocationSpintax.validateTemplate('{a|b}'), true);
  assert.ok(spintax.LocationSpintax.countVariations('{a|b} {c|d}') >= 4);
  const nested = new spintax.LocationSpintax('seed').generateContent('{a|{b|c}}', data);
  assert.ok(['a', 'b', 'c'].includes(nested));
  assert.equal(typeof new spintax.LocationSpintax().generateContent('{x|y}', data), 'string');
});
