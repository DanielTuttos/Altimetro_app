import { unzlibSync } from 'fflate';
import {
  bilinearInterpolate,
  decodeTerrariumPixel,
} from '../../domain/services/geo-tile-math.service';

export interface DecodedTerrariumTile {
  width: number;
  height: number;
  channels: number;
  pixels: Uint8Array;
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const MAX_PNG_BYTES = 2 * 1024 * 1024;
const MAX_TILE_DIMENSION = 512;

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) |
      (bytes[offset + 1] << 16) |
      (bytes[offset + 2] << 8) |
      bytes[offset + 3]) >>>
    0
  );
}

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

/**
 * Decodificador PNG puro en TypeScript (RGB 8-bit / RGBA 8-bit) optimizado para mosaicos Mapzen Terrarium.
 * Usa indexación directa sobre Uint8Array (sin DataView ni Buffer de Node) para máxima estabilidad en Hermes Android/iOS.
 */
export function decodeTerrariumPng(pngBytes: Uint8Array): DecodedTerrariumTile {
  if (pngBytes.length < 33 || pngBytes.length > MAX_PNG_BYTES) {
    throw new Error('PNG inválido: tamaño fuera de rango');
  }

  for (let i = 0; i < PNG_SIGNATURE.length; i++) {
    if (pngBytes[i] !== PNG_SIGNATURE[i]) {
      throw new Error('PNG inválido: firma incorrecta');
    }
  }

  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlaceMethod = 0;
  const idatChunks: Uint8Array[] = [];
  let totalIdatLength = 0;

  let offset = 8;
  while (offset + 8 <= pngBytes.length) {
    const length = readUint32BE(pngBytes, offset);
    const type =
      String.fromCharCode(pngBytes[offset + 4]) +
      String.fromCharCode(pngBytes[offset + 5]) +
      String.fromCharCode(pngBytes[offset + 6]) +
      String.fromCharCode(pngBytes[offset + 7]);

    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd > pngBytes.length) {
      throw new Error('PNG truncado');
    }

    if (type === 'IHDR') {
      if (length < 13) {
        throw new Error('PNG inválido: IHDR incompleto');
      }
      width = readUint32BE(pngBytes, dataStart);
      height = readUint32BE(pngBytes, dataStart + 4);
      bitDepth = pngBytes[dataStart + 8];
      colorType = pngBytes[dataStart + 9];
      interlaceMethod = pngBytes[dataStart + 12];
    } else if (type === 'IDAT') {
      const chunk = pngBytes.subarray(dataStart, dataEnd);
      idatChunks.push(chunk);
      totalIdatLength += chunk.length;
    } else if (type === 'IEND') {
      break;
    }

    offset = dataEnd + 4; // saltar CRC32
  }

  if (
    width <= 0 ||
    height <= 0 ||
    width > MAX_TILE_DIMENSION ||
    height > MAX_TILE_DIMENSION ||
    totalIdatLength === 0
  ) {
    throw new Error('PNG inválido: dimensiones o chunks IDAT incorrectos');
  }
  if (bitDepth !== 8 || (colorType !== 2 && colorType !== 6) || interlaceMethod !== 0) {
    throw new Error(
      `Formato PNG no soportado para Terrarium (bitDepth=${bitDepth}, colorType=${colorType}, interlace=${interlaceMethod})`
    );
  }

  const channels = colorType === 6 ? 4 : 3;
  const compressed = new Uint8Array(totalIdatLength);
  let writeOffset = 0;
  for (const chunk of idatChunks) {
    compressed.set(chunk, writeOffset);
    writeOffset += chunk.length;
  }

  const raw = unzlibSync(compressed);
  const stride = width * channels;
  const expectedLength = height * (stride + 1);
  if (raw.length < expectedLength) {
    throw new Error('PNG corrupto: datos descomprimidos incompletos');
  }

  const pixels = new Uint8Array(height * stride);

  for (let row = 0; row < height; row++) {
    const rawRowStart = row * (stride + 1);
    const filterType = raw[rawRowStart];
    const dstRowStart = row * stride;
    const prevRowStart = (row - 1) * stride;

    for (let i = 0; i < stride; i++) {
      const x = raw[rawRowStart + 1 + i];
      const a = i >= channels ? pixels[dstRowStart + i - channels] : 0;
      const b = row > 0 ? pixels[prevRowStart + i] : 0;
      const c = row > 0 && i >= channels ? pixels[prevRowStart + i - channels] : 0;

      let recon: number;
      switch (filterType) {
        case 0: // None
          recon = x;
          break;
        case 1: // Sub
          recon = (x + a) & 0xff;
          break;
        case 2: // Up
          recon = (x + b) & 0xff;
          break;
        case 3: // Average
          recon = (x + ((a + b) >> 1)) & 0xff;
          break;
        case 4: // Paeth
          recon = (x + paethPredictor(a, b, c)) & 0xff;
          break;
        default:
          throw new Error(`Filtro PNG desconocido: ${filterType}`);
      }
      pixels[dstRowStart + i] = recon;
    }
  }

  return { width, height, channels, pixels };
}

function getPixelElevation(
  tile: DecodedTerrariumTile,
  x: number,
  y: number
): number {
  const cx = Math.max(0, Math.min(tile.width - 1, x));
  const cy = Math.max(0, Math.min(tile.height - 1, y));
  const idx = (cy * tile.width + cx) * tile.channels;
  return decodeTerrariumPixel(
    tile.pixels[idx],
    tile.pixels[idx + 1],
    tile.pixels[idx + 2]
  );
}

/**
 * Obtiene la elevación interpolada bilinealmente (en metros) para unas coordenadas de píxel flotantes.
 */
export function sampleTerrariumElevation(
  tile: DecodedTerrariumTile,
  pixelX: number,
  pixelY: number
): number {
  const x0 = Math.max(0, Math.min(tile.width - 1, Math.floor(pixelX)));
  const y0 = Math.max(0, Math.min(tile.height - 1, Math.floor(pixelY)));
  const x1 = Math.min(tile.width - 1, x0 + 1);
  const y1 = Math.min(tile.height - 1, y0 + 1);

  const fx = Math.max(0, Math.min(1, pixelX - x0));
  const fy = Math.max(0, Math.min(1, pixelY - y0));

  const v00 = getPixelElevation(tile, x0, y0);
  const v10 = getPixelElevation(tile, x1, y0);
  const v01 = getPixelElevation(tile, x0, y1);
  const v11 = getPixelElevation(tile, x1, y1);

  return bilinearInterpolate(v00, v10, v01, v11, fx, fy);
}
