import { OfflineRegion } from '../entities/offline-region.entity';
import { IOfflineElevationRepository } from '../repositories/offline-elevation.repository.interface';

export class GetOfflineRegionStatusUseCase {
  constructor(private readonly repository: IOfflineElevationRepository) {}

  public async execute(): Promise<OfflineRegion | null> {
    return this.repository.getRegionStatus();
  }
}
