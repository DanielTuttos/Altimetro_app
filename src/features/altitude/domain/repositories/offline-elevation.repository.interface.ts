import { OfflineRegion } from '../entities/offline-region.entity';

export interface OfflineSyncOptions {
  radiusKm?: number;
  wifiOnly?: boolean;
  force?: boolean;
  onProgress?: (region: OfflineRegion) => void;
}

export interface IOfflineElevationRepository {
  getOfflineElevation(latitude: number, longitude: number): Promise<number | null>;
  getRegionStatus(): Promise<OfflineRegion | null>;
  syncRegion(
    centerLat: number,
    centerLng: number,
    options?: OfflineSyncOptions
  ): Promise<OfflineRegion>;
  clearOfflineData(): Promise<void>;
}
