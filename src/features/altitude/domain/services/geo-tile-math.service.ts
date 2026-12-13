export interface TileCoord {
  z: number;
  x: number;
  y: number;
}

export interface TilePixelLookup {
  tileX: number;
  tileY: number;
  pixelX: number;
  pixelY: number;
}

export const TERRARIUM_TILE_SIZE = 256;
export const OFFLINE_INNER_ZOOM = 10;
export const OFFLINE_OUTER_ZOOM = 8;

const EARTH_RADIUS_KM = 6371.0088;
const MAX_MERCATOR_LAT = 85.05112878;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

function clampLatitude(lat: number): number {
  return Math.max(-MAX_MERCATOR_LAT, Math.min(MAX_MERCATOR_LAT, lat));
}

function normalizeLongitude(lng: number): number {
  return ((((lng + 180) % 360) + 360) % 360) - 180;
}

export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
}

export function latLngToTileFraction(
  latitude: number,
  longitude: number,
  zoom: number,
  tileSize: number = TERRARIUM_TILE_SIZE
): TilePixelLookup {
  const clampedLat = clampLatitude(latitude);
  const normLng = normalizeLongitude(longitude);
  const n = Math.pow(2, zoom);

  const xFloat = ((normLng + 180) / 360) * n;
  const latRad = toRadians(clampedLat);
  const yFloat =
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;

  const tileX = ((Math.floor(xFloat) % n) + n) % n;
  const tileY = Math.max(0, Math.min(n - 1, Math.floor(yFloat)));

  const pixelX = Math.max(0, Math.min(tileSize - 1, (xFloat - Math.floor(xFloat)) * tileSize));
  const pixelY = Math.max(0, Math.min(tileSize - 1, (yFloat - Math.floor(yFloat)) * tileSize));

  return { tileX, tileY, pixelX, pixelY };
}

export function tileCenterToLatLng(tile: TileCoord): { latitude: number; longitude: number } {
  const n = Math.pow(2, tile.z);
  const longitude = ((tile.x + 0.5) / n) * 360 - 180;
  const latRad = Math.atan(Math.sinh(Math.PI * (1 - (2 * (tile.y + 0.5)) / n)));
  const latitude = (latRad * 180) / Math.PI;
  return { latitude, longitude };
}

export function getTilesForRadius(
  centerLat: number,
  centerLng: number,
  radiusKm: number,
  zoom: number
): TileCoord[] {
  const latDelta = radiusKm / 111.32;
  const cosLat = Math.max(0.15, Math.cos(toRadians(clampLatitude(centerLat))));
  const lngDelta = Math.min(179, radiusKm / (111.32 * cosLat));

  const northLat = clampLatitude(centerLat + latDelta);
  const southLat = clampLatitude(centerLat - latDelta);
  const westLng = centerLng - lngDelta;
  const eastLng = centerLng + lngDelta;

  const n = Math.pow(2, zoom);
  const nw = latLngToTileFraction(northLat, westLng, zoom);
  const se = latLngToTileFraction(southLat, eastLng, zoom);

  const minY = Math.min(nw.tileY, se.tileY);
  const maxY = Math.max(nw.tileY, se.tileY);

  const xValues: number[] = [];
  if (westLng < -180 || eastLng > 180) {
    // Cruce del antimeridiano
    for (let x = nw.tileX; x < n; x++) xValues.push(x);
    for (let x = 0; x <= se.tileX; x++) xValues.push(x);
  } else {
    const minX = Math.min(nw.tileX, se.tileX);
    const maxX = Math.max(nw.tileX, se.tileX);
    for (let x = minX; x <= maxX; x++) xValues.push(x);
  }

  const seen = new Set<string>();
  const tiles: TileCoord[] = [];
  for (const x of xValues) {
    for (let y = minY; y <= maxY; y++) {
      const key = `${zoom}/${x}/${y}`;
      if (!seen.has(key)) {
        seen.add(key);
        tiles.push({ z: zoom, x, y });
      }
    }
  }

  // Ordenar desde el centro hacia afuera para proteger primero el entorno inmediato
  tiles.sort((a, b) => {
    const ca = tileCenterToLatLng(a);
    const cb = tileCenterToLatLng(b);
    return (
      haversineDistanceKm(centerLat, centerLng, ca.latitude, ca.longitude) -
      haversineDistanceKm(centerLat, centerLng, cb.latitude, cb.longitude)
    );
  });

  return tiles;
}

/**
 * Plan híbrido de 2 anillos:
 * 1) Anillo interior de alta precisión (Zoom 10, ~150m/píxel, radio ~90 km)
 * 2) Anillo exterior regional amplio (Zoom 8, ~600m/píxel, radio 500 km)
 */
export function getHybridOfflineTilePlan(
  centerLat: number,
  centerLng: number,
  outerRadiusKm: number = 500,
  innerRadiusKm: number = 90
): TileCoord[] {
  const effectiveInner = Math.min(innerRadiusKm, outerRadiusKm);
  const innerTiles = getTilesForRadius(centerLat, centerLng, effectiveInner, OFFLINE_INNER_ZOOM);
  const outerTiles = getTilesForRadius(centerLat, centerLng, outerRadiusKm, OFFLINE_OUTER_ZOOM);
  return [...innerTiles, ...outerTiles];
}

export function tileKey(tile: TileCoord): string {
  return `${tile.z}_${tile.x}_${tile.y}`;
}

/**
 * Fórmula oficial Mapzen Terrarium (AWS Open Data):
 * elevation_meters = (R * 256 + G + B / 256) - 32768
 */
export function decodeTerrariumPixel(r: number, g: number, b: number): number {
  return r * 256 + g + b / 256 - 32768;
}

export function bilinearInterpolate(
  v00: number,
  v10: number,
  v01: number,
  v11: number,
  fx: number,
  fy: number
): number {
  const top = v00 * (1 - fx) + v10 * fx;
  const bottom = v01 * (1 - fx) + v11 * fx;
  return top * (1 - fy) + bottom * fy;
}
