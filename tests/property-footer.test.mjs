import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { importTypeScript } from './helpers/import-ts.mjs';
const repoRoot = process.cwd();
const selection = await importTypeScript(resolve(repoRoot, 'src/utils/footer-selection.ts'));
function makeRng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}
function hDist(a, b) {
  return selection.calculateDistance(a, b);
}
function referencePercentile(suburb, allSuburbs) {
  const populations = allSuburbs
    .map((s) => s.population || 0)
    .filter((p) => p > 0)
    .sort((a, b) => a - b);
  if (populations.length === 0 || !suburb.population) return 0;
  return populations.findIndex((p) => p >= suburb.population) / populations.length;
}
function referenceRegional(suburb, allSuburbs) {
  if (!suburb.population || suburb.population < 1000) return false;
  const nearby = allSuburbs.filter((s) => {
    if (s.id === suburb.id) return false;
    return hDist(suburb, s) < 10;
  });
  if (nearby.length === 0) return true;
  const avg = nearby.reduce((sum, n) => sum + (n.population || 0), 0) / nearby.length;
  return suburb.population > avg * 1.5;
}
function referenceSignificant(suburbs) {
  const populations = suburbs.map((s) => s.population || 0).filter((p) => p > 0);
  if (populations.length === 0) return new Set();
  const mean = populations.reduce((a, b) => a + b, 0) / populations.length;
  const variance = populations.reduce((sum, p) => sum + (p - mean) ** 2, 0) / populations.length;
  const threshold = mean + Math.sqrt(variance) * 0.5;
  return new Set(suburbs.filter((s) => s.population && s.population > threshold).map((s) => s.id));
}
function referenceCommercial(suburbs) {
  const centers = new Set();
  const candidates = suburbs.filter((s) => s.population && s.population >= 2000);
  const clusters = [];
  for (const suburb of candidates) {
    let added = false;
    for (const cluster of clusters) {
      if (cluster.some((member) => hDist(suburb, member) < 5)) {
        cluster.push(suburb);
        added = true;
        break;
      }
    }
    if (!added) clusters.push([suburb]);
  }
  for (const cluster of clusters) {
    const largest = cluster.reduce((max, s) => ((s.population || 0) > (max.population || 0) ? s : max));
    centers.add(largest.id);
  }
  return centers;
}
function referenceRings(suburbs) {
  const sorted = [...suburbs].sort((a, b) => (a.distanceKm || 0) - (b.distanceKm || 0));
  const rings = { inner: [], middle: [], outer: [], satellite: [] };
  if (sorted.length === 0) return rings;
  const gaps = [];
  for (let i = 1; i < sorted.length; i++) {
    const gap = (sorted[i].distanceKm || 0) - (sorted[i - 1].distanceKm || 0);
    if (gap > 2) gaps.push(sorted[i].distanceKm || 0);
  }
  let innerBoundary = gaps[0] || 10;
  let middleBoundary = gaps[1] || 20;
  let outerBoundary = gaps[2] || 30;
  if (innerBoundary > 15) innerBoundary = 10;
  if (middleBoundary > 25) middleBoundary = 20;
  if (outerBoundary > 40) outerBoundary = 35;
  for (const suburb of sorted) {
    const distance = suburb.distanceKm || 0;
    if (distance <= innerBoundary) rings.inner.push(suburb);
    else if (distance <= middleBoundary) rings.middle.push(suburb);
    else if (distance <= outerBoundary) rings.outer.push(suburb);
    else rings.satellite.push(suburb);
  }
  return rings;
}
function referenceSmartSelect(suburbs, count = 11, centerCoords) {
  if (suburbs.length === 0) return [];
  let centerPoint = centerCoords;
  if (!centerPoint) {
    const centerSuburb = suburbs.reduce((closest, suburb) =>
      (suburb.distanceKm || 0) < (closest.distanceKm || Infinity) ? suburb : closest,
    );
    centerPoint = { lat: centerSuburb.latitude, lng: centerSuburb.longitude };
  }
  const significant = referenceSignificant(suburbs);
  const commercial = referenceCommercial(suburbs);
  const rings = referenceRings(suburbs);
  const scored = suburbs.map((suburb) => {
    let score = 0;
    if (!suburb.population) score = -1000;
    else {
      const percentile = referencePercentile(suburb, suburbs);
      if (percentile > 0.9) score += 100;
      else if (percentile > 0.8) score += 80;
      else if (percentile > 0.7) score += 60;
      else if (percentile > 0.5) score += 40;
      else score += percentile * 40;
      if (referenceRegional(suburb, suburbs)) score += 30;
      if (commercial.has(suburb.id)) score += 25;
      if (significant.has(suburb.id)) score += 20;
      if (suburb.populationDensity && suburb.populationDensity > 1000) score += 15;
    }
    return { suburb, score };
  });
  scored.sort((a, b) => b.score - a.score);
  const selected = [];
  const quotas = {
    inner: Math.max(2, Math.floor(count * 0.25)),
    middle: Math.max(3, Math.floor(count * 0.35)),
    outer: Math.max(3, Math.floor(count * 0.3)),
    satellite: Math.floor(count * 0.1),
  };
  for (const [ring, quota] of Object.entries(quotas)) {
    const ringSuburbs = scored.filter((s) => rings[ring].includes(s.suburb)).slice(0, quota);
    for (const { suburb } of ringSuburbs) {
      if (selected.length >= count) break;
      if (!selected.includes(suburb)) selected.push(suburb);
    }
  }
  if (selected.length < count) {
    for (const { suburb } of scored) {
      if (selected.length >= count) break;
      if (!selected.includes(suburb)) selected.push(suburb);
    }
  }
  return selected.slice(0, count);
}
function generateSuburbs(seed, n, options = {}) {
  const rng = makeRng(seed);
  const center = options.center || { lat: -28.0167, lng: 153.4 };
  const suburbList = [];
  for (let i = 0; i < n; i++) {
    const r = Math.sqrt(rng()) * (options.radiusKm || 95);
    const angle = rng() * Math.PI * 2;
    const latitude = center.lat + (r * Math.cos(angle)) / 111.32;
    const longitude = center.lng + (r * Math.sin(angle)) / (111.32 * Math.cos(center.lat * Math.PI / 180));
    const hasPop = rng() > 0.12;
    const population = hasPop ? Math.floor(rng() ** 2 * 45000) + (rng() > 0.5 ? 500 : 0) : undefined;
    const distance = hDist({ latitude: center.lat, longitude: center.lng }, { latitude, longitude });
    const direction = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.floor(rng() * 8)];
    suburbList.push({
      id: options.duplicateCoords && i % 17 === 0 ? Math.max(1, i) : i + 1,
      name: `Suburb ${i + 1} ${String.fromCharCode(65 + (i % 26))}`,
      postcode: rng() > 0.1 ? String(4000 + (i % 100)) : undefined,
      state: 'QLD',
      latitude,
      longitude,
      distanceKm: Math.round(distance * 10) / 10,
      direction,
      population,
      populationDensity: hasPop && rng() > 0.4 ? Math.floor(500 + rng() * 3000) : undefined,
      households: hasPop ? Math.floor(rng() * 10000) : undefined,
      medianAge: hasPop ? 25 + Math.floor(rng() * 30) : undefined,
    });
  }
  return { center, suburbs: suburbList };
}
test('footer selection property: optimised smart selection matches the O(n^2) reference across random datasets', () => {
  for (let seed = 1; seed <= 35; seed++) {
    const rng = makeRng(seed * 97 + 11);
    const n = 2 + Math.floor(rng() * 70);
    const { center, suburbs } = generateSuburbs(seed * 1009, n, {
      center: seed % 5 === 0 ? { lat: 0, lng: 0 } : seed % 7 === 0 ? { lat: 60, lng: 179.9 } : undefined,
      radiusKm: 10 + rng() * 95,
      duplicateCoords: seed % 6 === 0,
    });
    if (seed % 9 === 0) {
      suburbs.forEach((s) => { s.population = undefined; s.populationDensity = undefined; });
    }
    if (seed % 11 === 0) {
      const copy = { ...suburbs[0] };
      suburbs.push({ ...copy, id: copy.id, name: 'Duplicate id copy' });
      suburbs.push({ ...copy, id: 999999, name: 'Same coords copy' });
    }
    const count = [0, 1, 5, 11, 20, n + 5][Math.floor(rng() * 6)];
    const inputSnapshot = JSON.stringify(suburbs);
    const expected = referenceSmartSelect(suburbs, count, center).map((s) => s.id);
    const actualSuburbs = selection.smartSelectLocations(suburbs, count, center);
    assert.deepEqual(actualSuburbs.map((s) => s.id), expected, `seed ${seed} count ${count}`);
    assert.equal(JSON.stringify(suburbs), inputSnapshot, 'selection must not mutate input');
    assert.equal(new Set(actualSuburbs).size, actualSuburbs.length);
    for (const selected of actualSuburbs) {
      assert.ok(suburbs.includes(selected));
    }
  }
});
test('footer selection property: rings partition every suburb once and helpers preserve invariants', () => {
  const rng = makeRng(505);
  for (let i = 0; i < 20; i++) {
    const { center, suburbs } = generateSuburbs(900 + i, 1 + Math.floor(rng() * 80));
    const rings = selection.analyzeDistanceRings(suburbs, center);
    const all = [...rings.inner, ...rings.middle, ...rings.outer, ...rings.satellite];
    assert.equal(all.length, suburbs.length);
    assert.equal(new Set(all).size, suburbs.length);
    for (const key of ['inner', 'middle', 'outer', 'satellite']) {
      for (let j = 1; j < rings[key].length; j++) {
        assert.ok((rings[key][j - 1].distanceKm || 0) <= (rings[key][j].distanceKm || 0));
      }
    }
    const significant = selection.findSignificantSuburbs(suburbs);
    const commercial = selection.detectCommercialCenters(suburbs);
    for (const id of commercial) {
      const suburb = suburbs.find((s) => s.id === id);
      assert.ok(suburb.population >= 2000);
    }
    assert.ok(significant.size <= suburbs.filter((s) => s.population).length);
  }
  const sample = generateSuburbs(777, 4).suburbs;
  const sortedPopulations = sample.map((s) => s.population || 0).filter((p) => p > 0).sort((a, b) => a - b);
  for (const suburb of sample) {
    const p = selection.calculatePopulationPercentile(suburb, sortedPopulations);
    assert.ok(p >= 0 && p <= 1);
    if (!suburb.population) assert.equal(p, 0);
  }
  assert.equal(selection.calculatePopulationPercentile({ ...sample[0], population: undefined }, []), 0);
});
test('footer featured-suburb property: best_match prefers populated matches, dedupes ids, and all_variations keeps every match', () => {
  const suburbs = [
    { id: 1, name: 'Springfield', state: 'QLD', latitude: -27.6, longitude: 152.9, distanceKm: 1, direction: 'N' },
    { id: 2, name: 'Springfield Lakes', state: 'QLD', latitude: -27.6, longitude: 152.9, distanceKm: 20, direction: 'N', population: 45000 },
    { id: 3, name: 'Springfield North', state: 'QLD', latitude: -27.6, longitude: 152.9, distanceKm: 5, direction: 'N', population: 45000 },
    { id: 4, name: 'Other', state: 'QLD', latitude: -27.6, longitude: 152.9, distanceKm: 2, direction: 'N', population: 30000 },
  ];
  const best = selection.processFeaturedSuburbs(['Springfield'], suburbs, -28, 153, 'best_match');
  assert.equal(best.length, 1);
  assert.ok(best[0].id === 2 || best[0].id === 3);
  assert.ok(best[0].population > 0);
  const all = selection.processFeaturedSuburbs(['Springfield', 'springfield', 'Other'], suburbs, -28, 153, 'all_variations');
  assert.deepEqual(all.map((s) => s.id), [1, 2, 3, 4]);
  assert.equal(new Set(all.map((s) => s.id)).size, all.length);
  const missing = selection.processFeaturedSuburbs(['Nowhere'], suburbs, -28, 153, 'best_match');
  assert.deepEqual(missing, []);
  const single = selection.selectBestSuburbMatch('springfield', [suburbs[1]], -28, 153);
  assert.equal(single, suburbs[1]);
  assert.throws(() => selection.selectBestSuburbMatch('none', [], -28, 153), /No matches/);
  const tie = selection.selectBestSuburbMatch('Beta', [
    { id: 10, name: 'Beta Heights', state: 'QLD', latitude: 0, longitude: 0, distanceKm: 1, direction: 'N' },
    { id: 11, name: 'Beta', state: 'QLD', latitude: 0, longitude: 0, distanceKm: 5, direction: 'N' },
  ], 0, 0);
  assert.equal(tie.id, 11);
});
test('footer selection property: pure helpers are deterministic and direction is one of the eight compass points', () => {
  const suburb = { id: 1, name: 'X', state: 'QLD', latitude: -28.1, longitude: 153.5, distanceKm: 3, direction: 'N' };
  const result = selection.calculateDistanceAndDirection(suburb, -28.0167, 153.4);
  assert.ok(['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'].includes(result.direction));
  assert.ok(result.distanceKm >= 0);
  assert.equal(selection.calculateDistance({ latitude: -28, longitude: 153 }, { latitude: -28, longitude: 153 }), 0);
  const first = selection.smartSelectLocations(generateSuburbs(42, 30).suburbs, 11, { lat: -28.0167, lng: 153.4 });
  const second = selection.smartSelectLocations(generateSuburbs(42, 30).suburbs, 11, { lat: -28.0167, lng: 153.4 });
  assert.deepEqual(first.map((s) => s.id), second.map((s) => s.id));
});
test('static suburbs property: nearby selection matches full sort including ties, exclusions, and limits', async () => {
  const rng = makeRng(606);
  const tempRoot = await mkdtemp(join(tmpdir(), 'static-suburbs-'));
  const originalCwd = process.cwd();
  try {
    await mkdir(join(tempRoot, 'src', 'data'), { recursive: true });
    const center = { lat: -28.0167, lng: 153.4 };
    const rawSuburbs = [];
    for (let i = 1; i <= 120; i++) {
      const lat = center.lat + (rng() - 0.5) * 1.5;
      const lng = center.lng + (rng() - 0.5) * 1.5;
      const duplicate = i % 13 === 0 ? rawSuburbs[rawSuburbs.length - 1] : null;
      rawSuburbs.push({
        id: i,
        name: i === 10 ? 'Burleigh' : i === 20 ? 'Burleigh Heads' : i === 30 ? 'North Burleigh' : `Suburb ${i}`,
        postcode: i % 5 === 0 ? undefined : String(4000 + i),
        state: 'QLD',
        latitude: duplicate ? duplicate.latitude : lat,
        longitude: duplicate ? duplicate.longitude : lng,
        population: i % 7 === 0 ? undefined : 1000 + i * 37,
        populationDensity: i % 3 === 0 ? 1500 + i : undefined,
        households: 200 + i,
        medianAge: 35,
      });
    }
    await writeFile(join(tempRoot, 'src', 'data', 'suburbs.json'), JSON.stringify({ center, suburbs: rawSuburbs }));
    process.chdir(tempRoot);
    const mod = await importTypeScript(resolve(repoRoot, 'src/utils/static-suburbs.ts'));
    const within = await mod.getSuburbsWithinRadius(center.lat, center.lng, 40);
    for (let i = 0; i < within.length; i++) {
      assert.ok(within[i].distanceKm <= 40);
      if (i > 0) assert.ok(within[i - 1].distanceKm <= within[i].distanceKm);
      assert.ok(['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'].includes(within[i].direction));
    }
    const withPop = await mod.getSuburbsWithPopulation(center.lat, center.lng, 1000);
    assert.equal(withPop.length, rawSuburbs.length);
    const expectedPop = rawSuburbs.find((s) => s.id === 1);
    assert.equal(withPop.find((s) => s.id === 1).population, expectedPop.population);
    assert.equal(withPop.find((s) => s.id === 1).populationDensity, expectedPop.populationDensity);
    assert.equal(withPop.find((s) => s.id === 1).households, expectedPop.households);
    assert.equal(withPop.find((s) => s.id === 1).medianAge, expectedPop.medianAge);
    const details = await mod.getSuburbDetails(30);
    assert.equal(details.id, 30);
    assert.equal(await mod.getSuburbDetails(999999), null);
    const byName = await mod.getSuburbsByName(['Burleigh', 'burleigh heads', 'North Burleigh', 'Missing']);
    assert.deepEqual(byName.map((s) => s.id), [10, 20, 30]);
    const exactPriority = await mod.getSuburbsByName(['Burleigh Heads']);
    assert.equal(exactPriority[0].id, 20);
    const reburleigh = await mod.getSuburbsByName('North Burleigh');
    assert.equal(reburleigh[0].id, 30);
    const referenceNearby = (lat, lng, limit, excludeId) => {
      return rawSuburbs
        .filter((s) => s.id !== excludeId)
        .map((s) => {
          const R = 6371;
          const dLat = (s.latitude - lat) * Math.PI / 180;
          const dLon = (s.longitude - lng) * Math.PI / 180;
          const a = Math.sin(dLat / 2) ** 2 +
            Math.cos(lat * Math.PI / 180) * Math.cos(s.latitude * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
          const distance = 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
          return { ...s, distanceKm: Math.round(distance * 10) / 10 };
        })
        .sort((a, b) => a.distanceKm - b.distanceKm)
        .slice(0, limit);
    };
    for (let i = 0; i < 30; i++) {
      const lat = center.lat + (rng() - 0.5) * 1.5;
      const lng = center.lng + (rng() - 0.5) * 1.5;
      const limit = [1, 3, 9, 15][Math.floor(rng() * 4)];
      const excludeId = rng() > 0.5 ? 1 + Math.floor(rng() * rawSuburbs.length) : undefined;
      const expected = referenceNearby(lat, lng, limit, excludeId);
      const actual = await mod.getNearbySuburbs(lat, lng, limit, excludeId);
      assert.deepEqual(actual.map((s) => ({ id: s.id, distanceKm: s.distanceKm })), expected.map((s) => ({ id: s.id, distanceKm: s.distanceKm })), `lat ${lat} lng ${lng} limit ${limit} exclude ${excludeId}`);
      assert.ok(actual.every((s) => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'].includes(s.direction)));
    }
    assert.deepEqual(await mod.getNearbySuburbs(center.lat, center.lng, 0), []);
    assert.equal(await mod.testConnection(), true);
    assert.deepEqual(await mod.getSuburbsByName(['Missing']), []);
  } finally {
    process.chdir(originalCwd);
    await rm(tempRoot, { recursive: true, force: true });
  }
});
test('static suburbs property: missing suburbs.json yields empty results without throwing', async () => {
  const tempRoot = await mkdtemp(join(tmpdir(), 'static-suburbs-missing-'));
  const originalCwd = process.cwd();
  try {
    process.chdir(tempRoot);
    const mod = await importTypeScript(resolve(repoRoot, 'src/utils/static-suburbs.ts'));
    assert.deepEqual(await mod.getSuburbsWithinRadius(0, 0, 10), []);
    assert.deepEqual(await mod.getSuburbsByName(['Anywhere']), []);
    assert.equal(await mod.getSuburbDetails(1), null);
    assert.deepEqual(await mod.getNearbySuburbs(0, 0, 5), []);
  } finally {
    process.chdir(originalCwd);
    await rm(tempRoot, { recursive: true, force: true });
  }
});

test('footer selection property: selection returns unique references and featured matching prefers populated variants', () => {
  const base = { state: 'QLD', latitude: -28, longitude: 153, direction: 'N' };
  const suburbs = [
    { ...base, id: 1, name: 'No Population A', distanceKm: 1 },
    { ...base, id: 2, name: 'Populated B', distanceKm: 5, population: 5000 },
    { ...base, id: 3, name: 'Populated C', distanceKm: 15, population: 20000 },
    { ...base, id: 4, name: 'Populated D', distanceKm: 25, population: 30000 },
  ];
  const selected = selection.smartSelectLocations(suburbs, 3, { lat: -28, lng: 153 });
  assert.equal(selected.length, 3);
  assert.equal(new Set(selected).size, 3);
  const featured = selection.processFeaturedSuburbs(['Populated'], suburbs, -28, 153, 'best_match');
  assert.equal(featured.length, 1);
  assert.ok(featured[0].population > 0);
});
