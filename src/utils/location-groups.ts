import type { LocationPageData } from './location-builder';
export function groupLocationsByDistance(locations: LocationPageData[]): Record<string, LocationPageData[]> {
  const groups: Record<string, LocationPageData[]> = {
    '0-10km': [],
    '10-20km': [],
    '20-30km': [],
    '30-40km': [],
    '40-50km': [],
    '50km+': []
  };
  locations.forEach(location => {
    const distance = location.suburb.distanceKm;
    if (distance <= 10) {
      groups['0-10km'].push(location);
    } else if (distance <= 20) {
      groups['10-20km'].push(location);
    } else if (distance <= 30) {
      groups['20-30km'].push(location);
    } else if (distance <= 40) {
      groups['30-40km'].push(location);
    } else if (distance <= 50) {
      groups['40-50km'].push(location);
    } else {
      groups['50km+'].push(location);
    }
  });
  Object.keys(groups).forEach(key => {
    groups[key].sort((a, b) => a.suburb.name.localeCompare(b.suburb.name));
  });
  return groups;
}
export function groupLocationsAlphabetically(locations: LocationPageData[]): Record<string, LocationPageData[]> {
  const groups: Record<string, LocationPageData[]> = {};
  locations.forEach(location => {
    const name = location.suburb.name;
    if (!name || name.length === 0) {
      return;
    }
    const firstChar = name[0].toUpperCase();
    const groupKey = /^[A-Z]/.test(firstChar) ? firstChar : '#';
    if (!groups[groupKey]) {
      groups[groupKey] = [];
    }
    groups[groupKey].push(location);
  });
  Object.keys(groups).forEach(key => {
    groups[key].sort((a, b) => a.suburb.name.localeCompare(b.suburb.name));
  });
  return groups;
}
export function getFeaturedLocations(locations: LocationPageData[], count: number = 10): LocationPageData[] {
  return [...locations]
    .sort((a, b) => a.suburb.distanceKm - b.suburb.distanceKm)
    .slice(0, count);
}
