import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Network from 'expo-network';
import {
  DEFAULT_INNER_HIGH_RES_RADIUS_KM,
  DEFAULT_OFFLINE_RADIUS_KM,
  OfflineRegion,
  OfflineSyncStatus,
} from '../../domain/entities/offline-region.entity';
import {
  IOfflineElevationRepository,
  OfflineSyncOptions,
} from '../../domain/repositories/offline-elevation.repository.interface';
import {
  getHybridOfflineTilePlan,
  latLngToTileFraction,
  OFFLINE_INNER_ZOOM,
  OFFLINE_OUTER_ZOOM,
  TileCoord,
  tileKey,
} from '../../domain/services/geo-tile-math.service';
import { OfflineDemTileDatasource } from '../datasources/offline-dem-tile.datasource';

const OFFLINE_REGION_STORAGE_KEY = '@altimeter_offline_region_v1';
const DOWNLOAD_CONCURRENCY = 4;

interface OfflineRegionDTO {
  centerLatitude: number;
  centerLongitude: number;
  radiusKm: number;
  downloadedTiles: number;
  totalTiles: number;
  sizeBytes: number;
  updatedAt: number;
  status: OfflineSyncStatus;
}

export class OfflineElevationRepository implements IOfflineElevationRepository {
  private inFlightSync: Promise<OfflineRegion> | null = null;

  constructor(
    private readonly tileDatasource: OfflineDemTileDatasource = new OfflineDemTileDatasource()
  ) {}

  public async getOfflineElevation(
    latitude: number,
    longitude: number
  ): Promise<number | null> {
    // 1. Intentar primero el anillo interior de alta precisión (Zoom 10)
    const innerLookup = latLngToTileFraction(latitude, longitude, OFFLINE_INNER_ZOOM);
    const innerElevation = await this.tileDatasource.sampleElevationFromTile(
      { z: OFFLINE_INNER_ZOOM, x: innerLookup.tileX, y: innerLookup.tileY },
      innerLookup.pixelX,
      innerLookup.pixelY
    );
    if (innerElevation !== null) {
      return innerElevation;
    }

    // 2. Respaldo en el anillo regional amplio de 500 km (Zoom 8)
    const outerLookup = latLngToTileFraction(latitude, longitude, OFFLINE_OUTER_ZOOM);
    return this.tileDatasource.sampleElevationFromTile(
      { z: OFFLINE_OUTER_ZOOM, x: outerLookup.tileX, y: outerLookup.tileY },
      outerLookup.pixelX,
      outerLookup.pixelY
    );
  }

  public async getRegionStatus(): Promise<OfflineRegion | null> {
    try {
      const raw = await AsyncStorage.getItem(OFFLINE_REGION_STORAGE_KEY);
      if (!raw) return null;
      const dto: OfflineRegionDTO = JSON.parse(raw);
      return new OfflineRegion(
        dto.centerLatitude,
        dto.centerLongitude,
        dto.radiusKm,
        dto.downloadedTiles,
        dto.totalTiles,
        dto.sizeBytes,
        dto.updatedAt,
        dto.status
      );
    } catch {
      return null;
    }
  }

  public async syncRegion(
    centerLat: number,
    centerLng: number,
    options: OfflineSyncOptions = {}
  ): Promise<OfflineRegion> {
    if (this.inFlightSync) {
      return this.inFlightSync;
    }

    const syncPromise = this.performSync(centerLat, centerLng, options).finally(() => {
      this.inFlightSync = null;
    });

    this.inFlightSync = syncPromise;
    return syncPromise;
  }

  public async clearOfflineData(): Promise<void> {
    this.tileDatasource.clearAll();
    await AsyncStorage.removeItem(OFFLINE_REGION_STORAGE_KEY);
  }

  private async persistRegion(region: OfflineRegion): Promise<void> {
    const dto: OfflineRegionDTO = {
      centerLatitude: region.centerLatitude,
      centerLongitude: region.centerLongitude,
      radiusKm: region.radiusKm,
      downloadedTiles: region.downloadedTiles,
      totalTiles: region.totalTiles,
      sizeBytes: region.sizeBytes,
      updatedAt: region.updatedAt,
      status: region.status,
    };
    await AsyncStorage.setItem(OFFLINE_REGION_STORAGE_KEY, JSON.stringify(dto));
  }

