import * as Location from 'expo-location';
import { Barometer } from 'expo-sensors';
import { Platform } from 'react-native';
import { LocationPermissionFailure, UnknownFailure } from '../../../../core/errors/failures';
import { Altitude, AltitudeSource } from '../../domain/entities/altitude.entity';
import { IAltitudeRepository } from '../../domain/repositories/altitude.repository.interface';
import { IOfflineElevationRepository } from '../../domain/repositories/offline-elevation.repository.interface';
import { ellipsoidalToMsl } from '../../domain/services/egm96-geoid.service';
import { OpenMeteoDatasource } from '../datasources/open-meteo.datasource';
import { sharedOfflineElevationRepository } from './offline-elevation.singleton';

interface DemLookupResult {
  elevation: number;
  source: 'DEM_OFFLINE' | 'DEM_API';
}

export class AltitudeRepository implements IAltitudeRepository {
  private lastDemCache: {
    lat: number;
    lng: number;
    elevation: number;
    source: 'DEM_OFFLINE' | 'DEM_API';
  } | null = null;

  constructor(
    private readonly openMeteoDatasource: OpenMeteoDatasource = new OpenMeteoDatasource(),
    private readonly offlineElevationRepository: IOfflineElevationRepository = sharedOfflineElevationRepository
  ) {}

  public async requestPermissions(): Promise<boolean> {
    const { status } = await Location.requestForegroundPermissionsAsync();
    return status === Location.PermissionStatus.GRANTED;
  }

  public async hasPermissions(): Promise<boolean> {
    const { status } = await Location.getForegroundPermissionsAsync();
    return status === Location.PermissionStatus.GRANTED;
  }

  private async fetchDemElevation(
    lat: number,
    lng: number
  ): Promise<DemLookupResult | null> {
    if (
      this.lastDemCache &&
      Math.abs(this.lastDemCache.lat - lat) < 0.0008 &&
      Math.abs(this.lastDemCache.lng - lng) < 0.0008
    ) {
      return {
        elevation: this.lastDemCache.elevation,
        source: this.lastDemCache.source,
      };
    }

    // 1. Priorizar mapa DEM offline local (0 ms de red, funciona sin internet)
    try {
      const offlineElevation =
        await this.offlineElevationRepository.getOfflineElevation(lat, lng);
      if (offlineElevation !== null && Number.isFinite(offlineElevation)) {
        this.lastDemCache = {
          lat,
          lng,
          elevation: offlineElevation,
          source: 'DEM_OFFLINE',
        };
        return { elevation: offlineElevation, source: 'DEM_OFFLINE' };
      }
    } catch {
      // Continuar con respaldo online o GPS + Geoide
    }

    // 2. Respaldo online con Open-Meteo Elevation API si todavía no se descarga la zona
    try {
      const elevation = await this.openMeteoDatasource.getElevation(lat, lng);
      this.lastDemCache = { lat, lng, elevation, source: 'DEM_API' };
      return { elevation, source: 'DEM_API' };
    } catch {
      return null;
    }
  }

  private resolveAltitude(
    gpsAltitude: number,
    verticalAccuracy: number | null,
    demResult: DemLookupResult | null,
    lat: number,
    lng: number
  ): { meters: number; source: AltitudeSource } {
    const shouldApplyGeoid = Platform.OS === 'android' && gpsAltitude !== 0;
    const mslGpsAltitude = shouldApplyGeoid
      ? ellipsoidalToMsl(gpsAltitude, lat, lng)
      : gpsAltitude;
    const gpsSource: AltitudeSource = shouldApplyGeoid ? 'GPS_GEOID' : 'GPS';

    if (demResult !== null) {
      const isGpsUnreliable =
        gpsAltitude === 0 ||
        verticalAccuracy === null ||
        verticalAccuracy > 25 ||
        Math.abs(mslGpsAltitude - demResult.elevation) > 50;

      if (isGpsUnreliable) {
        return { meters: demResult.elevation, source: demResult.source };
      }
    }

    return { meters: mslGpsAltitude, source: gpsSource };
  }

