import { siteConfig } from '../config/site';
const CACHE_DURATION_DAYS = 30;
const CACHE_DURATION_MS = CACHE_DURATION_DAYS * 24 * 60 * 60 * 1000;
interface PlaceIdCache {
  placeId: string | null;
  timestamp: number;
}
function parseCache(cacheString: string | undefined): PlaceIdCache | null {
  if (!cacheString) return null;
  const [placeId, timestampStr] = cacheString.split('|');
  const timestamp = parseInt(timestampStr);
  if (isNaN(timestamp)) return null;
  return {
    placeId: placeId === 'null' ? null : placeId,
    timestamp
  };
}
function isCacheValid(cache: PlaceIdCache): boolean {
  const now = Date.now();
  const age = now - cache.timestamp;
  return age < CACHE_DURATION_MS;
}
function getCacheExpiryInfo(cache: PlaceIdCache): string {
  const now = Date.now();
  const age = now - cache.timestamp;
  const daysRemaining = Math.floor((CACHE_DURATION_MS - age) / (1000 * 60 * 60 * 24));
  if (daysRemaining > 0) {
    return `expires in ${daysRemaining} day${daysRemaining === 1 ? '' : 's'}`;
  } else {
    return 'expired';
  }
}
export async function discoverBusinessPlaceId(
  businessName: string,
  address: string,
  apiKey: string
): Promise<string | null> {
  const cachedData = parseCache(siteConfig.googleMaps.discoveredCache);
  if (cachedData && isCacheValid(cachedData)) {
    console.log(`[Google Maps] Using cached Place ID (${getCacheExpiryInfo(cachedData)})`);
    return cachedData.placeId;
  }
  if (cachedData) {
    console.log('[Google Maps] Cache expired, discovering Place ID...');
  } else {
    console.log('[Google Maps] No cache found, discovering Place ID...');
  }
  const query = `${businessName} at ${address}`;
  const encodedQuery = encodeURIComponent(query);
  const url = `https://maps.googleapis.com/maps/api/place/textsearch/json?query=${encodedQuery}&key=${apiKey}`;
  try {
    console.log(`[Google Maps] Would search for: "${query}"`);
    console.log('[Google Maps] Note: Places API discovery needs server-side implementation');
    return null;
  } catch (error) {
    console.warn('[Google Maps] Could not discover business Place ID:', error);
    return null;
  }
}
export async function getMapEmbedConfig() {
  if (siteConfig.googleMaps.embed) {
    console.log('[Google Maps] Using provided iframe embed');
    return {
      type: 'iframe' as const,
      content: siteConfig.googleMaps.embed
    };
  }
  if (siteConfig.googleMaps.placeId) {
    console.log('[Google Maps] Using provided Place ID');
    return {
      type: 'place' as const,
      placeId: siteConfig.googleMaps.placeId,
      apiKey: siteConfig.googleMaps.apiKey
    };
  }
  if (siteConfig.fullAddress && siteConfig.googleMaps.apiKey) {
    const discoveredPlaceId = await discoverBusinessPlaceId(
      siteConfig.businessName,
      siteConfig.fullAddress,
      siteConfig.googleMaps.apiKey
    );
    if (discoveredPlaceId) {
      console.log('[Google Maps] Using discovered Place ID');
      return {
        type: 'place' as const,
        placeId: discoveredPlaceId,
        apiKey: siteConfig.googleMaps.apiKey
      };
    }
  }
  console.log('[Google Maps] Using address-based embed (fallback)');
  return {
    type: 'address' as const,
    address: siteConfig.fullAddress,
    businessName: siteConfig.businessName,
    apiKey: siteConfig.googleMaps.apiKey
  };
}
let cachedMapConfig: Awaited<ReturnType<typeof getMapEmbedConfig>> | null = null;
export async function getCachedMapEmbedConfig() {
  if (cachedMapConfig === null) {
    cachedMapConfig = await getMapEmbedConfig();
  }
  return cachedMapConfig;
}
export function generateEmbedUrl(config: Awaited<ReturnType<typeof getMapEmbedConfig>>): string {
  if (config.type === 'iframe') {
    const srcMatch = config.content.match(/src="([^"]+)"/);
    return srcMatch ? srcMatch[1] : '';
  }
  if (config.type === 'address' && !config.address) return '';
  const baseUrl = 'https://www.google.com/maps/embed/v1/place';
  const params = new URLSearchParams();
  if (config.type === 'place') {
    params.set('q', `place_id:${config.placeId}`);
  } else {
    const query = `${config.businessName}, ${config.address}`;
    params.set('q', query);
  }
  if ('apiKey' in config && config.apiKey) {
    params.set('key', config.apiKey);
  }
  return `${baseUrl}?${params.toString()}`;
}
