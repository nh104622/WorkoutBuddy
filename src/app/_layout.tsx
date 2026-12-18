import { router, Stack, usePathname } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';

import { AppThemeProvider, useAppTheme } from '../lib/app-theme';
import { hasExistingFitnessData } from '../lib/app-settings';
import { initializeSyncService } from '../lib/sync-service';

export default function RootLayout() {
  return (
    <AppThemeProvider>
      <AppNavigator />
    </AppThemeProvider>
  );
}

function AppNavigator() {
  const {
    ready: settingsReady,
    onboardingComplete,
    theme,
    completeOnboarding,
  } = useAppTheme();
  const initializationStarted = useRef(false);
  const [appReady, setAppReady] = useState(false);
  const [hasExistingData, setHasExistingData] = useState(false);
  const pathname = usePathname();
  const needsWelcome = appReady && !onboardingComplete && !hasExistingData;
  const isOnWelcomeScreen = pathname.startsWith('/welcome') || pathname.startsWith('/account');

  useEffect(() => {
    if (!settingsReady || initializationStarted.current) {
      return;
    }
    initializationStarted.current = true;
    void initializeSyncService()
      .catch((error: unknown) => {
        console.warn('Unable to initialize local account storage', error);
      })
      .then(async () => {
        const hasData = await hasExistingFitnessData();
        setHasExistingData(hasData);
        if (hasData && !onboardingComplete) {
          await completeOnboarding();
        }
      })
      .catch((error: unknown) => {
        console.warn('Unable to check Workout Buddy setup status', error);
      })
      .finally(() => setAppReady(true));
  }, [completeOnboarding, onboardingComplete, settingsReady]);

  useEffect(() => {
    if (needsWelcome && !isOnWelcomeScreen) {
      router.replace('/welcome');
    }
  }, [isOnWelcomeScreen, needsWelcome]);

  return (
    <>
      <StatusBar style={theme.text === '#F3F6FA' ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false }} />
      {!settingsReady || !appReady || (needsWelcome && !isOnWelcomeScreen) ? (
        <View style={[styles.loading, { backgroundColor: theme.background }]}>
          <ActivityIndicator size="large" color={theme.accent} />
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  loading: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
