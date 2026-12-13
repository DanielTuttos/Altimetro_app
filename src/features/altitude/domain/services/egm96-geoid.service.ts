import {
  EGM96_GRID_BASE64,
  EGM96_GRID_COLS,
  EGM96_GRID_ROWS,
} from '../data/egm96-grid.data';

const BASE64_CHARS =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

let cachedGrid: Int8Array | null = null;

function decodeBase64ToInt8Array(base64: string): Int8Array {
  const lookup = new Uint8Array(128);
  for (let i = 0; i < BASE64_CHARS.length; i++) {
    lookup[BASE64_CHARS.charCodeAt(i)] = i;
  }

  let padding = 0;
  if (base64.endsWith('==')) padding = 2;
  else if (base64.endsWith('=')) padding = 1;

  const byteLength = (base64.length * 3) / 4 - padding;
  const bytes = new Uint8Array(byteLength);

  let p = 0;
  for (let i = 0; i < base64.length; i += 4) {
    const enc1 = lookup[base64.charCodeAt(i)];
    const enc2 = lookup[base64.charCodeAt(i + 1)];
    const enc3 = lookup[base64.charCodeAt(i + 2)];
    const enc4 = lookup[base64.charCodeAt(i + 3)];

    const triplet = (enc1 << 18) | (enc2 << 12) | (enc3 << 6) | enc4;

    if (p < byteLength) bytes[p++] = (triplet >> 16) & 0xff;
    if (p < byteLength) bytes[p++] = (triplet >> 8) & 0xff;
    if (p < byteLength) bytes[p++] = triplet & 0xff;
  }

  return new Int8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

function getGrid(): Int8Array {
  if (!cachedGrid) {
    cachedGrid = decodeBase64ToInt8Array(EGM96_GRID_BASE64);
  }
  return cachedGrid;
}

/**
 * Devuelve la ondulación del geoide EGM96 N(lat, lng) en metros mediante interpolación bilineal.
 * Funciona 100% offline en todo el planeta sin dependencias nativas.
 */
export function getGeoidUndulationMeters(latitude: number, longitude: number): number {
  const grid = getGrid();

  const clampedLat = Math.max(-90, Math.min(90, latitude));
  const rf = clampedLat + 90; // 0..180
  const cf = ((((longitude + 180) % 360) + 360) % 360); // 0..360

  const r0 = Math.floor(rf);
  const r1 = Math.min(r0 + 1, EGM96_GRID_ROWS - 1);
  const c0 = Math.floor(cf) % EGM96_GRID_COLS;
  const c1 = (c0 + 1) % EGM96_GRID_COLS;

  const dr = rf - r0;
  const dc = cf - Math.floor(cf);

  const v00 = grid[r0 * EGM96_GRID_COLS + c0];
  const v01 = grid[r0 * EGM96_GRID_COLS + c1];
  const v10 = grid[r1 * EGM96_GRID_COLS + c0];
  const v11 = grid[r1 * EGM96_GRID_COLS + c1];

  return (
    v00 * (1 - dr) * (1 - dc) +
    v01 * (1 - dr) * dc +
    v10 * dr * (1 - dc) +
    v11 * dr * dc
  );
}

/**
 * Convierte altitud elipsoidal WGS84 (Android GPS) a altitud ortométrica sobre el nivel medio del mar (MSL):
 * H_MSL = h_WGS84 - N_EGM96
 */
export function ellipsoidalToMsl(
  wgs84AltitudeMeters: number,
  latitude: number,
  longitude: number
): number {
  return wgs84AltitudeMeters - getGeoidUndulationMeters(latitude, longitude);
}