  private async performSync(
    centerLat: number,
    centerLng: number,
    options: OfflineSyncOptions
  ): Promise<OfflineRegion> {
    const radiusKm = options.radiusKm ?? DEFAULT_OFFLINE_RADIUS_KM;
    const plan = getHybridOfflineTilePlan(
      centerLat,
      centerLng,
      radiusKm,
      DEFAULT_INNER_HIGH_RES_RADIUS_KM
    );
    const totalTiles = plan.length;

    const netState = await Network.getNetworkStateAsync();
    const hasInternet =
      Boolean(netState.isConnected) && netState.isInternetReachable !== false;

    const existingDownloaded = plan.filter((t) => this.tileDatasource.hasTile(t));
    let downloadedCount = existingDownloaded.length;
    let totalBytes = existingDownloaded.reduce(
      (sum, t) => sum + this.tileDatasource.getTileSizeBytes(t),
      0
    );

    if (!hasInternet) {
      const existing = await this.getRegionStatus();
      if (existing) return existing;
      return new OfflineRegion(
        centerLat,
        centerLng,
        radiusKm,
        downloadedCount,
        totalTiles,
        totalBytes,
        Date.now(),
        downloadedCount >= totalTiles ? 'ready' : 'idle'
      );
    }

    if (options.wifiOnly && netState.type !== Network.NetworkStateType.WIFI) {
      const paused = new OfflineRegion(
        centerLat,
        centerLng,
        radiusKm,
        downloadedCount,
        totalTiles,
        totalBytes,
        Date.now(),
        downloadedCount >= totalTiles ? 'ready' : 'paused_wifi'
      );
      await this.persistRegion(paused);
      options.onProgress?.(paused);
      return paused;
    }

    const pendingTiles = plan.filter((t) => !this.tileDatasource.hasTile(t));

    const initialState = new OfflineRegion(
      centerLat,
      centerLng,
      radiusKm,
      downloadedCount,
      totalTiles,
      totalBytes,
      Date.now(),
      pendingTiles.length === 0 ? 'ready' : 'downloading'
    );
    await this.persistRegion(initialState);
    options.onProgress?.(initialState);

    if (pendingTiles.length === 0) {
      const keepKeys = new Set(plan.map(tileKey));
      this.tileDatasource.pruneUnusedTiles(keepKeys);
      return initialState;
    }

    let cursor = 0;
    let failedCount = 0;
    let lastPersistedCount = downloadedCount;
    let lastEmittedPercent = initialState.progressPercent;

    const worker = async (): Promise<void> => {
      while (cursor < pendingTiles.length) {
        const currentIndex = cursor++;
        const tile: TileCoord = pendingTiles[currentIndex];
        try {
          const bytes = await this.tileDatasource.downloadTile(tile);
          downloadedCount += 1;
          totalBytes += bytes;

          const nextPercent = Math.min(
            100,
            Math.round((downloadedCount / totalTiles) * 100)
          );

          // Evitar saturar el hilo de UI: emitir progreso solo cuando cambia el porcentaje en ≥2%
          if (nextPercent - lastEmittedPercent >= 2 || downloadedCount >= totalTiles) {
            lastEmittedPercent = nextPercent;
            const progressRegion = new OfflineRegion(
              centerLat,
              centerLng,
              radiusKm,
              downloadedCount,
              totalTiles,
              totalBytes,
              Date.now(),
              'downloading'
            );
            options.onProgress?.(progressRegion);

            if (downloadedCount - lastPersistedCount >= 10) {
              lastPersistedCount = downloadedCount;
              await this.persistRegion(progressRegion);
            }
          }
        } catch {
          failedCount += 1;
        }
      }
    };

    const workers = Array.from(
      { length: Math.min(DOWNLOAD_CONCURRENCY, pendingTiles.length) },
      () => worker()
    );
    await Promise.all(workers);

    const keepKeys = new Set(plan.map(tileKey));
    this.tileDatasource.pruneUnusedTiles(keepKeys);

    const finalBytes = Math.max(totalBytes, this.tileDatasource.getTotalStorageBytes());
    const finalStatus: OfflineSyncStatus =
      downloadedCount >= totalTiles
        ? 'ready'
        : downloadedCount > 0 && failedCount < pendingTiles.length
          ? 'ready'
          : 'error';

    const finalRegion = new OfflineRegion(
      centerLat,
      centerLng,
      radiusKm,
      downloadedCount,
      totalTiles,
      finalBytes,
      Date.now(),
      finalStatus
    );

    await this.persistRegion(finalRegion);
    options.onProgress?.(finalRegion);
    return finalRegion;
  }
}
