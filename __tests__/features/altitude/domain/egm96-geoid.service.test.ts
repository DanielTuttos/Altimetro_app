import { describe, expect, it } from '@jest/globals';
import {
  ellipsoidalToMsl,
  getGeoidUndulationMeters,
} from '../../../../src/features/altitude/domain/services/egm96-geoid.service';

describe('EGM96 Geoid Service (Global Offline WGS84 -> MSL)', () => {
  it('calcula ondulaciones EGM96 realistas en puntos de referencia globales', () => {
    // Quito (~+25m), Nueva York (~-33m), Sri Lanka (~-97m), Islandia (~+67m)
    const quito = getGeoidUndulationMeters(-0.2233, -78.5141);
    const newYork = getGeoidUndulationMeters(40.7128, -74.006);
    const sriLanka = getGeoidUndulationMeters(7.0, 80.0);
    const iceland = getGeoidUndulationMeters(65.0, -18.0);

    expect(quito).toBeGreaterThan(20);
    expect(quito).toBeLessThan(28);

    expect(newYork).toBeGreaterThan(-35);
    expect(newYork).toBeLessThan(-30);

    expect(sriLanka).toBeGreaterThan(-102);
    expect(sriLanka).toBeLessThan(-93);

    expect(iceland).toBeGreaterThan(64);
    expect(iceland).toBeLessThan(70);
  });

  it('convierte altitud elipsoidal WGS84 a MSL restando la ondulación N (H = h - N)', () => {
    const wgs84 = 2850;
    const undulation = getGeoidUndulationMeters(-0.2233, -78.5141);
    const msl = ellipsoidalToMsl(wgs84, -0.2233, -78.5141);

    expect(msl).toBeCloseTo(wgs84 - undulation, 5);
    expect(msl).toBeLessThan(wgs84);
  });

  it('maneja correctamente longitudes en el antimeridiano (±180°) y polos (±90°)', () => {
    const west = getGeoidUndulationMeters(0, -180);
    const east = getGeoidUndulationMeters(0, 180);
    expect(west).toBeCloseTo(east, 2);

    expect(Number.isFinite(getGeoidUndulationMeters(90, 0))).toBe(true);
    expect(Number.isFinite(getGeoidUndulationMeters(-90, 0))).toBe(true);
  });
});
