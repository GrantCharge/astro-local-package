import * as staticSuburbs from './static-suburbs';
import * as dynamicSuburbs from './locations';
import { getCenterLocation, generateLocationSlug, generateLocationUrl } from './location-builder';
import { calculateDistanceAndDirection, processFeaturedSuburbs, smartSelectLocations } from './footer-selection';
import { siteConfig } from '../config/site';
import type { SuburbWithPopulation } from './locations';
const useStaticData = !import.meta.env.POSTGIS_HOST ||
                      import.meta.env.POSTGIS_HOST === 'localhost' ||
                      import.meta.env.USE_STATIC_SUBURBS === 'true';
const suburbsModule = useStaticData ? staticSuburbs : dynamicSuburbs;
const { getSuburbsWithPopulation, getSuburbsByName } = suburbsModule;
console.log(`[Footer] Using ${useStaticData ? 'static JSON' : 'PostGIS database'} for suburb data`);
export interface FooterLocationData {
  suburb: SuburbWithPopulation;
  slug: string;
  url: string;
}
export async function getFooterLocations(): Promise<FooterLocationData[]> {
  try {
    const center = await getCenterLocation();
    const radiusKm = siteConfig.locationPages.serviceRadiusKm;
    const manualSuburbs = siteConfig.locationPages.footerFeaturedSuburbs;
    if (manualSuburbs && manualSuburbs.length > 0) {
      console.log(`[Footer] Using manual footer suburbs: ${manualSuburbs.join(', ')}`);
      const selectionMode = (siteConfig.locationPages as any).suburbSelectionMode || 'best_match';
      const suburbLimit = (siteConfig.locationPages as any).suburbLimit;
      const autoSupplement = (siteConfig.locationPages as any).autoSupplement !== false; // Default true for backward compatibility
      const requestedSuburbs = await getSuburbsByName(manualSuburbs as string[]);
      const suburbsWithDistance = requestedSuburbs.map(suburb =>
        calculateDistanceAndDirection(suburb, center.lat, center.lng)
      );
      const selectedSuburbs = processFeaturedSuburbs(
        manualSuburbs as string[],
        suburbsWithDistance,
        center.lat,
        center.lng,
        selectionMode
      );
      const outsideRadius = selectedSuburbs.filter(s => s.distanceKm > radiusKm);
      if (outsideRadius.length > 0) {
        console.log(`[Footer] Note: ${outsideRadius.length} suburbs are outside the ${radiusKm}km service radius:`);
        outsideRadius.forEach(s => console.log(`  - ${s.name}: ${s.distanceKm}km`));
      }
      if (selectedSuburbs.length < manualSuburbs.length) {
        console.warn(`[Footer] Some featured suburbs not found. Found ${selectedSuburbs.length} of ${manualSuburbs.length}`);
        const foundNames = selectedSuburbs.map(s => s.name.toLowerCase());
        const missingSuburbs = manualSuburbs.filter(name =>
          !foundNames.some(found => found.includes(name.toLowerCase()) || name.toLowerCase().includes(found))
        );
        if (missingSuburbs.length > 0) {
          console.warn(`[Footer] Missing suburbs: ${missingSuburbs.join(', ')}`);
        }
      }
      let finalSuburbs = selectedSuburbs;
      if (autoSupplement && selectedSuburbs.length < 11) {
        console.log(`[Footer] Auto-supplementing with ${11 - selectedSuburbs.length} additional suburbs via smart selection`);
        const allSuburbsInRadius = await getSuburbsWithPopulation(center.lat, center.lng, radiusKm);
        const selectedIds = new Set(selectedSuburbs.map(s => s.id));
        const additionalSuburbs = smartSelectLocations(
          allSuburbsInRadius.filter(s => !selectedIds.has(s.id)),
          11 - selectedSuburbs.length,
          center
        );
        finalSuburbs = [...selectedSuburbs, ...additionalSuburbs];
      }
      if (suburbLimit && suburbLimit > 0) {
        finalSuburbs = finalSuburbs.slice(0, suburbLimit);
      }
      return finalSuburbs.map(suburb => ({
        suburb,
        slug: generateLocationSlug(suburb),
        url: generateLocationUrl(suburb)
      }));
    }
    console.log('Using smart selection for footer suburbs');
    const allSuburbs = await getSuburbsWithPopulation(center.lat, center.lng, radiusKm);
    console.log(`getSuburbsWithPopulation returned ${allSuburbs.length} suburbs`);
    if (allSuburbs.length === 0) {
      console.warn('No suburbs found for footer selection. Please ensure suburbs.json is properly configured.');
      return [];
    }
    const selectedSuburbs = smartSelectLocations(allSuburbs, 11, center);
    return selectedSuburbs.map(suburb => ({
      suburb,
      slug: generateLocationSlug(suburb),
      url: generateLocationUrl(suburb)
    }));
  } catch (error) {
    console.error('Error getting footer locations:', error);
    return [];
  }
}
let cachedFooterLocations: FooterLocationData[] | null = null;
export async function getCachedFooterLocations(): Promise<FooterLocationData[]> {
  if (!cachedFooterLocations) {
    cachedFooterLocations = await getFooterLocations();
  }
  return cachedFooterLocations;
}
