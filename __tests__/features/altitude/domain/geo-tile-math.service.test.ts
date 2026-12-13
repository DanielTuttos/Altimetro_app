import { describe, expect, it } from '@jest/globals';
import {
  bilinearInterpolate,
  decodeTerrariumPixel,
  getHybridOfflineTilePlan,
  haversineDistanceKm,
  latLngToTileFraction,
  OFFLINE_INNER_ZOOM,
  OFFLINE_OUTER_ZOOM,
  tileCenterToLatLng,
} from '../../../../src/features/altitude/domain/services/geo-tile-math.service';

describe('Geo Tile Math Service', () => {
  it('calcula distancia Haversine entre Quito y Guayaquil (~270 km)', () => {
    const dist = haversineDistanceKm(-0.1807, -78.4678, -2.1894, -79.8891);
    expect(dist).toBeGreaterThan(260);
    expect(dist).toBeLessThan(285);
  });

  it('genera el plan híbrido de 2 anillos (90 km Zoom 10 + 500 km Zoom 8) con tamaño compacto', () => {
    const lat = -1.6015;
    const lng = -79.97;
    const plan = getHybridOfflineTilePlan(lat, lng, 500, 90);

    const innerTiles = plan.filter((t) => t.z === OFFLINE_INNER_ZOOM);
    const outerTiles = plan.filter((t) => t.z === OFFLINE_OUTER_ZOOM);

    expect(innerTiles.length).toBeGreaterThanOrEqual(20);
    expect(innerTiles.length).toBeLessThanOrEqual(49);
    expect(outerTiles.length).toBeGreaterThanOrEqual(36);
    expect(outerTiles.length).toBeLessThanOrEqual(81);

    // El primer mosaico del anillo interior debe ser el más cercano al centro
    const firstCenter = tileCenterToLatLng(innerTiles[0]);
    const lastInnerCenter = tileCenterToLatLng(innerTiles[innerTiles.length - 1]);
    expect(haversineDistanceKm(lat, lng, firstCenter.latitude, firstCenter.longitude)).toBeLessThan(
      haversineDistanceKm(lat, lng, lastInnerCenter.latitude, lastInnerCenter.longitude)
    );
  });

  it('decodifica píxeles RGB Mapzen Terrarium correctamente', () => {
    // Nivel del mar (0 m): R=128, G=0, B=0 -> 128*256 - 32768 = 0
    expect(decodeTerrariumPixel(128, 0, 0)).toBe(0);
    // 2828.5 m: 2828.5 + 32768 = 35596.5 -> R=139 (35584), G=12, B=128 (0.5)
    expect(decodeTerrariumPixel(139, 12, 128)).toBeCloseTo(2828.5, 4);
    // Depresión bajo el nivel del mar (-100 m): 32668 -> R=127, G=156, B=0
    expect(decodeTerrariumPixel(127, 156, 0)).toBe(-100);
  });

  it('calcula coordenadas de mosaico y píxel dentro del rango [0, 255]', () => {
    const lookup = latLngToTileFraction(-0.2233, -78.5141, 8);
    expect(lookup.tileX).toBe(72);
    expect(lookup.tileY).toBe(128);
    expect(lookup.pixelX).toBeGreaterThanOrEqual(0);
    expect(lookup.pixelX).toBeLessThan(256);
    expect(lookup.pixelY).toBeGreaterThanOrEqual(0);
    expect(lookup.pixelY).toBeLessThan(256);
  });

  it('interpola bilinealmente de forma exacta', () => {
    expect(bilinearInterpolate(100, 200, 300, 400, 0.5, 0.5)).toBe(250);
    expect(bilinearInterpolate(100, 200, 300, 400, 0, 0)).toBe(100);
    expect(bilinearInterpolate(100, 200, 300, 400, 1, 1)).toBe(400);
  });
});
