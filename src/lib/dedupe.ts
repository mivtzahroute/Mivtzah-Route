import { SCHEMA_LIMITS } from '../types/app';

/**
 * Generates a deterministic Firestore-safe document ID key for an address/place
 * so duplicates are blocked consistently across a Project.
 */
export function normalizeAddressKey(address: string, placeId?: string): string {
  if (placeId && placeId.trim().length > 0) {
    const cleanPlace = placeId.trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 110);
    if (cleanPlace.length >= 3) {
      return `pid_${cleanPlace}`;
    }
  }
  const cleaned = address
    .toLowerCase()
    .replace(/\b(street|st|avenue|ave|road|rd|boulevard|blvd|drive|dr|lane|ln|court|ct|suite|ste|apt|unit)\b/g, (m) => {
      const map: Record<string, string> = {
        street: 'st',
        avenue: 'ave',
        road: 'rd',
        boulevard: 'blvd',
        drive: 'dr',
        lane: 'ln',
        court: 'ct',
        suite: 'ste',
      };
      return map[m] ?? m;
    })
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 110);

  return `addr_${cleaned || 'unknown'}`.slice(0, SCHEMA_LIMITS.ID_MAX);
}

/**
 * Haversine distance in meters between two lat/lng coordinates.
 */
export function haversineMeters(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

/**
 * Ray-casting point-in-polygon check for map area selection.
 */
export function isPointInPolygon(
  point: { lat: number; lng: number },
  polygon: Array<{ lat: number; lng: number }>
): boolean {
  if (polygon.length < 3) return false;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].lat;
    const yi = polygon[i].lng;
    const xj = polygon[j].lat;
    const yj = polygon[j].lng;

    const intersect =
      yi > point.lng !== yj > point.lng &&
      point.lat < ((xj - xi) * (point.lng - yi)) / (yj - yi + Number.EPSILON) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export interface ParsedImportRow {
  label: string;
  address: string;
  contactName: string;
  phone: string;
  notes: string;
}

/**
 * Parses CSV or newline-separated address lists.
 * Supports formats:
 * - "Address only"
 * - "Label, Address"
 * - "Label, Address, Contact Name, Phone, Notes"
 * Auto-skips header rows like "name,address" and duplicate lines in the same batch.
 */
export function parseAddressImportText(rawText: string): {
  rows: ParsedImportRow[];
  duplicatesRemoved: number;
} {
  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const seenKeys: Record<string, boolean> = {};
  const rows: ParsedImportRow[] = [];
  let duplicatesRemoved = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    // Simple CSV split respecting quoted fields
    const cells: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let c = 0; c < line.length; c++) {
      const ch = line[c];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if ((ch === ',' || ch === '\t') && !inQuotes) {
        cells.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    cells.push(current.trim());

    // Skip obvious CSV header row
    if (
      i === 0 &&
      cells.length >= 2 &&
      /^(label|name|stop|contact)$/i.test(cells[0]) &&
      /^(address|location|street)$/i.test(cells[1])
    ) {
      continue;
    }

    let label = '';
    let address = '';
    let contactName = '';
    let phone = '';
    let notes = '';

    if (cells.length === 1) {
      address = cells[0];
      label = cells[0].split(',')[0]?.trim().slice(0, 60) || 'Imported Stop';
    } else if (cells.length === 2) {
      label = cells[0] || cells[1].slice(0, 60);
      address = cells[1];
    } else {
      label = cells[0] || cells[1].slice(0, 60);
      address = cells[1];
      contactName = cells[2] ?? '';
      phone = cells[3] ?? '';
      notes = cells[4] ?? '';
    }

    if (address.length < 3) continue;

    const key = normalizeAddressKey(address);
    if (seenKeys[key]) {
      duplicatesRemoved += 1;
      continue;
    }
    seenKeys[key] = true;

    rows.push({
      label: label.slice(0, SCHEMA_LIMITS.NAME_MAX),
      address: address.slice(0, SCHEMA_LIMITS.ADDRESS_MAX),
      contactName: contactName.slice(0, SCHEMA_LIMITS.NAME_MAX),
      phone: phone.slice(0, SCHEMA_LIMITS.PHONE_MAX),
      notes: notes.slice(0, SCHEMA_LIMITS.NOTES_MAX),
    });
  }

  return { rows, duplicatesRemoved };
}

export function calculateRouteChargeBreakdown(params: {
  distanceMeters: number;
  stopsCount: number;
  baseFeeCents: number;
  ratePerMileCents: number;
  ratePerStopCents: number;
}) {
  const miles = params.distanceMeters / 1609.344;
  const baseFeeCents = Math.round(params.baseFeeCents);
  const mileageFeeCents = Math.round(miles * params.ratePerMileCents);
  const stopFeeCents = Math.round(params.stopsCount * params.ratePerStopCents);
  const totalCents = baseFeeCents + mileageFeeCents + stopFeeCents;
  return {
    miles,
    baseFeeCents,
    mileageFeeCents,
    stopFeeCents,
    totalCents,
  };
}

export function formatCents(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}
