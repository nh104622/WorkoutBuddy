import { router, Stack, usePathname } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';

import {
  getDeletionState,
  initializeAccountDeletion,
  subscribeToDeletionState,
} from '../lib/account-deletion';
import { getDeviceEraseState, initializeDeviceErase, subscribeToDeviceEraseState } from '../lib/device-erase';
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
  const [deletion, setDeletion] = useState(getDeletionState());
  const [deviceErase, setDeviceErase] = useState(getDeviceEraseState());
  const initializationStarted = useRef(false);
  const [appReady, setAppReady] = useState(false);
  const [hasExistingData, setHasExistingData] = useState(false);
  const pathname = usePathname();
  const needsWelcome = appReady && !onboardingComplete && !hasExistingData;
  const isOnWelcomeScreen = pathname.startsWith('/welcome') || pathname.startsWith('/account');
  const available = settingsReady && deletion.ready && deviceErase.ready && appReady
    && !deletion.pending && !deviceErase.pending;

  useEffect(() => {
    const unsubscribe = subscribeToDeletionState(setDeletion);
    const unsubscribeErase = subscribeToDeviceEraseState(setDeviceErase);
    void initializeAccountDeletion().catch(() => undefined);
    void initializeDeviceErase().catch(() => undefined);
    return () => { unsubscribe(); unsubscribeErase(); };
  }, []);

  useEffect(() => {
    if (!settingsReady || !deletion.ready || !deviceErase.ready || deletion.pending || deviceErase.pending || initializationStarted.current) {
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
  }, [completeOnboarding, deletion.pending, deletion.ready, deviceErase.pending, deviceErase.ready, onboardingComplete, settingsReady]);

  useEffect(() => {
    if (available && needsWelcome && !isOnWelcomeScreen) {
      router.replace('/welcome');
    }
  }, [available, isOnWelcomeScreen, needsWelcome]);

  return (
    <>
      <StatusBar style={theme.text === '#F3F6FA' ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Protected guard={available} redirectTo="maintenance">
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="account" />
          <Stack.Screen name="exercises" />
          <Stack.Screen name="log-meal" />
          <Stack.Screen name="log-workout" />
          <Stack.Screen name="measurements" />
          <Stack.Screen name="onboarding" />
          <Stack.Screen name="routine" />
          <Stack.Screen name="settings" />
          <Stack.Screen name="weight" />
          <Stack.Screen name="welcome" />
        </Stack.Protected>
        <Stack.Protected guard={!available} redirectTo="(tabs)">
          <Stack.Screen name="maintenance" />
        </Stack.Protected>
      </Stack>
      {available && needsWelcome && !isOnWelcomeScreen ? (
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
