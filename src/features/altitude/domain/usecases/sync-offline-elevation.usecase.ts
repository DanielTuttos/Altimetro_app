import {
  DEFAULT_OFFLINE_RADIUS_KM,
  OfflineRegion,
} from '../entities/offline-region.entity';
import {
  IOfflineElevationRepository,
  OfflineSyncOptions,
} from '../repositories/offline-elevation.repository.interface';

export class SyncOfflineElevationUseCase {
  constructor(private readonly repository: IOfflineElevationRepository) {}

  public async execute(
    centerLat: number,
    centerLng: number,
    options: OfflineSyncOptions = {}
  ): Promise<OfflineRegion> {
    const radiusKm = options.radiusKm ?? DEFAULT_OFFLINE_RADIUS_KM;

    if (!options.force) {
      const existing = await this.repository.getRegionStatus();
      if (existing && !existing.needsRefreshFor(centerLat, centerLng)) {
        options.onProgress?.(existing);
        return existing;
      }
    }

    return this.repository.syncRegion(centerLat, centerLng, {
      ...options,
      radiusKm,
    });
  }
}
