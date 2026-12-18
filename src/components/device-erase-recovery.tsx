import { retryDeviceErase, type DeviceEraseState } from '../lib/device-erase';
import { useAppTheme } from '../lib/app-theme';
import { AppButton, AppCard, AppPage, AppText, ScreenTitle } from './ui';

export function DeviceEraseRecovery({ state }: { state: DeviceEraseState }) {
  const { t, theme } = useAppTheme();
  return (
    <AppPage>
      <ScreenTitle title={t('account.erasePending')} subtitle={t('account.erasePendingDescription')} />
      <AppCard>
        <AppButton
          label={state.busy ? t('account.working') : t('account.retry')}
          disabled={state.busy}
          onPress={() => void retryDeviceErase().catch(() => undefined)}
        />
        {state.error ? <AppText style={{ color: theme.danger }} accessibilityRole="alert">{state.error}</AppText> : null}
      </AppCard>
    </AppPage>
  );
}
