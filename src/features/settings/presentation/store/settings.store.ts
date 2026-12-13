import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

export type ThemeMode = 'light' | 'dark' | 'system';

interface SettingsState {
  themeMode: ThemeMode;
  unit: 'meters' | 'feet';
  offlineWifiOnly: boolean;
  setThemeMode: (mode: ThemeMode) => Promise<void>;
  setUnit: (unit: 'meters' | 'feet') => Promise<void>;
  setOfflineWifiOnly: (wifiOnly: boolean) => Promise<void>;
  loadSettings: () => Promise<void>;
}

const THEME_STORAGE_KEY = '@altimeter_theme_mode';
const UNIT_STORAGE_KEY = '@altimeter_unit';
const OFFLINE_WIFI_ONLY_KEY = '@altimeter_offline_wifi_only';

export const useSettingsStore = create<SettingsState>((set) => ({
  themeMode: 'system',
  unit: 'meters',
  offlineWifiOnly: false,

  loadSettings: async () => {
    try {
      const [savedTheme, savedUnit, savedWifiOnly] = await Promise.all([
        AsyncStorage.getItem(THEME_STORAGE_KEY),
        AsyncStorage.getItem(UNIT_STORAGE_KEY),
        AsyncStorage.getItem(OFFLINE_WIFI_ONLY_KEY),
      ]);

      set({
        themeMode: (savedTheme as ThemeMode | null) || 'system',
        unit: (savedUnit as 'meters' | 'feet' | null) || 'meters',
        offlineWifiOnly: savedWifiOnly === 'true',
      });
    } catch {
      // Usar valores por defecto en caso de error
    }
  },

  setThemeMode: async (mode: ThemeMode) => {
    set({ themeMode: mode });
    await AsyncStorage.setItem(THEME_STORAGE_KEY, mode);
  },

  setUnit: async (unit: 'meters' | 'feet') => {
    set({ unit });
    await AsyncStorage.setItem(UNIT_STORAGE_KEY, unit);
  },

  setOfflineWifiOnly: async (wifiOnly: boolean) => {
    set({ offlineWifiOnly: wifiOnly });
    await AsyncStorage.setItem(OFFLINE_WIFI_ONLY_KEY, String(wifiOnly));
  },
}));
