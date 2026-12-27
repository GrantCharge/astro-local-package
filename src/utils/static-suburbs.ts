import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Suburb, SuburbWithPopulation } from './locations';
let cachedSuburbs: SuburbWithPopulation[] | null = null;
function loadSuburbs(): SuburbWithPopulation[] {
  if (cachedSuburbs) {
    return cachedSuburbs;
  }
  try {
    const projectSuburbsPath = join(process.cwd(), 'src', 'data', 'suburbs.json');
    if (existsSync(projectSuburbsPath)) {
      const fileContent = readFileSync(projectSuburbsPath, 'utf-8');
      const suburbsData = JSON.parse(fileContent);
      cachedSuburbs = suburbsData.suburbs.map((s: any) => ({
        id: s.id,
        name: s.name,
        postcode: s.postcode || undefined,
        state: s.state,
        latitude: s.latitude,
        longitude: s.longitude,
        distanceKm: s.distanceKm,
        direction: s.direction,
        population: s.population || undefined,
        populationDensity: s.populationDensity || undefined,
        households: s.households || undefined,
        medianAge: s.medianAge || undefined,
      }));
      console.log(`Loaded ${cachedSuburbs.length} suburbs from project's suburbs.json`);
      return cachedSuburbs;
    }
  } catch (error) {
    console.error('Error loading suburbs.json from project:', error);
  }
  console.warn('No suburbs.json found in project. Please generate suburbs data using export-suburbs.ts');
  cachedSuburbs = [];
  return cachedSuburbs;
}
function calculateDirection(fromLat: number, fromLng: number, toLat: number, toLng: number): string {
  const dLng = toLng - fromLng;
  const dLat = toLat - fromLat;
  const angle = Math.atan2(dLng, dLat) * (180 / Math.PI);
  const normalized = (angle + 360) % 360;
  const directions = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const index = Math.round(normalized / 45) % 8;
  return directions[index];
}
function calculateDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371; // Earth's radius in km
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLon/2) * Math.sin(dLon/2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  return R * c;
}
export async function getSuburbsWithinRadius(
  centerLat: number,
  centerLng: number,
  radiusKm: number
): Promise<SuburbWithPopulation[]> {
  const suburbs = loadSuburbs();
  return suburbs
    .map(suburb => {
      const distance = calculateDistance(centerLat, centerLng, suburb.latitude, suburb.longitude);
      const direction = calculateDirection(centerLat, centerLng, suburb.latitude, suburb.longitude);
      return {
        ...suburb,
        distanceKm: Math.round(distance * 10) / 10,
        direction,
      };
    })
    .filter(suburb => suburb.distanceKm <= radiusKm)
    .sort((a, b) => a.distanceKm - b.distanceKm);
}
export async function getSuburbDetails(suburbId: number): Promise<SuburbWithPopulation | null> {
  const suburbs = loadSuburbs();
  return suburbs.find(s => s.id === suburbId) || null;
}
export async function getSuburbsByName(names: string[] | string): Promise<SuburbWithPopulation[]> {
  const suburbs = loadSuburbs();
  const nameArray = Array.isArray(names) ? names : [names];
  const matched: SuburbWithPopulation[] = [];
  const addedIds = new Set<number>(); // Prevent duplicates
  for (const searchName of nameArray) {
    const searchLower = searchName.trim().toLowerCase();
    let found = suburbs.find(s =>
      s.name.toLowerCase() === searchLower
    );
    if (!found) {
      found = suburbs.find(s =>
        s.name.toLowerCase().startsWith(searchLower + ' ') ||
        s.name.toLowerCase().startsWith(searchLower)
      );
    }
    if (!found) {
      found = suburbs.find(s =>
        s.name.toLowerCase().includes(searchLower)
      );
    }
    if (!found) {
      const cleanedSearch = searchLower
        .replace(/^(north|south|east|west|upper|lower|new|old|mount|mt|port|cape)\s+/i, '')
        .replace(/\s+(north|south|east|west|heads|waters|beach|park|heights|hills|valley|creek|bay|point|grove|woods|quays|lakes|gardens|downs|ridge|fields|town|city|central|junction|crossing|estate|village)$/i, '');
      found = suburbs.find(s => {
        const cleanedName = s.name.toLowerCase()
          .replace(/^(north|south|east|west|upper|lower|new|old|mount|mt|port|cape)\s+/i, '')
          .replace(/\s+(north|south|east|west|heads|waters|beach|park|heights|hills|valley|creek|bay|point|grove|woods|quays|lakes|gardens|downs|ridge|fields|town|city|central|junction|crossing|estate|village)$/i, '');
        return cleanedName === cleanedSearch;
      });
    }
    if (found && !addedIds.has(found.id)) {
      matched.push(found);
      addedIds.add(found.id);
    } else if (!found) {
      console.warn(`[Static Suburbs] Suburb not found: "${searchName}"`);
    }
  }
  console.log(`[Static Suburbs] Found ${matched.length} of ${nameArray.length} requested suburbs`);
  return matched;
}
export async function getNearbySuburbs(
  lat: number,
  lng: number,
  limit: number = 10,
  excludeId?: number
): Promise<SuburbWithPopulation[]> {
  const suburbs = loadSuburbs();
  const count = Math.trunc(limit);
  if (!Number.isFinite(count) || count < 0) {
    return suburbs
      .filter(s => s.id !== excludeId)
      .map(suburb => {
        const distance = calculateDistance(lat, lng, suburb.latitude, suburb.longitude);
        const direction = calculateDirection(lat, lng, suburb.latitude, suburb.longitude);
        return {
          ...suburb,
          distanceKm: Math.round(distance * 10) / 10,
          direction,
        };
      })
      .sort((a, b) => a.distanceKm - b.distanceKm)
      .slice(0, limit);
  }
  if (count === 0) return [];
  const selected: Array<{ suburb: SuburbWithPopulation; distanceKm: number }> = [];
  for (const suburb of suburbs) {
    if (suburb.id === excludeId) continue;
    const distance = calculateDistance(lat, lng, suburb.latitude, suburb.longitude);
    const distanceKm = Math.round(distance * 10) / 10;
    if (selected.length === count && !(distanceKm < selected[count - 1].distanceKm)) {
      continue;
    }
    let position = selected.length;
    while (position > 0 && selected[position - 1].distanceKm > distanceKm) {
      position--;
    }
    selected.splice(position, 0, { suburb, distanceKm });
    if (selected.length > count) selected.pop();
  }
  return selected.map(({ suburb, distanceKm }) => ({
    ...suburb,
    distanceKm,
    direction: calculateDirection(lat, lng, suburb.latitude, suburb.longitude),
  }));
}
export async function testConnection(): Promise<boolean> {
  const suburbs = loadSuburbs();
  console.log(`Static suburbs data loaded: ${suburbs.length} suburbs`);
  return true;
}
export async function getSuburbsWithPopulation(
  centerLat: number,
  centerLng: number,
  radiusKm: number
): Promise<SuburbWithPopulation[]> {
  const suburbs = await getSuburbsWithinRadius(centerLat, centerLng, radiusKm);
  return suburbs as SuburbWithPopulation[];
}
export async function closePool(): Promise<void> {
}
export async function geocodeAddress(address: string): Promise<{ lat: number; lng: number } | null> {
  console.warn('Geocoding not available with static data. Please configure center coordinates in your business.yaml or environment variables.');
  return null;
}
