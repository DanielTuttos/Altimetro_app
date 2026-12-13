import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import * as Location from 'expo-location';
import { Platform } from 'react-native';
import { IOfflineElevationRepository } from '../../../../../src/features/altitude/domain/repositories/offline-elevation.repository.interface';
import { OpenMeteoDatasource } from '../../../../../src/features/altitude/infrastructure/datasources/open-meteo.datasource';
import { AltitudeRepository } from '../../../../../src/features/altitude/infrastructure/repositories/altitude.repository';

jest.mock('react-native', () => ({
  Platform: { OS: 'ios' },
}));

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

jest.mock('expo-location', () => ({
  requestForegroundPermissionsAsync: jest.fn(),
  getForegroundPermissionsAsync: jest.fn(),
  getCurrentPositionAsync: jest.fn(),
  getLastKnownPositionAsync: jest.fn(),
  watchPositionAsync: jest.fn(),
  PermissionStatus: { GRANTED: 'granted' },
  Accuracy: { High: 4, Balanced: 3, Lowest: 1 },
}));

jest.mock('expo-sensors', () => ({
  Barometer: {
    isAvailableAsync: jest.fn<() => Promise<boolean>>().mockResolvedValue(false),
    addListener: jest.fn(),
  },
}));

describe('AltitudeRepository', () => {
  let repository: AltitudeRepository;
  let mockOpenMeteo: jest.Mocked<OpenMeteoDatasource>;
  let mockOfflineRepo: jest.Mocked<IOfflineElevationRepository>;

  beforeEach(() => {
    jest.clearAllMocks();
    (Platform as { OS: string }).OS = 'ios';
    mockOpenMeteo = {
      getElevation: jest.fn(),
    } as unknown as jest.Mocked<OpenMeteoDatasource>;
    mockOfflineRepo = {
      getOfflineElevation: jest.fn<() => Promise<number | null>>().mockResolvedValue(null),
      getRegionStatus: jest.fn(),
      syncRegion: jest.fn(),
      clearOfflineData: jest.fn(),
    };
    repository = new AltitudeRepository(mockOpenMeteo, mockOfflineRepo);
  });

  it('debe devolver elevación DEM online cuando no hay caché offline y el GPS devuelve altitud de emulador', async () => {
    (Location.getForegroundPermissionsAsync as unknown as jest.Mock<() => Promise<any>>).mockResolvedValue({
      status: 'granted',
    });
    (Location.getCurrentPositionAsync as unknown as jest.Mock<() => Promise<any>>).mockResolvedValue({
      coords: {
        latitude: -0.2233,
        longitude: -78.5141,
        altitude: 5,
        altitudeAccuracy: 5,
      },
      timestamp: 10000,
    });

    mockOpenMeteo.getElevation.mockResolvedValue(2828);

    const altitude = await repository.getCurrentAltitude();

    expect(altitude.meters).toBe(2828);
    expect(altitude.source).toBe('DEM_API');
    expect(mockOpenMeteo.getElevation).toHaveBeenCalledWith(-0.2233, -78.5141);
  });

  it('debe priorizar DEM_OFFLINE sin llamar a Open-Meteo cuando existe el mosaico descargado', async () => {
    (Location.getForegroundPermissionsAsync as unknown as jest.Mock<() => Promise<any>>).mockResolvedValue({
      status: 'granted',
    });
    (Location.getCurrentPositionAsync as unknown as jest.Mock<() => Promise<any>>).mockResolvedValue({
      coords: {
        latitude: -0.2233,
        longitude: -78.5141,
        altitude: 0,
        altitudeAccuracy: null,
      },
      timestamp: 10000,
    });

    mockOfflineRepo.getOfflineElevation.mockResolvedValue(2830);

    const altitude = await repository.getCurrentAltitude();

    expect(altitude.meters).toBe(2830);
    expect(altitude.source).toBe('DEM_OFFLINE');
    expect(mockOpenMeteo.getElevation).not.toHaveBeenCalled();
  });

  it('debe aplicar corrección Geoide EGM96 (GPS_GEOID) en Android cuando está 100% offline sin tiles descargados', async () => {
    (Platform as { OS: string }).OS = 'android';

    (Location.getForegroundPermissionsAsync as unknown as jest.Mock<() => Promise<any>>).mockResolvedValue({
      status: 'granted',
    });
    (Location.getCurrentPositionAsync as unknown as jest.Mock<() => Promise<any>>).mockResolvedValue({
      coords: {
        latitude: -0.2233,
        longitude: -78.5141,
        altitude: 2850,
        altitudeAccuracy: 6,
      },
      timestamp: 10000,
    });

    mockOfflineRepo.getOfflineElevation.mockResolvedValue(null);
    mockOpenMeteo.getElevation.mockRejectedValue(new Error('Network request failed'));

    const altitude = await repository.getCurrentAltitude();

    expect(altitude.source).toBe('GPS_GEOID');
    // En Quito N ≈ +23.5m -> 2850 - 23.5 ≈ 2826.5m
    expect(altitude.meters).toBeGreaterThan(2820);
    expect(altitude.meters).toBeLessThan(2832);
  });

  it('debe mantener altitud GPS si es precisa y consistente con la elevación de terreno', async () => {
    (Location.getForegroundPermissionsAsync as unknown as jest.Mock<() => Promise<any>>).mockResolvedValue({
      status: 'granted',
    });
    (Location.getCurrentPositionAsync as unknown as jest.Mock<() => Promise<any>>).mockResolvedValue({
      coords: {
        latitude: 10.0,
        longitude: -75.0,
        altitude: 12,
        altitudeAccuracy: 3,
      },
      timestamp: 10000,
    });

    mockOpenMeteo.getElevation.mockResolvedValue(10);

    const altitude = await repository.getCurrentAltitude();

    expect(altitude.meters).toBe(12);
    expect(altitude.source).toBe('GPS');
  });
});
