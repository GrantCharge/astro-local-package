import * as staticSuburbs from './static-suburbs';
import * as dynamicSuburbs from './locations';
import { siteConfig } from '../config/site';
import type { Suburb } from './locations';
const useStaticData = !import.meta.env.POSTGIS_HOST ||
                      import.meta.env.POSTGIS_HOST === 'localhost' ||
                      import.meta.env.USE_STATIC_SUBURBS === 'true';
const suburbsModule = useStaticData ? staticSuburbs : dynamicSuburbs;
const { getSuburbsWithinRadius, getNearbySuburbs, geocodeAddress } = suburbsModule;
console.log(`Using ${useStaticData ? 'static JSON' : 'PostGIS database'} for suburb data`);
export interface LocationPageData {
  suburb: Suburb;
  nearbySuburbs: Suburb[];
  slug: string;
  url: string;
}
export async function getCenterLocation(): Promise<{ lat: number; lng: number }> {
  const envLat = import.meta.env.SERVICE_CENTER_LAT;
  const envLng = import.meta.env.SERVICE_CENTER_LNG;
  if (envLat && envLng) {
    return {
      lat: parseFloat(envLat),
      lng: parseFloat(envLng)
    };
  }
  if (useStaticData) {
    try {
      const { existsSync, readFileSync } = await import('node:fs');
      const { join } = await import('node:path');
      const projectSuburbsPath = join(process.cwd(), 'src', 'data', 'suburbs.json');
      if (existsSync(projectSuburbsPath)) {
        const fileContent = readFileSync(projectSuburbsPath, 'utf-8');
        const suburbsData = JSON.parse(fileContent);
        if (suburbsData.center) {
          return suburbsData.center;
        }
      }
    } catch (error) {
      console.warn('Could not load center from project suburbs.json:', error);
    }
  }
  const address = siteConfig.fullAddress;
  const geocoded = await geocodeAddress(address);
  if (geocoded) {
    return geocoded;
  }
  throw new Error('Could not determine center location. Please configure center_lat and center_lng in your business.yaml or set SERVICE_CENTER_LAT and SERVICE_CENTER_LNG environment variables.');
}
export function generateLocationSlug(suburb: Suburb): string {
  const namePart = suburb.name.toLowerCase()
    .replace(/[^\w\s-]/g, '') // Remove special characters
    .replace(/\s+/g, '-')      // Replace spaces with hyphens
    .replace(/-+/g, '-')       // Replace multiple hyphens with single
    .trim();
  const statePart = suburb.state.toLowerCase();
  const postcodePart = suburb.postcode || '';
  if (postcodePart) {
    return `${namePart}-${statePart}-${postcodePart}`;
  }
  return `${namePart}-${statePart}`;
}
export function generateLocationUrl(suburb: Suburb): string {
  const mainLocation = import.meta.env.PUBLIC_MAIN_LOCATION || '';
  if (mainLocation && suburb.name.toLowerCase() === mainLocation.toLowerCase()) {
    return '/';
  }
  const slug = generateLocationSlug(suburb);
  return `/locations/${slug}/`;
}
export async function buildLocationPages(): Promise<LocationPageData[]> {
  try {
    const center = await getCenterLocation();
    const radiusKm = siteConfig.locationPages.serviceRadiusKm;
    const maxLocations = siteConfig.locationPages.maxLocationPages;
    console.log(`Building location pages for suburbs within ${radiusKm}km of ${center.lat}, ${center.lng}`);
    let suburbs = await getSuburbsWithinRadius(center.lat, center.lng, radiusKm);
    if (suburbs.length === 0) {
      console.warn('No suburbs found within service radius');
      return [];
    }
    if (suburbs.length > maxLocations) {
      console.log(`Limiting to ${maxLocations} closest suburbs (found ${suburbs.length} total)`);
      suburbs = suburbs.slice(0, maxLocations);
    }
    const mainLocation = import.meta.env.PUBLIC_MAIN_LOCATION || '';
    if (mainLocation) {
      const filteredSuburbs = suburbs.filter(
        suburb => suburb.name.toLowerCase() !== mainLocation.toLowerCase()
      );
      if (filteredSuburbs.length < suburbs.length) {
        console.log(`Skipping main location page for ${mainLocation} (will redirect to homepage)`);
        suburbs = filteredSuburbs;
      }
    }
    console.log(`Processing ${suburbs.length} suburbs for location pages`);
    const batchSize = 5; // Reduced batch size for memory efficiency
    const locationPages: LocationPageData[] = [];
    for (let i = 0; i < suburbs.length; i += batchSize) {
      const batch = suburbs.slice(i, i + batchSize);
      const batchResults = await Promise.all(
        batch.map(async (suburb) => {
          try {
            const nearbySuburbs = await getNearbySuburbs(
              suburb.latitude,
              suburb.longitude,
              9, // Get 9 nearby suburbs for the service area grid
              suburb.id
            );
            return {
              suburb,
              nearbySuburbs,
              slug: generateLocationSlug(suburb),
              url: generateLocationUrl(suburb)
            };
          } catch (error) {
            console.error(`Error processing suburb ${suburb.name}:`, error);
            return {
              suburb,
              nearbySuburbs: [],
              slug: generateLocationSlug(suburb),
              url: generateLocationUrl(suburb)
            };
          }
        })
      );
      locationPages.push(...batchResults);
      console.log(`Processed ${Math.min(i + batchSize, suburbs.length)} of ${suburbs.length} suburbs`);
    }
    return locationPages;
  } catch (error) {
    console.error('Error building location pages:', error);
    return [];
  }
}
export { groupLocationsByDistance, groupLocationsAlphabetically, getFeaturedLocations } from './location-groups';
