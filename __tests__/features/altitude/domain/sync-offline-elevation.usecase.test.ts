import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { OfflineRegion } from '../../../../src/features/altitude/domain/entities/offline-region.entity';
import { IOfflineElevationRepository } from '../../../../src/features/altitude/domain/repositories/offline-elevation.repository.interface';
import { SyncOfflineElevationUseCase } from '../../../../src/features/altitude/domain/usecases/sync-offline-elevation.usecase';

describe('SyncOfflineElevationUseCase', () => {
  let mockRepo: jest.Mocked<IOfflineElevationRepository>;
  let useCase: SyncOfflineElevationUseCase;

  beforeEach(() => {
    mockRepo = {
      getOfflineElevation: jest.fn(),
      getRegionStatus: jest.fn(),
      syncRegion: jest.fn(),
      clearOfflineData: jest.fn(),
    };
    useCase = new SyncOfflineElevationUseCase(mockRepo);
  });

  it('omite la descarga si la región de 500 km ya está completa y el usuario está cerca del centro', async () => {
    const existing = new OfflineRegion(-1.6015, -79.97, 500, 74, 74, 7_000_000, Date.now(), 'ready');
    mockRepo.getRegionStatus.mockResolvedValue(existing);
    const onProgress = jest.fn();

    // Usuario desplazado solo ~15 km
    const result = await useCase.execute(-1.7, -79.9, { onProgress });

    expect(result).toBe(existing);
    expect(mockRepo.syncRegion).not.toHaveBeenCalled();
    expect(onProgress).toHaveBeenCalledWith(existing);
  });

  it('inicia sincronización cuando el usuario se desplazó más de 250 km del centro descargado', async () => {
    const existing = new OfflineRegion(-1.6015, -79.97, 500, 74, 74, 7_000_000, Date.now(), 'ready');
    const refreshed = new OfflineRegion(4.6097, -74.0817, 500, 74, 74, 7_200_000, Date.now(), 'ready');
    mockRepo.getRegionStatus.mockResolvedValue(existing);
    mockRepo.syncRegion.mockResolvedValue(refreshed);

    // Usuario ahora en Bogotá (~950 km de distancia)
    const result = await useCase.execute(4.6097, -74.0817);

    expect(mockRepo.syncRegion).toHaveBeenCalledWith(4.6097, -74.0817, { radiusKm: 500 });
    expect(result).toBe(refreshed);
  });

  it('fuerza la descarga aunque ya exista una región completa cuando force=true', async () => {
    const refreshed = new OfflineRegion(-1.6015, -79.97, 500, 74, 74, 7_000_000, Date.now(), 'ready');
    mockRepo.syncRegion.mockResolvedValue(refreshed);

    const result = await useCase.execute(-1.6015, -79.97, { force: true });

    expect(mockRepo.getRegionStatus).not.toHaveBeenCalled();
    expect(mockRepo.syncRegion).toHaveBeenCalledWith(-1.6015, -79.97, {
      force: true,
      radiusKm: 500,
    });
    expect(result).toBe(refreshed);
  });
});
