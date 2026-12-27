import { Spinner } from 'cnc-spintax';
import type { Suburb } from './locations';
export interface LocationData {
  suburb: Suburb;
  nearbySuburbs?: Suburb[];
  businessName: string;
  serviceRadius: number;
  centralLat?: number;
  centralLng?: number;
}
export class LocationSpintax {
  private seed?: string;
  constructor(seed?: string) {
    this.seed = seed;
  }
  generateContent(template: string, data: LocationData): string {
    let processed = this.replacePlaceholders(template, data);
    try {
      if (this.seed) {
        const seedHash = this.hashCode(this.seed);
        processed = this.processSpintaxWithSeed(processed, seedHash);
        return processed;
      }
      const spinner = new Spinner(processed);
      return spinner.unspinRandom();
    } catch (error) {
      console.warn('Spintax parsing error:', error);
      return processed;
    }
  }
  private processSpintaxWithSeed(text: string, seed: number): string {
    let iterations = 0;
    const maxIterations = 100; // Prevent infinite loops
    while (text.includes('{') && text.includes('|') && iterations < maxIterations) {
      iterations++;
      const regex = /\{([^{}]*\|[^{}]*)\}/;
      const match = text.match(regex);
      if (!match) break;
      const fullMatch = match[0];
      const options = match[1].split('|');
      const index = Math.abs((seed + iterations) * 2654435761) % options.length;
      const selected = options[index];
      text = text.replace(fullMatch, () => selected);
    }
    return text;
  }
  private replacePlaceholders(text: string, data: LocationData): string {
    if (!text) {
      return '';
    }
    const replacements: Record<string, string> = {
      '{{suburb}}': data.suburb.name,
      '{{postcode}}': data.suburb.postcode || '',
      '{{state}}': data.suburb.state,
      '{{distance}}': data.suburb.distanceKm !== undefined && data.suburb.distanceKm !== null
        ? data.suburb.distanceKm.toString()
        : '',
      '{{direction}}': this.getDirectionText(data.suburb.direction),
      '{{businessName}}': data.businessName,
      '{{serviceRadius}}': data.serviceRadius.toString(),
    };
    text = text.replace(/\{\{nearbySuburbs:(\d+)\}\}/g, (match, count) => {
      if (!data.nearbySuburbs || data.nearbySuburbs.length === 0) {
        return 'surrounding areas';
      }
      const limit = parseInt(count);
      return data.nearbySuburbs
        .slice(0, limit)
        .map(s => s.name)
        .join(', ');
    });
    text = text.replace(/\{\{randomNearby\}\}/g, () => {
      if (!data.nearbySuburbs || data.nearbySuburbs.length === 0) {
        return 'a nearby area';
      }
      const index = this.seed
        ? this.hashCode(this.seed + 'nearby') % data.nearbySuburbs.length
        : Math.floor(Math.random() * data.nearbySuburbs.length);
      return data.nearbySuburbs[index].name;
    });
    text = text.replace(/\{\{postcodeWithComma\}\}/g, () => {
      return data.suburb.postcode ? `, ${data.suburb.postcode}` : '';
    });
    text = text.replace(/\{\{postcodeSpace\}\}/g, () => {
      return data.suburb.postcode ? ` ${data.suburb.postcode}` : '';
    });
    text = text.replace(/\{\{distanceFormatted\}\}/g, () => {
      const km = data.suburb.distanceKm;
      if (km === undefined || km === null || Number.isNaN(km)) {
        return '';
      }
      if (km < 1) {
        return 'less than 1km';
      } else if (km === Math.floor(km)) {
        return `${km}km`;
      } else {
        return `${km}km`;
      }
    });
    Object.entries(replacements).forEach(([key, value]) => {
      text = text.replace(
        new RegExp(key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'),
        () => value
      );
    });
    return text;
  }
  private getDirectionText(direction?: string): string {
    const directions: Record<string, string> = {
      'N': 'north',
      'NE': 'northeast',
      'E': 'east',
      'SE': 'southeast',
      'S': 'south',
      'SW': 'southwest',
      'W': 'west',
      'NW': 'northwest'
    };
    if (!direction) return '';
    return directions[direction] || direction.toLowerCase();
  }
  private hashCode(str: string): number {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash; // Convert to 32bit integer
    }
    return Math.abs(hash);
  }
  static validateTemplate(template: string): boolean {
    try {
      const testSpinner = new Spinner(template);
      testSpinner.unspinRandom();
      return true;
    } catch (error) {
      return false;
    }
  }
  static countVariations(template: string): number {
    try {
      const spinner = new Spinner(template);
      return spinner.maxVariations();
    } catch (error) {
      return 1;
    }
  }
}
