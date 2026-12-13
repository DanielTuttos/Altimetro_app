import { IOfflineElevationRepository } from '../repositories/offline-elevation.repository.interface';

export class ClearOfflineElevationUseCase {
  constructor(private readonly repository: IOfflineElevationRepository) {}

  public async execute(): Promise<void> {
    return this.repository.clearOfflineData();
  }
}
