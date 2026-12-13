import React from 'react';
import { StyleSheet, View } from 'react-native';
import { BannerAd, BannerAdSize, TestIds } from 'react-native-google-mobile-ads';
import { useAppTheme } from '../../../../core/theme/use-app-theme';
import { getAdMobBannerUnitId } from '../../infrastructure/admob.config';

const REQUEST_OPTIONS = {
  requestNonPersonalizedAdsOnly: true,
};

export const AdBanner: React.FC = React.memo(() => {
  const { colors } = useAppTheme();
  const [adLoaded, setAdLoaded] = React.useState(false);
  const isMountedRef = React.useRef(false);

  React.useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const adUnitId = __DEV__ ? TestIds.BANNER : getAdMobBannerUnitId();

  return (
    <View
      pointerEvents={adLoaded ? 'auto' : 'none'}
      style={[
        styles.container,
        adLoaded
          ? {
              backgroundColor: colors.surface,
              borderColor: colors.surfaceBorder,
              borderTopWidth: 1,
              paddingVertical: 10,
            }
          : styles.unloadedContainer,
      ]}
    >
      <BannerAd
        unitId={adUnitId}
        size={BannerAdSize.BANNER}
        requestOptions={REQUEST_OPTIONS}
        onAdLoaded={() => {
          if (isMountedRef.current) {
            setAdLoaded(true);
          }
        }}
        onAdFailedToLoad={(error) => {
          if (__DEV__) {
            console.warn('[AdMob Banner] No disponible:', error.message);
          }
          if (isMountedRef.current) {
            setAdLoaded(false);
          }
        }}
      />
    </View>
  );
});

AdBanner.displayName = 'AdBanner';

const styles = StyleSheet.create({
  container: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'absolute',
    bottom: 0,
  },
  unloadedContainer: {
    backgroundColor: 'transparent',
    borderTopWidth: 0,
    paddingVertical: 0,
  },
});
