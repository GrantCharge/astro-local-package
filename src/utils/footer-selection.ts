import type { SuburbWithPopulation } from './locations';
export function calculateDistance(
  point1: { latitude: number; longitude: number },
  point2: { latitude: number; longitude: number }
): number {
  const R = 6371; // Earth's radius in km
  const dLat = (point2.latitude - point1.latitude) * Math.PI / 180;
  const dLng = (point2.longitude - point1.longitude) * Math.PI / 180;
  const a =
    Math.sin(dLat/2) * Math.sin(dLat/2) +
    Math.cos(point1.latitude * Math.PI / 180) * Math.cos(point2.latitude * Math.PI / 180) *
    Math.sin(dLng/2) * Math.sin(dLng/2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  return R * c;
}
export function calculateDistanceAndDirection(
  suburb: SuburbWithPopulation,
  centerLat: number,
  centerLng: number
): SuburbWithPopulation {
  const distance = calculateDistance(
    { latitude: centerLat, longitude: centerLng },
    { latitude: suburb.latitude, longitude: suburb.longitude }
  );
  const dLng = (suburb.longitude - centerLng) * Math.PI / 180;
  const dLat = (suburb.latitude - centerLat) * Math.PI / 180;
  const angle = Math.atan2(dLng, dLat) * (180 / Math.PI);
  const normalized = (angle + 360) % 360;
  const directions = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const direction = directions[Math.round(normalized / 45) % 8];
  return {
    ...suburb,
    distanceKm: Math.round(distance * 10) / 10,
    direction
  };
}
export function calculatePopulationPercentile(
  suburb: SuburbWithPopulation,
  sortedPopulations: number[]
): number {
  if (sortedPopulations.length === 0 || !suburb.population) return 0;
  let low = 0;
  let high = sortedPopulations.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (sortedPopulations[mid] < suburb.population) low = mid + 1;
    else high = mid;
  }
  return low / sortedPopulations.length;
}
export function findRegionalCenters(suburbs: SuburbWithPopulation[]): boolean[] {
  const n = suburbs.length;
  const regional = new Array<boolean>(n).fill(false);
  const isTarget = new Uint8Array(n);
  let targetCount = 0;
  for (let i = 0; i < n; i++) {
    const population = suburbs[i].population;
    if (population && population >= 1000) {
      isTarget[i] = 1;
      targetCount++;
    }
  }
  if (targetCount === 0) return regional;
  const lat = new Float64Array(n);
  const x = new Float64Array(n);
  const y = new Float64Array(n);
  const z = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const suburb = suburbs[i];
    lat[i] = suburb.latitude;
    const latRad = suburb.latitude * Math.PI / 180;
    const lngRad = suburb.longitude * Math.PI / 180;
    const cosLat = Math.cos(latRad);
    x[i] = cosLat * Math.cos(lngRad);
    y[i] = cosLat * Math.sin(lngRad);
    z[i] = Math.sin(latRad);
  }
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => lat[a] - lat[b]);
  const R = 6371;
  const maxLatDelta = (10 / R) * (180 / Math.PI) + 1e-12;
  const chordMax = 2 * Math.sin(10 / (2 * R));
  const chordMaxSq = chordMax * chordMax * (1 + 1e-12);
  const neighborSum = new Float64Array(n);
  const neighborCount = new Uint32Array(n);
  for (let a = 0; a < n; a++) {
    const i = order[a];
    const si = suburbs[i];
    for (let b = a + 1; b < n; b++) {
      const j = order[b];
      if (lat[j] - lat[i] > maxLatDelta) break;
      if (!isTarget[i] && !isTarget[j]) continue;
      if (si.id === suburbs[j].id) continue;
      const dx = x[i] - x[j];
      const dy = y[i] - y[j];
      const dz = z[i] - z[j];
      if (dx * dx + dy * dy + dz * dz > chordMaxSq) continue;
      if (isTarget[i]) {
        neighborSum[i] += suburbs[j].population || 0;
        neighborCount[i]++;
      }
      if (isTarget[j]) {
        neighborSum[j] += si.population || 0;
        neighborCount[j]++;
      }
    }
  }
  for (let i = 0; i < n; i++) {
    if (!isTarget[i]) continue;
    if (neighborCount[i] === 0) {
      regional[i] = true;
      continue;
    }
    const avgNearbyPop = neighborSum[i] / neighborCount[i];
    regional[i] = (suburbs[i].population as number) > avgNearbyPop * 1.5;
  }
  return regional;
}
export function findSignificantSuburbs(suburbs: SuburbWithPopulation[]): Set<number> {
  const populations = suburbs
    .map(s => s.population || 0)
    .filter(p => p > 0);
  if (populations.length === 0) return new Set();
  const mean = populations.reduce((a, b) => a + b, 0) / populations.length;
  const variance = populations.reduce((sum, p) => sum + Math.pow(p - mean, 2), 0) / populations.length;
  const stdDev = Math.sqrt(variance);
  const threshold = mean + (stdDev * 0.5);
  return new Set(
    suburbs
      .filter(s => s.population && s.population > threshold)
      .map(s => s.id)
  );
}
export function detectCommercialCenters(suburbs: SuburbWithPopulation[]): Set<number> {
  const centers = new Set<number>();
  const candidates: SuburbWithPopulation[] = [];
  let maxAbsLat = 0;
  for (const suburb of suburbs) {
    if (suburb.population && suburb.population >= 2000) {
      candidates.push(suburb);
      const absLat = Math.abs(suburb.latitude);
      if (absLat > maxAbsLat) maxAbsLat = absLat;
    }
  }
  if (candidates.length === 0) return centers;
  const R = 6371;
  const degPerKm = 180 / (Math.PI * R);
  const cellLat = 2 * degPerKm; // ~2km latitude buckets
  const cosMin = Math.max(Math.cos(maxAbsLat * Math.PI / 180), 1e-9);
  const lngTargetCell = cellLat / cosMin;
  const lngCells = Math.max(1, Math.ceil(360 / lngTargetCell));
  const cellLng = 360 / lngCells;
  const angular = 5 / R;
  const maxLatDelta = angular * (180 / Math.PI) + 1e-12;
  const maxLngDelta = Math.min(
    180,
    2 * Math.asin(Math.min(1, Math.sin(angular / 2) / cosMin)) * (180 / Math.PI)
  ) + 1e-12;
  const latRange = Math.floor(maxLatDelta / cellLat) + 1;
  const fullLngScan = lngCells <= 1;
  const lngRange = fullLngScan
    ? 0
    : Math.min(Math.ceil((lngCells - 1) / 2), Math.floor(maxLngDelta / cellLng) + 1);
  const grid = new Map<number, number[]>();
  const clusterOf: number[] = [];
  const clusterMaxPop: number[] = [];
  const clusterLargest: number[] = [];
  const cellKey = (latIdx: number, lngIdx: number) => latIdx * lngCells + lngIdx;
  const longitudeCell = (lng: number) => {
    const raw = Math.floor(((lng + 180) % 360 + 360) % 360 / cellLng);
    return Math.min(lngCells - 1, Math.max(0, raw));
  };
  for (let ci = 0; ci < candidates.length; ci++) {
    const suburb = candidates[ci];
    const latIdx = Math.floor((suburb.latitude + 90) / cellLat);
    const lngIdx = longitudeCell(suburb.longitude);
    let bestCluster = -1;
    const inspectBucket = (bucket: number[] | undefined) => {
      if (!bucket) return;
      for (const memberCi of bucket) {
        const memberCluster = clusterOf[memberCi];
        if (bestCluster !== -1 && memberCluster >= bestCluster) continue;
        if (calculateDistance(suburb, candidates[memberCi]) < 5) {
          bestCluster = memberCluster;
        }
      }
    };
    if (fullLngScan) {
      for (let di = -latRange; di <= latRange; di++) {
        const ni = latIdx + di;
        if (ni < 0) continue;
        inspectBucket(grid.get(cellKey(ni, 0)));
      }
    } else if (lngRange >= Math.ceil((lngCells - 1) / 2)) {
      for (let di = -latRange; di <= latRange; di++) {
        const ni = latIdx + di;
        if (ni < 0) continue;
        for (let nj = 0; nj < lngCells; nj++) {
          inspectBucket(grid.get(cellKey(ni, nj)));
        }
      }
    } else {
      for (let di = -latRange; di <= latRange; di++) {
        const ni = latIdx + di;
        if (ni < 0) continue;
        for (let dj = -lngRange; dj <= lngRange; dj++) {
          const nj = ((lngIdx + dj) % lngCells + lngCells) % lngCells;
          inspectBucket(grid.get(cellKey(ni, nj)));
        }
      }
    }
    let clusterId: number;
    const population = suburb.population || 0;
    if (bestCluster === -1) {
      clusterId = clusterMaxPop.length;
      clusterMaxPop.push(population);
      clusterLargest.push(ci);
    } else {
      clusterId = bestCluster;
      if (population > clusterMaxPop[clusterId]) {
        clusterMaxPop[clusterId] = population;
        clusterLargest[clusterId] = ci;
      }
    }
    clusterOf.push(clusterId);
    const key = cellKey(latIdx, lngIdx);
    const bucket = grid.get(key);
    if (bucket) bucket.push(ci);
    else grid.set(key, [ci]);
  }
  for (const largestCi of clusterLargest) {
    centers.add(candidates[largestCi].id);
  }
  return centers;
}
interface SuburbMatch {
  suburb: SuburbWithPopulation;
  isBaseName: boolean;
  nameMatchScore: number;
  populationScore: number;
  distanceScore: number;
}
export function selectBestSuburbMatch(
  searchTerm: string,
  matches: SuburbWithPopulation[],
  centerLat?: number,
  centerLng?: number
): SuburbWithPopulation {
  if (matches.length === 0) {
    throw new Error(`No matches found for suburb: ${searchTerm}`);
  }
  if (matches.length === 1) {
    console.log(`[Footer] Single match for "${searchTerm}": ${matches[0].name}`);
    return matches[0];
  }
  const searchTermLower = searchTerm.toLowerCase().trim();
  const maxPop = Math.max(...matches.map(m => m.population || 0));
  const maxDist = Math.max(...matches.map(m => m.distanceKm || 0));
  const scoredMatches: SuburbMatch[] = matches.map(suburb => {
    const suburbNameLower = suburb.name.toLowerCase();
    const isBaseName = suburbNameLower === searchTermLower;
    let nameMatchScore = 0;
    if (isBaseName) {
      nameMatchScore = 100; // Perfect match
    } else if (suburbNameLower.startsWith(searchTermLower + ' ')) {
      nameMatchScore = 50; // Starts with search term
    } else if (suburbNameLower.includes(searchTermLower)) {
      nameMatchScore = 25; // Contains search term
    }
    const populationScore = maxPop > 0 && suburb.population
      ? (suburb.population / maxPop) * 100
      : 0;
    const distanceScore = maxDist > 0 && suburb.distanceKm !== undefined
      ? ((maxDist - suburb.distanceKm) / maxDist) * 100
      : 0;
    return {
      suburb,
      isBaseName,
      nameMatchScore,
      populationScore,
      distanceScore
    };
  });
  scoredMatches.sort((a, b) => {
    const aHasPop = (a.suburb.population || 0) > 0;
    const bHasPop = (b.suburb.population || 0) > 0;
    if (aHasPop !== bHasPop) {
      return aHasPop ? -1 : 1;
    }
    if (a.populationScore !== b.populationScore) {
      return b.populationScore - a.populationScore;
    }
    if (a.isBaseName !== b.isBaseName) {
      return a.isBaseName ? -1 : 1;
    }
    if (a.nameMatchScore !== b.nameMatchScore) {
      return b.nameMatchScore - a.nameMatchScore;
    }
    if (a.distanceScore !== b.distanceScore) {
      return b.distanceScore - a.distanceScore;
    }
    return a.suburb.name.localeCompare(b.suburb.name);
  });
  const selected = scoredMatches[0].suburb;
  console.log(`[Footer] Selecting best match for "${searchTerm}" from ${matches.length} options:`);
  console.log(`  Selected: ${selected.name} (pop: ${selected.population || 'N/A'}, dist: ${selected.distanceKm}km)`);
  if (scoredMatches.length > 1) {
    console.log(`  Other options were: ${scoredMatches.slice(1).map(m => m.suburb.name).join(', ')}`);
  }
  console.log(`  Reason: ${
    scoredMatches[0].isBaseName ? 'Base name match' :
    scoredMatches[0].populationScore > 0 ? `Highest population (${selected.population})` :
    scoredMatches[0].distanceScore > 0 ? `Closest distance (${selected.distanceKm}km)` :
    'Alphabetical order'
  }`);
  return selected;
}
export function processFeaturedSuburbs(
  featuredSuburbNames: string[],
  allSuburbs: SuburbWithPopulation[],
  centerLat: number,
  centerLng: number,
  selectionMode: 'best_match' | 'all_variations' = 'best_match'
): SuburbWithPopulation[] {
  const selectedSuburbs: SuburbWithPopulation[] = [];
  const addedSuburbIds = new Set<number>(); // Track added suburbs to prevent duplicates
  for (const searchTerm of featuredSuburbNames) {
    const searchLower = searchTerm.toLowerCase().trim();
    const matches = allSuburbs.filter(suburb => {
      const suburbLower = suburb.name.toLowerCase();
      return suburbLower === searchLower || // Exact match
             suburbLower.startsWith(searchLower + ' ') || // Starts with term + space (e.g., "Salisbury North")
             suburbLower.startsWith(searchLower) || // Starts with term (e.g., "Burleigh" → "Burleigh Heads")
             suburbLower.includes(' ' + searchLower + ' ') || // Contains as word in middle
             suburbLower.endsWith(' ' + searchLower); // Ends with term
    });
    if (matches.length === 0) {
      console.warn(`[Footer] No matches found for featured suburb: "${searchTerm}"`);
      continue;
    }
    if (selectionMode === 'all_variations') {
      for (const suburb of matches) {
        if (!addedSuburbIds.has(suburb.id)) {
          selectedSuburbs.push(suburb);
          addedSuburbIds.add(suburb.id);
        }
      }
    } else {
      const bestMatch = selectBestSuburbMatch(searchTerm, matches, centerLat, centerLng);
      if (!addedSuburbIds.has(bestMatch.id)) {
        selectedSuburbs.push(bestMatch);
        addedSuburbIds.add(bestMatch.id);
      }
    }
  }
  return selectedSuburbs;
}
export function analyzeDistanceRings(
  suburbs: SuburbWithPopulation[],
  center: { lat: number; lng: number }
): { [key: string]: SuburbWithPopulation[] } {
  const sorted = [...suburbs].sort((a, b) => (a.distanceKm || 0) - (b.distanceKm || 0));
  const rings: { [key: string]: SuburbWithPopulation[] } = {
    inner: [],
    middle: [],
    outer: [],
    satellite: []
  };
  if (sorted.length === 0) return rings;
  const gaps: number[] = [];
  let lastDistance = 0;
  for (let i = 1; i < sorted.length; i++) {
    const gap = (sorted[i].distanceKm || 0) - (sorted[i-1].distanceKm || 0);
    if (gap > 2) { // Gap of more than 2km suggests a natural break
      gaps.push(sorted[i].distanceKm || 0);
    }
  }
  let innerBoundary = gaps[0] || 10;
  let middleBoundary = gaps[1] || 20;
  let outerBoundary = gaps[2] || 30;
  if (innerBoundary > 15) innerBoundary = 10;
  if (middleBoundary > 25) middleBoundary = 20;
  if (outerBoundary > 40) outerBoundary = 35;
  for (const suburb of sorted) {
    const distance = suburb.distanceKm || 0;
    if (distance <= innerBoundary) {
      rings.inner.push(suburb);
    } else if (distance <= middleBoundary) {
      rings.middle.push(suburb);
    } else if (distance <= outerBoundary) {
      rings.outer.push(suburb);
    } else {
      rings.satellite.push(suburb);
    }
  }
  return rings;
}
export function smartSelectLocations(
  suburbs: SuburbWithPopulation[],
  count: number = 11,
  centerCoords?: { lat: number; lng: number }
): SuburbWithPopulation[] {
  if (suburbs.length === 0) return [];
  console.log(`Smart selection starting with ${suburbs.length} suburbs`);
  let centerPoint = centerCoords;
  if (!centerPoint) {
    const centerSuburb = suburbs.reduce((closest, suburb) =>
      (suburb.distanceKm || 0) < (closest.distanceKm || Infinity) ? suburb : closest
    );
    centerPoint = { lat: centerSuburb.latitude, lng: centerSuburb.longitude };
  }
  const significantSuburbs = findSignificantSuburbs(suburbs);
  const commercialCenters = detectCommercialCenters(suburbs);
  const regionalCenters = findRegionalCenters(suburbs);
  const distanceRings = analyzeDistanceRings(suburbs, centerPoint);
  const sortedPopulations = suburbs
    .map(s => s.population || 0)
    .filter(p => p > 0)
    .sort((a, b) => a - b);
  console.log(`Found ${significantSuburbs.size} significant suburbs, ${commercialCenters.size} commercial centers`);
  const scoredSuburbs = suburbs.map((suburb, index) => {
    let score = 0;
    if (!suburb.population) {
      score = -1000; // Start with massive negative score
    } else {
      const percentile = calculatePopulationPercentile(suburb, sortedPopulations);
      if (percentile > 0.9) score += 100;
      else if (percentile > 0.8) score += 80;
      else if (percentile > 0.7) score += 60;
      else if (percentile > 0.5) score += 40;
      else score += percentile * 40;
      if (regionalCenters[index]) {
        score += 30;
      }
      if (commercialCenters.has(suburb.id)) {
        score += 25;
      }
      if (significantSuburbs.has(suburb.id)) {
        score += 20;
      }
      if (suburb.populationDensity && suburb.populationDensity > 1000) {
        score += 15;
      }
    }
    return { suburb, score };
  });
  scoredSuburbs.sort((a, b) => b.score - a.score);
  const selected: SuburbWithPopulation[] = [];
  const selectedSet = new Set<SuburbWithPopulation>();
  const ringQuotas = {
    inner: Math.max(2, Math.floor(count * 0.25)),     // 25% inner
    middle: Math.max(3, Math.floor(count * 0.35)),    // 35% middle
    outer: Math.max(3, Math.floor(count * 0.30)),     // 30% outer
    satellite: Math.floor(count * 0.10)               // 10% satellite
  };
  const ringSets: Record<string, Set<SuburbWithPopulation>> = {
    inner: new Set(distanceRings.inner),
    middle: new Set(distanceRings.middle),
    outer: new Set(distanceRings.outer),
    satellite: new Set(distanceRings.satellite)
  };
  for (const [ring, quota] of Object.entries(ringQuotas)) {
    const ringSet = ringSets[ring];
    const ringSuburbs = scoredSuburbs
      .filter(s => ringSet.has(s.suburb))
      .slice(0, quota);
    for (const { suburb } of ringSuburbs) {
      if (selected.length >= count) break;
      if (!selectedSet.has(suburb)) {
        selected.push(suburb);
        selectedSet.add(suburb);
      }
    }
  }
  if (selected.length < count) {
    for (const { suburb } of scoredSuburbs) {
      if (selected.length >= count) break;
      if (!selectedSet.has(suburb)) {
        selected.push(suburb);
        selectedSet.add(suburb);
      }
    }
  }
  const finalSelection = selected.slice(0, count);
  const scoresById = new Map<number, number>();
  for (const { suburb, score } of scoredSuburbs) {
    if (!scoresById.has(suburb.id)) scoresById.set(suburb.id, score);
  }
  console.log('Selected suburbs for footer:');
  finalSelection.forEach((suburb, i) => {
    const score = scoresById.get(suburb.id) || 0;
    console.log(`${i + 1}. ${suburb.name} (pop: ${suburb.population || 'N/A'}, dist: ${suburb.distanceKm}km, score: ${score})`);
  });
  return finalSelection;
}
