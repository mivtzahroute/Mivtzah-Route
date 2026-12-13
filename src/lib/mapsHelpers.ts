import { haversineMeters } from './dedupe';

export function checkMapsQuotaError(err: unknown): void {
  const msg = err instanceof Error ? err.message : String(err);
  if (
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.includes('429') ||
    msg.includes('OverQuotaMapError') ||
    msg.includes('QuotaExceededError')
  ) {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }
}

export interface ResolvedAddressResult {
  formattedAddress: string;
  lat: number;
  lng: number;
  placeId?: string;
}

/**
 * Resolves a raw address string to lat/lng and formattedAddress using modern Places API (New)
 * Place.searchByText (zero legacy google.maps.Geocoder usage).
 */
export async function resolveAddressWithPlaces(
  placesLib: google.maps.PlacesLibrary,
  addressQuery: string
): Promise<ResolvedAddressResult | null> {
  try {
    const { places } = await placesLib.Place.searchByText({
      textQuery: addressQuery,
      fields: ['id', 'formattedAddress', 'location', 'displayName'],
      maxResultCount: 1,
    });
    const first = places?.[0];
    if (!first || !first.location) {
      return null;
    }
    const lat = typeof first.location.lat === 'function' ? first.location.lat() : Number(first.location.lat);
    const lng = typeof first.location.lng === 'function' ? first.location.lng() : Number(first.location.lng);
    return {
      formattedAddress: first.formattedAddress || addressQuery,
      lat,
      lng,
      placeId: first.id,
    };
  } catch (err) {
    checkMapsQuotaError(err);
    console.error('Places searchByText failed for:', addressQuery, err);
    return null;
  }
}

/**
 * Local nearest-neighbor + 2-opt optimizer for stop coordinates.
 * Fixes the first stop as origin and last stop as destination (or optimizes all intermediate stops).
 * Used alongside Google Maps Route.computeRoutes(optimizeWaypointOrder: true) for fastest time and shortest total length.
 */
export function twoOptOptimizeIntermediates<T extends { lat: number; lng: number }>(
  origin: T,
  intermediates: T[],
  destination: T
): number[] {
  if (intermediates.length <= 1) {
    return intermediates.map((_, idx) => idx);
  }

  // Build nearest-neighbor seed from origin
  const remaining = intermediates.map((item, idx) => ({ item, idx }));
  const order: number[] = [];
  let current: { lat: number; lng: number } = origin;

  while (remaining.length > 0) {
    let bestPos = 0;
    let bestDist = Infinity;
    for (let i = 0; i < remaining.length; i++) {
      const d = haversineMeters(current, remaining[i].item);
      if (d < bestDist) {
        bestDist = d;
        bestPos = i;
      }
    }
    const chosen = remaining.splice(bestPos, 1)[0];
    order.push(chosen.idx);
    current = chosen.item;
  }

  // 2-opt refinement on path [origin, ...order, destination]
  const pathDist = (ord: number[]): number => {
    let total = haversineMeters(origin, intermediates[ord[0]]);
    for (let i = 0; i < ord.length - 1; i++) {
      total += haversineMeters(intermediates[ord[i]], intermediates[ord[i + 1]]);
    }
    total += haversineMeters(intermediates[ord[ord.length - 1]], destination);
    return total;
  };

  let improved = true;
  let bestLen = pathDist(order);
  let passes = 0;
  while (improved && passes < 40) {
    improved = false;
    passes += 1;
    for (let i = 0; i < order.length - 1; i++) {
      for (let j = i + 1; j < order.length; j++) {
        const candidate = [
          ...order.slice(0, i),
          ...order.slice(i, j + 1).reverse(),
          ...order.slice(j + 1),
        ];
        const len = pathDist(candidate);
        if (len + 1 < bestLen) {
          bestLen = len;
          for (let k = 0; k < order.length; k++) {
            order[k] = candidate[k];
          }
          improved = true;
        }
      }
    }
  }

  return order;
}

/**
 * Optimizes ALL stops starting from a fixed startLocation (open path — any stop can be last).
 * Uses nearest-neighbor seeding from startLocation followed by 2-opt edge swaps.
 */
