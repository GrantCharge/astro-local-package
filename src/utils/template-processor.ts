import type { Suburb } from './locations';
export interface TemplateData {
  businessName?: string;
  phone?: string;
  email?: string;
  formattedPhone?: string;
  street?: string;
  city?: string;
  state?: string;
  postcode?: string;
  mainLocation?: string;
  governingState?: string;
  governingCity?: string;
  serviceRadius?: string | number;
  [key: string]: any;
}
export interface ServiceTemplateData extends TemplateData {
  title?: string;
  description?: string;
  slug?: string;
  image?: string;
  excerpt?: string;
}
export interface LocationTemplateData extends TemplateData {
  suburb?: Suburb;
  nearbySuburbs?: Suburb[];
  centralLat?: number;
  centralLng?: number;
  mainServiceCategory?: string;
}
export class TemplateProcessor {
  private data: TemplateData;
  constructor(data: TemplateData = {}) {
    this.data = this.computeDerivedValues(data);
  }
  private computeDerivedValues(data: TemplateData): TemplateData {
    const computed = { ...data };
    if (!computed.mainLocation && computed.city && computed.state && computed.postcode) {
      computed.mainLocation = `${computed.city}, ${computed.state} ${computed.postcode}`;
    }
    if (!computed.formattedPhone && computed.phone) {
      computed.formattedPhone = computed.phone.replace(/\D/g, '');
    }
    computed.governingState = 'Queensland';
    computed.governingCity = 'Brisbane';
    return computed;
  }
  processString(str: string): string {
    let processed = str;
    Object.entries(this.data).forEach(([key, value]) => {
      if (value !== undefined && value !== null) {
        processed = processed.split(`{{${key}}}`).join(String(value));
      }
    });
    return processed;
  }
  process(value: any): any {
    if (value === null || value === undefined) {
      return value;
    }
    if (typeof value === 'string') {
      return this.processString(value);
    }
    if (Array.isArray(value)) {
      return value.map(item => this.process(item));
    }
    if (typeof value === 'object') {
      const processed: Record<string, any> = {};
      for (const [key, val] of Object.entries(value)) {
        processed[key] = this.process(val);
      }
      return processed;
    }
    return value;
  }
  updateData(data: Partial<TemplateData>): void {
    const merged = { ...this.data, ...data };
    if (data.mainLocation === undefined &&
        (data.city !== undefined || data.state !== undefined || data.postcode !== undefined)) {
      delete merged.mainLocation;
    }
    if (data.formattedPhone === undefined && data.phone !== undefined) {
      delete merged.formattedPhone;
    }
    this.data = this.computeDerivedValues(merged);
  }
  getData(): TemplateData {
    return { ...this.data };
  }
}
export class ServiceTemplateProcessor extends TemplateProcessor {
  constructor(data: ServiceTemplateData) {
    super(data);
  }
  processString(str: string): string {
    let processed = str;
    const serviceData = this.getData() as ServiceTemplateData;
    processed = processed
      .split('{{serviceTitle}}').join(serviceData.title || '')
      .split('{{serviceDescription}}').join(serviceData.description || '')
      .split('{{serviceSlug}}').join(serviceData.slug || '')
      .split('{{serviceImage}}').join(serviceData.image || '')
      .split('{{serviceExcerpt}}').join(serviceData.excerpt || '');
    return super.processString(processed);
  }
}
export class LocationTemplateProcessor extends TemplateProcessor {
  private suburb?: Suburb;
  private nearbySuburbs?: Suburb[];
  private centralLat?: number;
  private centralLng?: number;
  constructor(data: LocationTemplateData) {
    super(data);
    this.suburb = data.suburb;
    this.nearbySuburbs = data.nearbySuburbs;
    this.centralLat = data.centralLat;
    this.centralLng = data.centralLng;
  }
  processString(str: string): string {
    let processed = str;
    if (this.suburb) {
      const postcode = this.suburb.postcode ?? '';
      processed = processed
        .split('{{suburb}}').join(this.suburb.name)
        .split('{{postcode}}').join(postcode)
        .split('{{postcodeSpace}}').join(` ${postcode}`)
        .split('{{postcodeWithComma}}').join(`, ${postcode}`)
        .split('{{state}}').join(this.suburb.state);
      if (this.suburb.distanceKm !== undefined && this.suburb.distanceKm !== null) {
        const distance = `${Math.round(this.suburb.distanceKm)} km`;
        processed = processed.split('{{distance}}').join(distance);
      }
      if (
        this.suburb.latitude !== undefined && this.suburb.latitude !== null &&
        this.suburb.longitude !== undefined && this.suburb.longitude !== null &&
        this.centralLat !== undefined && this.centralLat !== null &&
        this.centralLng !== undefined && this.centralLng !== null
      ) {
        const direction = this.getCompassDirection(
          this.centralLat,
          this.centralLng,
          this.suburb.latitude,
          this.suburb.longitude
        );
        processed = processed.split('{{direction}}').join(direction);
      }
    }
    if (this.nearbySuburbs) {
      processed = processed.replace(/{{nearbySuburbs:(\d+)}}/g, (_match, count) => {
        const limit = parseInt(count);
        return this.nearbySuburbs!
          .slice(0, limit)
          .map(s => s.name)
          .join(', ');
      });
    }
    if (processed.includes('{{randomNearby}}') && this.nearbySuburbs && this.nearbySuburbs.length > 0) {
      const randomIndex = Math.floor(Math.random() * Math.min(5, this.nearbySuburbs.length));
      const randomSuburb = this.nearbySuburbs[randomIndex].name;
      processed = processed.replace(/{{randomNearby}}/g, () => randomSuburb);
    }
    return super.processString(processed);
  }
  private getCompassDirection(lat1: number, lng1: number, lat2: number, lng2: number): string {
    const dLng = lng2 - lng1;
    const dLat = lat2 - lat1;
    const angle = Math.atan2(dLng, dLat) * (180 / Math.PI);
    const directions = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const index = Math.round(((angle + 360) % 360) / 45) % 8;
    return directions[index];
  }
}
export function createTemplateProcessor(
  context: 'general' | 'service' | 'location',
  data: TemplateData
): TemplateProcessor {
  switch (context) {
    case 'service':
      return new ServiceTemplateProcessor(data as ServiceTemplateData);
    case 'location':
      return new LocationTemplateProcessor(data as LocationTemplateData);
    default:
      return new TemplateProcessor(data);
  }
}
export function findUnprocessedVariables(text: string): string[] {
  const matches = text.match(/{{[^}]+}}/g);
  return matches || [];
}
export function validateTemplateData(
  data: TemplateData,
  required: string[]
): { valid: boolean; missing: string[] } {
  const missing = required.filter(key => !data[key]);
  return {
    valid: missing.length === 0,
    missing
  };
}