  public async getCurrentAltitude(): Promise<Altitude> {
    try {
      const hasPerm = await this.hasPermissions();
      if (!hasPerm) {
        throw new LocationPermissionFailure();
      }

      let location: Location.LocationObject | null = null;
      try {
        location = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
      } catch {
        try {
          location = await Location.getCurrentPositionAsync({
            accuracy: Location.Accuracy.Lowest,
          });
        } catch {
          location = await Location.getLastKnownPositionAsync({});
        }
      }

      if (!location) {
        throw new Error('No se pudo obtener la posición del dispositivo');
      }

      const gpsMeters = location.coords.altitude ?? 0;
      const verticalAccuracy = location.coords.altitudeAccuracy ?? null;
      const lat = location.coords.latitude;
      const lng = location.coords.longitude;

      const demResult = await this.fetchDemElevation(lat, lng);
      const { meters, source } = this.resolveAltitude(
        gpsMeters,
        verticalAccuracy,
        demResult,
        lat,
        lng
      );

      return new Altitude(
        meters,
        verticalAccuracy,
        source,
        { latitude: lat, longitude: lng },
        null,
        location.timestamp
      );
    } catch (error) {
      if (error instanceof LocationPermissionFailure) {
        throw error;
      }
      throw new UnknownFailure(
        error instanceof Error ? error.message : 'Error al obtener altitud'
      );
    }
  }

  public subscribeToAltitudeChanges(
    onAltitude: (altitude: Altitude) => void
  ): () => void {
    let locationSubscription: Location.LocationSubscription | null = null;
    let barometerSubscription: { remove: () => void } | null = null;
    let isDisposed = false;

    let latestMeters = 0;
    let latestSource: AltitudeSource = 'GPS';
    let latestLat = 0;
    let latestLng = 0;
    let latestAccuracy: number | null = null;

    Location.watchPositionAsync(
      {
        accuracy: Location.Accuracy.High,
        timeInterval: 2000,
        distanceInterval: 1,
      },
      async (loc) => {
        if (isDisposed) return;
        try {
          const gpsMeters = loc.coords.altitude ?? 0;
          latestLat = loc.coords.latitude;
          latestLng = loc.coords.longitude;
          latestAccuracy = loc.coords.altitudeAccuracy ?? null;

          const demResult = await this.fetchDemElevation(latestLat, latestLng);
          if (isDisposed) return;

          const { meters, source } = this.resolveAltitude(
            gpsMeters,
            latestAccuracy,
            demResult,
            latestLat,
            latestLng
          );

          latestMeters = meters;
          latestSource = source;

          onAltitude(
            new Altitude(
              latestMeters,
              latestAccuracy,
              latestSource,
              { latitude: latestLat, longitude: latestLng },
              null,
              loc.timestamp
            )
          );
        } catch {
          // Proteger el listener de ubicación ante errores transitorios
        }
      }
    )
      .then((sub) => {
        if (isDisposed) {
          sub.remove();
        } else {
          locationSubscription = sub;
        }
      })
      .catch(() => {
        // Ignorar si se revocó el permiso durante la suscripción
      });

    // Escuchar barómetro a 2 segundos para no saturar el hilo de UI en Android
    Barometer.isAvailableAsync()
      .then((isAvailable) => {
        if (isAvailable && !isDisposed) {
          if (typeof Barometer.setUpdateInterval === 'function') {
            Barometer.setUpdateInterval(2000);
          }
          barometerSubscription = Barometer.addListener((data) => {
            if (!isDisposed && data.pressure && latestMeters !== 0) {
              onAltitude(
                new Altitude(
                  latestMeters,
                  latestAccuracy,
                  'FUSED',
                  { latitude: latestLat, longitude: latestLng },
                  data.pressure,
                  Date.now()
                )
              );
            }
          });
        }
      })
      .catch(() => {
        // Ignorar en dispositivos sin soporte barométrico
      });

    return () => {
      isDisposed = true;
      if (locationSubscription) {
        locationSubscription.remove();
      }
      if (barometerSubscription) {
        barometerSubscription.remove();
      }
    };
  }
}
