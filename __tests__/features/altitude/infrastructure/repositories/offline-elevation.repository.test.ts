import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Network from 'expo-network';
import { OfflineDemTileDatasource } from '../../../../../src/features/altitude/infrastructure/datasources/offline-dem-tile.datasource';
import { OfflineElevationRepository } from '../../../../../src/features/altitude/infrastructure/repositories/offline-elevation.repository';

jest.mock('expo-file-system', () => ({
  Directory: jest.fn(),
  File: jest.fn(),
  Paths: { document: {} },
}));

jest.mock('expo-network', () => ({
  getNetworkStateAsync: jest.fn(),
  NetworkStateType: { WIFI: 'WIFI', CELLULAR: 'CELLULAR', NONE: 'NONE' },
}));

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
  removeItem: jest.fn(),
}));

describe('OfflineElevationRepository', () => {
  let mockTileDatasource: jest.Mocked<OfflineDemTileDatasource>;
  let repository: OfflineElevationRepository;

  beforeEach(() => {
    jest.clearAllMocks();
    mockTileDatasource = {
      hasTile: jest.fn<() => boolean>().mockReturnValue(false),
      getTileSizeBytes: jest.fn<() => number>().mockReturnValue(0),
      downloadTile: jest.fn<() => Promise<number>>().mockResolvedValue(90_000),
      sampleElevationFromTile: jest.fn<() => Promise<number | null>>().mockResolvedValue(null),
      pruneUnusedTiles: jest.fn(),
      getTotalStorageBytes: jest.fn<() => number>().mockReturnValue(6_500_000),
      clearAll: jest.fn(),
    } as unknown as jest.Mocked<OfflineDemTileDatasource>;

    repository = new OfflineElevationRepository(mockTileDatasource);
  });

  it('prioriza el mosaico de alta precisión (Zoom 10) sobre el regional (Zoom 8) al leer offline', async () => {
    mockTileDatasource.sampleElevationFromTile.mockResolvedValueOnce(2829.4);

    const elev = await repository.getOfflineElevation(-0.2233, -78.5141);

    expect(elev).toBeCloseTo(2829.4, 2);
    expect(mockTileDatasource.sampleElevationFromTile).toHaveBeenCalledTimes(1);
    expect(mockTileDatasource.sampleElevationFromTile.mock.calls[0][0].z).toBe(10);
  });

  it('recurre al mosaico regional (Zoom 8) si no existe el mosaico Zoom 10', async () => {
    mockTileDatasource.sampleElevationFromTile
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(1540.2);

    const elev = await repository.getOfflineElevation(-0.2233, -78.5141);

    expect(elev).toBeCloseTo(1540.2, 2);
    expect(mockTileDatasource.sampleElevationFromTile).toHaveBeenCalledTimes(2);
    expect(mockTileDatasource.sampleElevationFromTile.mock.calls[1][0].z).toBe(8);
  });

  it('pausa la sincronización cuando wifiOnly=true y el usuario está en datos móviles', async () => {
    (Network.getNetworkStateAsync as unknown as jest.Mock<() => Promise<any>>).mockResolvedValue({
      isConnected: true,
      isInternetReachable: true,
      type: Network.NetworkStateType.CELLULAR,
    });

    const region = await repository.syncRegion(-1.6015, -79.97, {
      radiusKm: 500,
      wifiOnly: true,
    });

    expect(region.status).toBe('paused_wifi');
    expect(mockTileDatasource.downloadTile).not.toHaveBeenCalled();
  });

  it('descarga los mosaicos pendientes, emite progreso y finaliza en estado ready', async () => {
    (Network.getNetworkStateAsync as unknown as jest.Mock<() => Promise<any>>).mockResolvedValue({
      isConnected: true,
      isInternetReachable: true,
      type: Network.NetworkStateType.WIFI,
    });

    const progressStatuses: string[] = [];
    const region = await repository.syncRegion(-1.6015, -79.97, {
      radiusKm: 500,
      onProgress: (r) => progressStatuses.push(r.status),
    });

    expect(region.status).toBe('ready');
    expect(region.isComplete).toBe(true);
    expect(region.downloadedTiles).toBe(region.totalTiles);
    expect(mockTileDatasource.downloadTile).toHaveBeenCalledTimes(region.totalTiles);
    expect(mockTileDatasource.pruneUnusedTiles).toHaveBeenCalledTimes(1);
    expect(AsyncStorage.setItem).toHaveBeenCalled();
    expect(progressStatuses[0]).toBe('downloading');
    expect(progressStatuses[progressStatuses.length - 1]).toBe('ready');
  });
});
