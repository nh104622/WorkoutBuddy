import { useState } from 'react';
import { Alert } from 'react-native';

import { getDeletionState, leavePendingAccountDeletion, retryAccountDeletion, type DeletionState } from '../lib/account-deletion';
import { useAppTheme } from '../lib/app-theme';
import { AppButton, AppCard, AppInput, AppPage, AppText, ScreenTitle } from './ui';

export function AccountDeletionRecovery({ state }: { state: DeletionState }) {
  const { t, theme } = useAppTheme();
  const [password, setPassword] = useState('');
  return (
    <AppPage keyboard>
      <ScreenTitle title={t('account.deletionPending')} subtitle={t('account.deletionPendingDescription')} />
      <AppCard>
        <AppText>{state.pending?.account.email}</AppText>
        {!state.pending?.confirmed ? (
          <AppInput
            value={password}
            onChangeText={setPassword}
            autoCapitalize="none"
            autoComplete="password"
            secureTextEntry
            placeholder={t('account.password')}
          />
        ) : null}
        <AppButton
          label={state.busy ? t('account.working') : t('account.deletionRetry')}
          disabled={state.busy}
          onPress={() => {
            if (!getDeletionState().busy) void retryAccountDeletion(password).catch(() => undefined);
          }}
        />
        {!state.pending?.confirmed ? (
          <AppButton
            label={t('account.deletionLeave')}
            variant="quiet"
            disabled={state.busy}
            onPress={() => Alert.alert(t('account.deletionLeave'), t('account.deletionLeaveWarning'), [
              { text: t('common.cancel'), style: 'cancel' },
              { text: t('account.deletionLeaveConfirm'), onPress: () => void leavePendingAccountDeletion().catch(() => undefined) },
            ])}
          />
        ) : null}
        {state.error ? <AppText style={{ color: theme.danger }} accessibilityRole="alert">{state.error}</AppText> : null}
      </AppCard>
    </AppPage>
  );
}
