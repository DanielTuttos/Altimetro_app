import { OfflineDemTileDatasource } from '../datasources/offline-dem-tile.datasource';
import { OfflineElevationRepository } from './offline-elevation.repository';

const sharedTileDatasource = new OfflineDemTileDatasource();

/**
 * Instancia compartida para que el repositorio de altitud y el store de modo offline
 * reutilicen la misma caché LRU en memoria y eviten descargas duplicadas.
 */
export const sharedOfflineElevationRepository = new OfflineElevationRepository(
  sharedTileDatasource
);
