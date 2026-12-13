import { describe, expect, it } from '@jest/globals';
import { zlibSync } from 'fflate';
import {
  decodeTerrariumPng,
  sampleTerrariumElevation,
} from '../../../../../src/features/altitude/infrastructure/datasources/terrarium-png-decoder';

function encodeElevationToRgb(elevationMeters: number): [number, number, number] {
  const shifted = elevationMeters + 32768;
  const r = Math.floor(shifted / 256);
  const g = Math.floor(shifted - r * 256);
  const b = Math.round((shifted - Math.floor(shifted)) * 256);
  return [r, g, Math.min(255, b)];
}

function buildTestPng(
  width: number,
  height: number,
  rgbPixels: Uint8Array,
  filterType: number = 0
): Uint8Array {
  const channels = 3;
  const stride = width * channels;
  const scanlines = new Uint8Array(height * (stride + 1));

  for (let row = 0; row < height; row++) {
    const dstStart = row * (stride + 1);
    const srcStart = row * stride;
    scanlines[dstStart] = filterType;
    for (let i = 0; i < stride; i++) {
      const x = rgbPixels[srcStart + i];
      const a = i >= channels ? rgbPixels[srcStart + i - channels] : 0;
      const b = row > 0 ? rgbPixels[(row - 1) * stride + i] : 0;
      let encoded = x;
      if (filterType === 1) encoded = (x - a) & 0xff; // Sub
      else if (filterType === 2) encoded = (x - b) & 0xff; // Up
      else if (filterType === 3) encoded = (x - ((a + b) >> 1)) & 0xff; // Average
      scanlines[dstStart + 1 + i] = encoded;
    }
  }

  const compressed = zlibSync(scanlines);

  const makeChunk = (type: string, data: Uint8Array): Uint8Array => {
    const out = new Uint8Array(12 + data.length);
    const view = new DataView(out.buffer);
    view.setUint32(0, data.length, false);
    for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
    out.set(data, 8);
    // CRC no requerido por el decodificador, dejamos 0
    return out;
  };

  const ihdr = new Uint8Array(13);
  const ihdrView = new DataView(ihdr.buffer);
  ihdrView.setUint32(0, width, false);
  ihdrView.setUint32(4, height, false);
  ihdr[8] = 8; // bitDepth
  ihdr[9] = 2; // RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const sig = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdrChunk = makeChunk('IHDR', ihdr);
  const idatChunk = makeChunk('IDAT', compressed);
  const iendChunk = makeChunk('IEND', new Uint8Array(0));

  const png = new Uint8Array(
    sig.length + ihdrChunk.length + idatChunk.length + iendChunk.length
  );
  let pos = 0;
  png.set(sig, pos);
  pos += sig.length;
  png.set(ihdrChunk, pos);
  pos += ihdrChunk.length;
  png.set(idatChunk, pos);
  pos += idatChunk.length;
  png.set(iendChunk, pos);
  return png;
}

describe('Terrarium PNG Decoder', () => {
  it.each([0, 1, 2, 3])(
    'decodifica un mosaico PNG RGB con filtro %i e interpola elevación exactamente',
    (filterType) => {
      // Cuadrícula 2x2: (0,0)=1000m, (1,0)=1200m, (0,1)=1400m, (1,1)=1600m
      const elevations = [1000, 1200, 1400, 1600];
      const pixels = new Uint8Array(4 * 3);
      elevations.forEach((elev, idx) => {
        const [r, g, b] = encodeElevationToRgb(elev);
        pixels[idx * 3] = r;
        pixels[idx * 3 + 1] = g;
        pixels[idx * 3 + 2] = b;
      });

      const pngBytes = buildTestPng(2, 2, pixels, filterType);
      const decoded = decodeTerrariumPng(pngBytes);

      expect(decoded.width).toBe(2);
      expect(decoded.height).toBe(2);
      expect(sampleTerrariumElevation(decoded, 0, 0)).toBeCloseTo(1000, 1);
      expect(sampleTerrariumElevation(decoded, 1, 0)).toBeCloseTo(1200, 1);
      expect(sampleTerrariumElevation(decoded, 0, 1)).toBeCloseTo(1400, 1);
      expect(sampleTerrariumElevation(decoded, 1, 1)).toBeCloseTo(1600, 1);
      // Centro exacto: promedio de 1000, 1200, 1400, 1600 = 1300
      expect(sampleTerrariumElevation(decoded, 0.5, 0.5)).toBeCloseTo(1300, 1);
    }
  );

  it('lanza error si recibe bytes que no son un PNG válido', () => {
    expect(() => decodeTerrariumPng(new Uint8Array([1, 2, 3, 4]))).toThrow();
  });
});