export function optimizeStopsFromStart<T extends { lat: number; lng: number }>(
  start: { lat: number; lng: number },
  stops: T[]
): T[] {
  if (stops.length <= 1) return [...stops];

  const remaining = stops.map((item, idx) => ({ item, idx }));
  const order: number[] = [];
  let current: { lat: number; lng: number } = start;

  while (remaining.length > 0) {
    let bestPos = 0;
    let bestDist = Infinity;
    for (let i = 0; i < remaining.length; i++) {
      const d = haversineMeters(current, remaining[i].item);
      if (d < bestDist) {
        bestDist = d;
        bestPos = i;
      }
    }
    const chosen = remaining.splice(bestPos, 1)[0];
    order.push(chosen.idx);
    current = chosen.item;
  }

  const openPathDist = (ord: number[]): number => {
    let total = haversineMeters(start, stops[ord[0]]);
    for (let i = 0; i < ord.length - 1; i++) {
      total += haversineMeters(stops[ord[i]], stops[ord[i + 1]]);
    }
    return total;
  };

  let improved = true;
  let bestLen = openPathDist(order);
  let passes = 0;
  while (improved && passes < 40) {
    improved = false;
    passes += 1;
    for (let i = 0; i < order.length - 1; i++) {
      for (let j = i + 1; j < order.length; j++) {
        const candidate = [
          ...order.slice(0, i),
          ...order.slice(i, j + 1).reverse(),
          ...order.slice(j + 1),
        ];
        const len = openPathDist(candidate);
        if (len + 1 < bestLen) {
          bestLen = len;
          for (let k = 0; k < order.length; k++) {
            order[k] = candidate[k];
          }
          improved = true;
        }
      }
    }
  }

  return order.map((idx) => stops[idx]);
}

/**
 * Splits a list of geo-located items into `numGroups` geographically compact,
 * balanced clusters, then orders items within each group by nearest-neighbor sweep.
 */
export function autoDivideLocations<T extends { lat: number; lng: number }>(
  items: T[],
  requestedGroups: number
): T[][] {
  if (items.length === 0) return [];
  const k = Math.max(1, Math.min(items.length, Math.round(requestedGroups)));
  if (k === 1) {
    return [orderGroupNearestNeighbor(items)];
  }

  // Deterministic farthest-point seeding for initial geographic centers
  const centers: Array<{ lat: number; lng: number }> = [{ lat: items[0].lat, lng: items[0].lng }];
  while (centers.length < k) {
    let bestIdx = 0;
    let bestMinDist = -1;
    for (let i = 0; i < items.length; i++) {
      let minDist = Infinity;
      for (let c = 0; c < centers.length; c++) {
        const d = haversineMeters(items[i], centers[c]);
        if (d < minDist) minDist = d;
      }
      if (minDist > bestMinDist) {
        bestMinDist = minDist;
        bestIdx = i;
      }
    }
    centers.push({ lat: items[bestIdx].lat, lng: items[bestIdx].lng });
  }

  // Iterative centroid refinement (6 passes)
  let assignments = new Array<number>(items.length).fill(0);
  for (let pass = 0; pass < 6; pass++) {
    for (let i = 0; i < items.length; i++) {
      let bestC = 0;
      let bestDist = Infinity;
      for (let c = 0; c < k; c++) {
        const d = haversineMeters(items[i], centers[c]);
        if (d < bestDist) {
          bestDist = d;
          bestC = c;
        }
      }
      assignments[i] = bestC;
    }

    const sums = Array.from({ length: k }, () => ({ lat: 0, lng: 0, count: 0 }));
    for (let i = 0; i < items.length; i++) {
      const c = assignments[i];
      sums[c].lat += items[i].lat;
      sums[c].lng += items[i].lng;
      sums[c].count += 1;
    }
    for (let c = 0; c < k; c++) {
      if (sums[c].count > 0) {
        centers[c] = {
          lat: sums[c].lat / sums[c].count,
          lng: sums[c].lng / sums[c].count,
        };
      }
    }
  }

  // Capacity balancing pass so every route gets an even workload while staying close
  const baseCap = Math.floor(items.length / k);
  const remainder = items.length % k;
  const maxCaps = Array.from({ length: k }, (_, idx) => baseCap + (idx < remainder ? 1 : 0));

  // Rank items by how strongly they prefer their closest center vs second closest
  const rankedIndices = items
    .map((item, idx) => {
      const dists = centers
        .map((center, cIdx) => ({ cIdx, d: haversineMeters(item, center) }))
        .sort((a, b) => a.d - b.d);
      const margin = dists.length > 1 ? dists[1].d - dists[0].d : dists[0].d;
      return { idx, dists, margin };
    })
    .sort((a, b) => b.margin - a.margin);

  const buckets: T[][] = Array.from({ length: k }, () => []);
  for (const entry of rankedIndices) {
    const chosen = entry.dists.find((d) => buckets[d.cIdx].length < maxCaps[d.cIdx]);
    const targetCluster = chosen ? chosen.cIdx : entry.dists[0].cIdx;
    buckets[targetCluster].push(items[entry.idx]);
  }

  return buckets.filter((b) => b.length > 0).map(orderGroupNearestNeighbor);
}

function orderGroupNearestNeighbor<T extends { lat: number; lng: number }>(group: T[]): T[] {
  if (group.length <= 2) return [...group];
  const remaining = [...group];
  const ordered: T[] = [remaining.shift() as T];
  while (remaining.length > 0) {
    const last = ordered[ordered.length - 1];
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < remaining.length; i++) {
      const d = haversineMeters(last, remaining[i]);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    ordered.push(remaining.splice(bestIdx, 1)[0]);
  }
  return ordered;
}

