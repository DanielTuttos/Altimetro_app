import { haversineDistanceKm } from '../services/geo-tile-math.service';

export type OfflineSyncStatus =
  | 'idle'
  | 'downloading'
  | 'ready'
  | 'paused_wifi'
  | 'error';

export const DEFAULT_OFFLINE_RADIUS_KM = 500;
export const DEFAULT_INNER_HIGH_RES_RADIUS_KM = 90;

export class OfflineRegion {
  constructor(
    public readonly centerLatitude: number,
    public readonly centerLongitude: number,
    public readonly radiusKm: number,
    public readonly downloadedTiles: number,
    public readonly totalTiles: number,
    public readonly sizeBytes: number,
    public readonly updatedAt: number,
    public readonly status: OfflineSyncStatus
  ) {}

  public get progressPercent(): number {
    if (this.totalTiles <= 0) return 0;
    return Math.min(100, Math.round((this.downloadedTiles / this.totalTiles) * 100));
  }

  public get isComplete(): boolean {
    return (
      this.status === 'ready' &&
      this.totalTiles > 0 &&
      this.downloadedTiles >= this.totalTiles
    );
  }

  public get sizeMegabytes(): number {
    return Number((this.sizeBytes / (1024 * 1024)).toFixed(1));
  }

  public distanceFromCenterKm(latitude: number, longitude: number): number {
    return haversineDistanceKm(
      this.centerLatitude,
      this.centerLongitude,
      latitude,
      longitude
    );
  }

  public coversCoordinates(latitude: number, longitude: number): boolean {
    if (this.downloadedTiles === 0) return false;
    return this.distanceFromCenterKm(latitude, longitude) <= this.radiusKm;
  }

  public needsRefreshFor(latitude: number, longitude: number): boolean {
    if (!this.isComplete) return true;
    // Refrescar cuando el usuario se haya desplazado más de la mitad del radio (ej. > 250 km)
    return this.distanceFromCenterKm(latitude, longitude) > this.radiusKm * 0.5;
  }
}
