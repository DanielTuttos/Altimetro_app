import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useAppTheme } from '../../../../core/theme/use-app-theme';
import { useOfflineElevationStore } from '../store/offline-elevation.store';

export const OfflineStatusBanner: React.FC = () => {
  const { colors } = useAppTheme();
  const { region, isOnline, isSyncing, justCompleted, bannerDismissed, dismissBanner } =
    useOfflineElevationStore();

  // 1. Descarga activa en segundo plano
  if (isSyncing || region?.status === 'downloading') {
    const percent = region?.progressPercent ?? 0;
    const radiusKm = region?.radiusKm ?? 500;
    return (
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.surfaceBorder },
        ]}
      >
        <View style={styles.rowBetween}>
          <Text style={[styles.title, { color: colors.textPrimary }]}>
            Descargando mapa offline ({radiusKm} km)
          </Text>
          <Text style={[styles.percentText, { color: colors.accent }]}>
            {percent}%
          </Text>
        </View>
        <View
          style={[
            styles.progressTrack,
            { backgroundColor: colors.surfaceBorder },
          ]}
        >
          <View
            style={[
              styles.progressFill,
              {
                backgroundColor: colors.accent,
                width: `${Math.max(4, percent)}%`,
              },
            ]}
          />
        </View>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
          Descargando en segundo plano. Al finalizar podrás usar la app sin internet.
        </Text>
      </View>
    );
  }

  // 2. Aviso destacado justo al completar la descarga
  if (justCompleted && region?.isComplete && !bannerDismissed) {
    return (
      <View
        style={[
          styles.card,
          {
            backgroundColor: colors.surface,
            borderColor: colors.success,
          },
        ]}
      >
        <View style={styles.rowBetween}>
          <View style={styles.rowInline}>
            <View style={[styles.dot, { backgroundColor: colors.success }]} />
            <Text style={[styles.title, { color: colors.textPrimary }]}>
              Modo offline listo ({region.radiusKm} km)
            </Text>
          </View>
          <TouchableOpacity
            onPress={dismissBanner}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Text style={[styles.closeText, { color: colors.textSecondary }]}>
              ✕
            </Text>
          </TouchableOpacity>
        </View>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
          Ya puedes usar Altímetro sin conexión a internet en tu zona ({region.sizeMegabytes} MB guardados).
        </Text>
      </View>
    );
  }

  // 3. Dispositivo actualmente sin conexión a internet
  if (!isOnline) {
    const isCovered = Boolean(region?.isComplete);
    return (
      <View
        style={[
          styles.pill,
          {
            backgroundColor: colors.surface,
            borderColor: isCovered ? colors.success : colors.accent,
          },
        ]}
      >
        <View
          style={[
            styles.dot,
            { backgroundColor: isCovered ? colors.success : colors.accent },
          ]}
        />
        <Text style={[styles.pillText, { color: colors.textPrimary }]}>
          {isCovered
            ? `Sin conexión • Mapa offline activo (${region?.radiusKm ?? 500} km)`
            : 'Sin conexión • GPS + Geoide global activo'}
        </Text>
      </View>
    );
  }

  // 4. Pausado esperando Wi-Fi
  if (region?.status === 'paused_wifi') {
    return (
      <View
        style={[
          styles.pill,
          { backgroundColor: colors.surface, borderColor: colors.surfaceBorder },
        ]}
      >
        <View style={[styles.dot, { backgroundColor: colors.warning }]} />
        <Text style={[styles.pillText, { color: colors.textSecondary }]}>
          Descarga offline pausada (esperando Wi-Fi)
        </Text>
      </View>
    );
  }

  // 5. Estado listo permanente (pill compacto y discreto)
  if (region?.isComplete) {
    return (
      <View
        style={[
          styles.pill,
          { backgroundColor: colors.surface, borderColor: colors.surfaceBorder },
        ]}
      >
        <View style={[styles.dot, { backgroundColor: colors.success }]} />
        <Text style={[styles.pillText, { color: colors.textSecondary }]}>
          Listo para uso sin conexión ({region.radiusKm} km)
        </Text>
      </View>
    );
  }

  return null;
};

const styles = StyleSheet.create({
  card: {
    width: '100%',
    marginTop: 18,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  rowInline: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  title: {
    fontSize: 13,
    fontWeight: '700',
  },
  percentText: {
    fontSize: 13,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 12,
    lineHeight: 17,
    marginTop: 4,
  },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
    marginVertical: 4,
  },
  progressFill: {
    height: '100%',
    borderRadius: 3,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 14,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    marginRight: 8,
  },
  pillText: {
    fontSize: 12,
    fontWeight: '600',
  },
  closeText: {
    fontSize: 14,
    fontWeight: '700',
    paddingLeft: 8,
  },
});
