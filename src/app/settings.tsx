import React from 'react';
import {
  Linking,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { useAppTheme } from '../core/theme/use-app-theme';
import { useAltitudeStore } from '../features/altitude/presentation/store/altitude.store';
import { useOfflineElevationStore } from '../features/altitude/presentation/store/offline-elevation.store';
import {
  ThemeMode,
  useSettingsStore,
} from '../features/settings/presentation/store/settings.store';

export default function SettingsScreen() {
  const { colors } = useAppTheme();
  const { themeMode, unit, offlineWifiOnly, setThemeMode, setUnit, setOfflineWifiOnly } =
    useSettingsStore();
  const altitude = useAltitudeStore((state) => state.altitude);
  const { region, isSyncing, isOnline, syncForLocation, clearCache } =
    useOfflineElevationStore();

  const handleOpenAppSettings = () => {
    Linking.openSettings();
  };

  const handleRefreshOfflineMap = () => {
    const coords = altitude?.coordinates;
    if (coords) {
      void syncForLocation(coords.latitude, coords.longitude, { force: true });
    }
  };

  const getOfflineSummary = () => {
    if (isSyncing || region?.status === 'downloading') {
      return `Descargando ${region?.progressPercent ?? 0}% (${region?.downloadedTiles ?? 0}/${region?.totalTiles ?? 0} bloques)`;
    }
    if (region?.isComplete) {
      return `Listo para uso sin conexión • Radio ${region.radiusKm} km • ${region.sizeMegabytes} MB`;
    }
    if (region?.status === 'paused_wifi') {
      return 'Pausado: esperando conexión Wi-Fi';
    }
    return 'Se descargará automáticamente al obtener ubicación';
  };

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.scrollContent}
    >
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backButton}>
          <Text style={[styles.backText, { color: colors.accent }]}>← Volver</Text>
        </TouchableOpacity>
        <Text style={[styles.title, { color: colors.textPrimary }]}>Ajustes</Text>
      </View>

      {/* Sección 1: Tema */}
      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>TEMA VISUAL</Text>
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.surfaceBorder },
          ]}
        >
          {(['system', 'light', 'dark'] as ThemeMode[]).map((mode) => (
            <TouchableOpacity
              key={mode}
              onPress={() => setThemeMode(mode)}
              style={[
                styles.optionRow,
                themeMode === mode && { backgroundColor: colors.accentGlow },
              ]}
            >
              <Text style={[styles.optionText, { color: colors.textPrimary }]}>
                {mode === 'system'
                  ? '🔮 Sistema'
                  : mode === 'light'
                    ? '☀️ Modo Claro'
                    : '🌙 Modo Oscuro'}
              </Text>
              {themeMode === mode && (
                <Text style={{ color: colors.accent, fontWeight: '700' }}>✓</Text>
              )}
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {/* Sección 2: Unidades */}
      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>
          UNIDAD DE MEDIDA
        </Text>
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.surfaceBorder },
          ]}
        >
          <TouchableOpacity
            onPress={() => setUnit('meters')}
            style={[
              styles.optionRow,
              unit === 'meters' && { backgroundColor: colors.accentGlow },
            ]}
          >
            <Text style={[styles.optionText, { color: colors.textPrimary }]}>Metros (m)</Text>
            {unit === 'meters' && (
              <Text style={{ color: colors.accent, fontWeight: '700' }}>✓</Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => setUnit('feet')}
            style={[
              styles.optionRow,
              unit === 'feet' && { backgroundColor: colors.accentGlow },
            ]}
          >
            <Text style={[styles.optionText, { color: colors.textPrimary }]}>Pies (ft)</Text>
            {unit === 'feet' && (
              <Text style={{ color: colors.accent, fontWeight: '700' }}>✓</Text>
            )}
          </TouchableOpacity>
        </View>
      </View>

      {/* Sección 3: Modo Offline (500 km) */}
      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>
          MODO OFFLINE (500 KM)
        </Text>
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.surfaceBorder },
          ]}
        >
          <View style={styles.optionRow}>
            <View style={styles.flexText}>
              <Text style={[styles.optionText, { color: colors.textPrimary }]}>
                Mapa de Elevación Local
              </Text>
              <Text style={[styles.subText, { color: colors.textSecondary }]}>
                {getOfflineSummary()}
              </Text>
            </View>
            <View
              style={[
                styles.statusDot,
                {
                  backgroundColor: region?.isComplete
                    ? colors.success
                    : isSyncing
                      ? colors.accent
                      : colors.warning,
                },
              ]}
            />
          </View>

          <View
            style={[
              styles.divider,
              { backgroundColor: colors.surfaceBorder },
            ]}
          />

          <View style={styles.optionRow}>
            <View style={styles.flexText}>
              <Text style={[styles.optionText, { color: colors.textPrimary }]}>
                Descargar solo con Wi-Fi
              </Text>
              <Text style={[styles.subText, { color: colors.textSecondary }]}>
                Evita consumir datos móviles al actualizar la zona
              </Text>
            </View>
            <Switch
              value={offlineWifiOnly}
              onValueChange={(value) => void setOfflineWifiOnly(value)}
              trackColor={{ false: colors.surfaceBorder, true: colors.accent }}
            />
          </View>

          <View
            style={[
              styles.divider,
              { backgroundColor: colors.surfaceBorder },
            ]}
          />

          <TouchableOpacity
            onPress={handleRefreshOfflineMap}
            disabled={isSyncing || !altitude?.coordinates || !isOnline}
            style={[
              styles.actionButton,
              {
                backgroundColor: colors.accent,
                opacity: isSyncing || !altitude?.coordinates || !isOnline ? 0.5 : 1,
              },
            ]}
          >
            <Text style={styles.actionButtonText}>
              {isSyncing ? 'Descargando en segundo plano...' : 'Actualizar zona actual (500 km)'}
            </Text>
          </TouchableOpacity>

          {region && (
            <TouchableOpacity
              onPress={() => void clearCache()}
              disabled={isSyncing}
              style={styles.clearButton}
            >
              <Text style={[styles.clearButtonText, { color: colors.error }]}>
                Borrar caché offline ({region.sizeMegabytes} MB)
              </Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Sección 4: Permisos del Sistema */}
      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>
          PERMISOS DEL DISPOSITIVO
        </Text>
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.surfaceBorder },
          ]}
        >
          <TouchableOpacity onPress={handleOpenAppSettings} style={styles.optionRow}>
            <View>
              <Text style={[styles.optionText, { color: colors.textPrimary }]}>
                Configuración del Teléfono
              </Text>
              <Text style={[styles.subText, { color: colors.textSecondary }]}>
                Gestionar permisos de GPS y sensores
              </Text>
            </View>
            <Text style={{ color: colors.textSecondary }}>→</Text>
          </TouchableOpacity>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingTop: 60,
    paddingHorizontal: 20,
  },
  scrollContent: {
    paddingBottom: 48,
  },
  header: {
    marginBottom: 24,
  },
  backButton: {
    marginBottom: 8,
  },
  backText: {
    fontSize: 16,
    fontWeight: '600',
  },
  title: {
    fontSize: 28,
    fontWeight: '800',
  },
  section: {
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    marginBottom: 8,
  },
  card: {
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  flexText: {
    flex: 1,
    paddingRight: 12,
  },
  optionText: {
    fontSize: 15,
    fontWeight: '500',
  },
  subText: {
    fontSize: 12,
    marginTop: 2,
  },
  statusDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  divider: {
    height: 1,
    marginHorizontal: 16,
  },
  actionButton: {
    marginHorizontal: 14,
    marginTop: 12,
    marginBottom: 12,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
  },
  actionButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  clearButton: {
    alignItems: 'center',
    paddingBottom: 14,
  },
  clearButtonText: {
    fontSize: 13,
    fontWeight: '600',
  },
});
