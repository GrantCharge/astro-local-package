import assert from 'node:assert/strict';
import test from 'node:test';
import { importTypeScript } from './helpers/import-ts.mjs';
const groups = await importTypeScript('src/utils/location-groups.ts');
function makeRng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}
function location(name, distanceKm, id = name) {
  return {
    suburb: { id, name, postcode: '4000', state: 'QLD', latitude: 0, longitude: 0, distanceKm, direction: 'N' },
    nearbySuburbs: [],
    slug: id,
    url: `/${id}/`,
  };
}
test('location grouping property: alphabetical groups only use A-Z or #, skip empty names, sort within groups, and preserve all valid entries', () => {
  const rng = makeRng(909);
  const alphabet = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 -_éÉ';
  for (let iteration = 0; iteration < 40; iteration++) {
    const count = 1 + Math.floor(rng() * 80);
    const entries = [];
    for (let i = 0; i < count; i++) {
      let name = '';
      const length = Math.floor(rng() * 8);
      for (let j = 0; j < length; j++) name += alphabet[Math.floor(rng() * alphabet.length)];
      entries.push(location(name, rng() * 60, `loc-${i}`));
    }
    const grouped = groups.groupLocationsAlphabetically(entries);
    const seen = new Set();
    for (const [key, list] of Object.entries(grouped)) {
      assert.ok(key === '#' || /^[A-Z]$/.test(key), `invalid group key ${key}`);
      assert.ok(list.length > 0);
      for (let i = 0; i < list.length; i++) {
        assert.ok(!seen.has(list[i]), 'duplicate entry across groups');
        seen.add(list[i]);
        const name = list[i].suburb.name;
        assert.ok(name.length > 0);
        const first = name[0].toUpperCase();
        const expectedKey = /^[A-Z]/.test(first) ? first : '#';
        assert.equal(key, expectedKey);
        if (i > 0) {
          assert.ok(list[i - 1].suburb.name.localeCompare(name) <= 0, 'group sorted alphabetically');
        }
      }
    }
    const expectedCount = entries.filter((entry) => entry.suburb.name && entry.suburb.name.length > 0).length;
    assert.equal(seen.size, expectedCount);
    assert.equal(grouped[''], undefined);
  }
  assert.deepEqual(groups.groupLocationsAlphabetically([location('', 1), location(undefined, 2)]), {});
  const special = groups.groupLocationsAlphabetically([
    location('9 Lives', 1),
    location('-Dash', 2),
    location('éclair', 3),
    location('Alpha', 4),
  ]);
  assert.deepEqual(Object.keys(special).sort(), ['#', 'A']);
  assert.equal(special['#'].length, 3);
});
test('location grouping property: distance buckets partition every location with inclusive boundaries and alphabetical sorting', () => {
  const boundaries = [0, 0.1, 9.9, 10, 10.1, 19.9, 20, 20.1, 29.9, 30, 30.1, 39.9, 40, 40.1, 49.9, 50, 50.1, 100];
  const entries = boundaries.map((distance, i) => location(`Loc ${String.fromCharCode(90 - i)}`, distance, `b-${i}`));
  const grouped = groups.groupLocationsByDistance(entries);
  assert.deepEqual(Object.keys(grouped), ['0-10km', '10-20km', '20-30km', '30-40km', '40-50km', '50km+']);
  assert.deepEqual(grouped['0-10km'].map((e) => e.suburb.distanceKm).sort((a, b) => a - b), [0, 0.1, 9.9, 10]);
  assert.deepEqual(grouped['10-20km'].map((e) => e.suburb.distanceKm).sort((a, b) => a - b), [10.1, 19.9, 20]);
  assert.deepEqual(grouped['20-30km'].map((e) => e.suburb.distanceKm).sort((a, b) => a - b), [20.1, 29.9, 30]);
  assert.deepEqual(grouped['30-40km'].map((e) => e.suburb.distanceKm).sort((a, b) => a - b), [30.1, 39.9, 40]);
  assert.deepEqual(grouped['40-50km'].map((e) => e.suburb.distanceKm).sort((a, b) => a - b), [40.1, 49.9, 50]);
  assert.deepEqual(grouped['50km+'].map((e) => e.suburb.distanceKm).sort((a, b) => a - b), [50.1, 100]);
  const seen = new Set(Object.values(grouped).flat());
  assert.equal(seen.size, entries.length);
  for (const list of Object.values(grouped)) {
    for (let i = 1; i < list.length; i++) {
      assert.ok(list[i - 1].suburb.name.localeCompare(list[i].suburb.name) <= 0);
    }
  }
  const odd = groups.groupLocationsByDistance([
    location('Missing', undefined),
    location('NaN', Number.NaN),
  ]);
  assert.deepEqual(Object.values(odd).flat().length, 2);
  assert.deepEqual(odd['50km+'].map((e) => e.suburb.name).sort(), ['Missing', 'NaN']);
});
test('location property: getFeaturedLocations sorts a copy and never mutates its input', () => {
  const rng = makeRng(1010);
  for (let i = 0; i < 30; i++) {
    const entries = Array.from({ length: 12 }, (_, j) => location(`Suburb ${j}`, Math.floor(rng() * 50), `f-${j}`));
    const originalOrder = entries.map((e) => e.suburb.distanceKm);
    const count = Math.floor(rng() * entries.length);
    const featured = groups.getFeaturedLocations(entries, count);
    assert.equal(featured.length, count);
    assert.deepEqual(entries.map((e) => e.suburb.distanceKm), originalOrder);
    for (let j = 1; j < featured.length; j++) {
      assert.ok(featured[j - 1].suburb.distanceKm <= featured[j].suburb.distanceKm);
    }
    const allSorted = [...entries].sort((a, b) => a.suburb.distanceKm - b.suburb.distanceKm);
    assert.deepEqual(featured, allSorted.slice(0, count));
  }
});
