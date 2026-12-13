import * as Network from 'expo-network';
import { create } from 'zustand';
import { useSettingsStore } from '../../../settings/presentation/store/settings.store';
import {
  DEFAULT_OFFLINE_RADIUS_KM,
  OfflineRegion,
} from '../../domain/entities/offline-region.entity';
import { ClearOfflineElevationUseCase } from '../../domain/usecases/clear-offline-elevation.usecase';
import { GetOfflineRegionStatusUseCase } from '../../domain/usecases/get-offline-region-status.usecase';
import { SyncOfflineElevationUseCase } from '../../domain/usecases/sync-offline-elevation.usecase';
import { sharedOfflineElevationRepository } from '../../infrastructure/repositories/offline-elevation.singleton';

interface OfflineElevationState {
  region: OfflineRegion | null;
  isOnline: boolean;
  isSyncing: boolean;
  justCompleted: boolean;
  bannerDismissed: boolean;
  lastKnownCoords: { latitude: number; longitude: number } | null;

  initialize: () => Promise<void>;
  syncForLocation: (
    latitude: number,
    longitude: number,
    options?: { force?: boolean }
  ) => Promise<void>;
  clearCache: () => Promise<void>;
  dismissBanner: () => void;
}

const syncUseCase = new SyncOfflineElevationUseCase(sharedOfflineElevationRepository);
const getStatusUseCase = new GetOfflineRegionStatusUseCase(sharedOfflineElevationRepository);
const clearUseCase = new ClearOfflineElevationUseCase(sharedOfflineElevationRepository);

let networkSubscription: { remove: () => void } | null = null;
let initialized = false;

export const useOfflineElevationStore = create<OfflineElevationState>((set, get) => ({
  region: null,
  isOnline: true,
  isSyncing: false,
  justCompleted: false,
  bannerDismissed: false,
  lastKnownCoords: null,

  initialize: async () => {
    if (initialized) return;
    initialized = true;

    try {
      const [savedRegion, netState] = await Promise.all([
        getStatusUseCase.execute(),
        Network.getNetworkStateAsync(),
      ]);

      const isOnline =
        Boolean(netState.isConnected) && netState.isInternetReachable !== false;

      set({ region: savedRegion, isOnline });

      if (networkSubscription) {
        networkSubscription.remove();
      }
      networkSubscription = Network.addNetworkStateListener((event) => {
        const online =
          Boolean(event.isConnected) && event.isInternetReachable !== false;
        const wasOffline = !get().isOnline;
        set({ isOnline: online });

        const coords = get().lastKnownCoords;
        const currentRegion = get().region;
        if (online && wasOffline && coords && (!currentRegion || !currentRegion.isComplete)) {
          void get().syncForLocation(coords.latitude, coords.longitude);
        }
      });
    } catch {
      // Continuar con valores por defecto
    }
  },

  syncForLocation: async (latitude, longitude, options = {}) => {
    if (get().isSyncing) return;

    // Verificación rápida en memoria para evitar re-renders y lecturas en cada tick del GPS
    const currentRegion = get().region;
    if (
      !options.force &&
      currentRegion &&
      !currentRegion.needsRefreshFor(latitude, longitude)
    ) {
      return;
    }

    set({ lastKnownCoords: { latitude, longitude } });

    const wifiOnly = useSettingsStore.getState().offlineWifiOnly;
    const prevWasComplete = currentRegion?.isComplete ?? false;

    try {
      set({ isSyncing: true, bannerDismissed: false });

      const result = await syncUseCase.execute(latitude, longitude, {
        radiusKm: DEFAULT_OFFLINE_RADIUS_KM,
        wifiOnly,
        force: options.force,
        onProgress: (progressRegion) => {
          set({ region: progressRegion });
        },
      });

      const newlyCompleted =
        result.isComplete && (!prevWasComplete || Boolean(options.force));

      set({
        region: result,
        isSyncing: false,
        justCompleted: newlyCompleted ? true : get().justCompleted,
      });
    } catch {
      set({ isSyncing: false });
    }
  },

  clearCache: async () => {
    if (get().isSyncing) return;
    await clearUseCase.execute();
    set({
      region: null,
      justCompleted: false,
      bannerDismissed: false,
    });
  },

  dismissBanner: () => {
    set({ justCompleted: false, bannerDismissed: true });
  },
}));
