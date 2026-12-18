import { useSyncExternalStore } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { AccountDeletionRecovery } from '../components/account-deletion-recovery';
import { DeviceEraseRecovery } from '../components/device-erase-recovery';
import { AppButton, AppCard, AppPage, AppText } from '../components/ui';
import { getDeletionState, initializeAccountDeletion, subscribeToDeletionState } from '../lib/account-deletion';
import { useAppTheme } from '../lib/app-theme';
import { getDeviceEraseState, initializeDeviceErase, subscribeToDeviceEraseState } from '../lib/device-erase';

export default function MaintenanceScreen() {
  const { t, theme, ready } = useAppTheme();
  const deletion = useSyncExternalStore(subscribeToDeletionState, getDeletionState, getDeletionState);
  const deviceErase = useSyncExternalStore(subscribeToDeviceEraseState, getDeviceEraseState, getDeviceEraseState);

  if (ready && ((deletion.error && !deletion.ready) || (deviceErase.error && !deviceErase.ready))) {
    return (
      <AppPage>
        <AppCard>
          <AppText accessibilityRole="alert">{t('account.deletionInitError')} {deletion.error ?? deviceErase.error}</AppText>
          <AppButton label={t('account.retry')} onPress={() => {
            if (!deletion.ready) void initializeAccountDeletion().catch(() => undefined);
            if (!deviceErase.ready) void initializeDeviceErase().catch(() => undefined);
          }} />
        </AppCard>
      </AppPage>
    );
  }
  if (ready && deletion.pending) return <AccountDeletionRecovery state={deletion} />;
  if (ready && deviceErase.pending) return <DeviceEraseRecovery state={deviceErase} />;
  return (
    <View style={[styles.loading, { backgroundColor: theme.background }]}>
      <ActivityIndicator size="large" color={theme.accent} />
    </View>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
