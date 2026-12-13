import { Directory, File, Paths } from 'expo-file-system';
import { TileCoord, tileKey } from '../../domain/services/geo-tile-math.service';
import {
  DecodedTerrariumTile,
  decodeTerrariumPng,
  sampleTerrariumElevation,
} from './terrarium-png-decoder';

const TERRARIUM_BASE_URL =
  'https://s3.amazonaws.com/elevation-tiles-prod/terrarium';
const TILES_FOLDER_NAME = 'offline-dem-tiles';
const MAX_DECODED_CACHE_SIZE = 6;
const MIN_VALID_PNG_BYTES = 100;

export class OfflineDemTileDatasource {
  private readonly decodedCache = new Map<string, DecodedTerrariumTile>();

  private getTilesDirectory(): Directory {
    const dir = new Directory(Paths.document, TILES_FOLDER_NAME);
    if (!dir.exists) {
      dir.create({ intermediates: true, idempotent: true });
    }
    return dir;
  }

  private getTileFile(tile: TileCoord): File {
    return new File(this.getTilesDirectory(), `${tileKey(tile)}.png`);
  }

  public hasTile(tile: TileCoord): boolean {
    try {
      const file = this.getTileFile(tile);
      return file.exists && (file.size ?? 0) >= MIN_VALID_PNG_BYTES;
    } catch {
      return false;
    }
  }

  public getTileSizeBytes(tile: TileCoord): number {
    try {
      const file = this.getTileFile(tile);
      return file.exists ? (file.size ?? 0) : 0;
    } catch {
      return 0;
    }
  }

  public async downloadTile(tile: TileCoord): Promise<number> {
    const key = tileKey(tile);
    const dir = this.getTilesDirectory();
    const targetFile = new File(dir, `${key}.png`);

    if (targetFile.exists && (targetFile.size ?? 0) >= MIN_VALID_PNG_BYTES) {
      return targetFile.size ?? 0;
    }

    const tempFile = new File(dir, `${key}.png.tmp`);
    const url = `${TERRARIUM_BASE_URL}/${tile.z}/${tile.x}/${tile.y}.png`;

    try {
      if (tempFile.exists) {
        tempFile.delete();
      }

      await File.downloadFileAsync(url, tempFile, { idempotent: true });

      const downloadedSize = tempFile.exists ? (tempFile.size ?? 0) : 0;
      if (downloadedSize < MIN_VALID_PNG_BYTES) {
        throw new Error(`Mosaico DEM inválido o incompleto (${key})`);
      }

      await tempFile.move(targetFile, { overwrite: true });
      this.decodedCache.delete(key);
      return targetFile.size ?? downloadedSize;
    } catch (error) {
      try {
        if (tempFile.exists) {
          tempFile.delete();
        }
      } catch {
        // Ignorar errores al limpiar temporales
      }
      throw error;
    }
  }

  public async sampleElevationFromTile(
    tile: TileCoord,
    pixelX: number,
    pixelY: number
  ): Promise<number | null> {
    try {
      const key = tileKey(tile);
      let decoded = this.decodedCache.get(key);

      if (!decoded) {
        const file = this.getTileFile(tile);
        if (!file.exists || (file.size ?? 0) < MIN_VALID_PNG_BYTES) {
          return null;
        }
        const rawBytes = await file.bytes();
        // Copiar a un Uint8Array JS estándar para desacoplar del buffer nativo JSI
        const safeBytes = new Uint8Array(rawBytes.length);
        safeBytes.set(rawBytes);
        decoded = decodeTerrariumPng(safeBytes);
        this.rememberDecodedTile(key, decoded);
      } else {
        // Refrescar orden LRU
        this.decodedCache.delete(key);
        this.decodedCache.set(key, decoded);
      }

      return sampleTerrariumElevation(decoded, pixelX, pixelY);
    } catch {
      return null;
    }
  }

  public pruneUnusedTiles(keepKeys: Set<string>): void {
    try {
      const dir = new Directory(Paths.document, TILES_FOLDER_NAME);
      if (!dir.exists) return;

      const entries = dir.list();
      // Evitar trabajo extra si todos los archivos pertenecen al plan actual
      if (entries.length <= keepKeys.size) {
        for (const entry of entries) {
          if (entry instanceof File && entry.name.endsWith('.tmp')) {
            entry.delete();
          }
        }
        return;
      }

      for (const entry of entries) {
        if (entry instanceof File) {
          const name = entry.name;
          if (name.endsWith('.tmp')) {
            entry.delete();
            continue;
          }
          if (name.endsWith('.png')) {
            const key = name.slice(0, -4);
            if (!keepKeys.has(key)) {
              entry.delete();
              this.decodedCache.delete(key);
            }
          }
        }
      }
    } catch {
      // No bloquear la sincronización por errores de limpieza
    }
  }

  public getTotalStorageBytes(): number {
    try {
      const dir = new Directory(Paths.document, TILES_FOLDER_NAME);
      if (!dir.exists) return 0;
      return dir.size ?? 0;
    } catch {
      return 0;
    }
  }

  public clearAll(): void {
    this.decodedCache.clear();
    try {
      const dir = new Directory(Paths.document, TILES_FOLDER_NAME);
      if (dir.exists) {
        dir.delete();
      }
    } catch {
      // Ignorar si ya fue eliminado
    }
  }

  private rememberDecodedTile(key: string, tile: DecodedTerrariumTile): void {
    if (this.decodedCache.size >= MAX_DECODED_CACHE_SIZE) {
      const oldestKey = this.decodedCache.keys().next().value;
      if (oldestKey !== undefined) {
        this.decodedCache.delete(oldestKey);
      }
    }
    this.decodedCache.set(key, tile);
  }
}
