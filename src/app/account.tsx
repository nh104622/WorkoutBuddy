import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';

import { AppButton, AppCard, AppInput, AppPage, AppText, AppTopBar, ScreenTitle } from '../components/ui';
import { useAppTheme } from '../lib/app-theme';
import {
  getCachedAccount,
  isApiConfigured,
  signIn,
  signOut,
  signUp,
} from '../lib/api-client';
import { activateAccountStorageScope } from '../lib/storage';
import {
  getSyncStatus,
  handleAuthenticationChanged,
  initializeSyncService,
  subscribeToSyncStatus,
  syncNow,
  type SyncStatus,
} from '../lib/sync-service';

export default function AccountScreen() {
  const { t, theme } = useAppTheme();
  const { next } = useLocalSearchParams<{ next?: string }>();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [creatingAccount, setCreatingAccount] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(getSyncStatus());

  useEffect(() => {
    const unsubscribe = subscribeToSyncStatus(setSyncStatus);
    void initializeSyncService()
      .then(() => getCachedAccount())
      .then((account) => setUserEmail(account?.email ?? null))
      .catch((error: unknown) => {
        console.warn('Unable to load account status', error);
        setMessage(error instanceof Error ? error.message : t('validation.saveFailed'));
      });
    return unsubscribe;
  }, [t]);

  const handleAuthentication = async () => {
    if (!isApiConfigured) {
      setMessage(t('account.apiMissing'));
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      const account = creatingAccount
        ? await signUp(email.trim(), password)
        : await signIn(email.trim(), password);
      await activateAccountStorageScope(account.id);
      setUserEmail(account.email);
      await handleAuthenticationChanged();
      if (next === 'welcome') {
        router.dismissTo({ pathname: '/welcome', params: { step: '1' } });
      } else {
        router.replace('/');
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : t('validation.saveFailed'));
    } finally {
      setBusy(false);
    }
  };

  const handleSync = async () => {
    setBusy(true);
    setMessage('');
    try {
      await syncNow();
      if (getSyncStatus().state !== 'synced') {
        throw new Error(getSyncStatus().error ?? t('account.offline'));
      }
      setMessage(t('account.syncSuccess'));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : t('validation.saveFailed'));
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    setBusy(true);
    setMessage('');
    try {
      const revoked = await signOut();
      setUserEmail(null);
      await handleAuthenticationChanged();
      setMessage(revoked ? t('account.signedOut') : t('account.signOutWarning'));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : t('validation.saveFailed'));
    } finally {
      setBusy(false);
    }
  };

  const statusText = (() => {
    switch (syncStatus.state) {
      case 'starting':
        return t('account.checking');
      case 'offline-only':
        return t('account.apiMissing');
      case 'signed-out':
        return t('account.offline');
      case 'syncing':
        return t('account.syncing');
      case 'synced':
        return syncStatus.lastSyncedAt
          ? t('account.lastSynced', { date: new Date(syncStatus.lastSyncedAt).toLocaleString() })
          : t('account.syncSuccess');
      case 'error':
        return t('account.syncError', { message: syncStatus.error ?? '' });
    }
  })();

  return (
    <AppPage keyboard>
      <AppTopBar showProfile={false} showBack />
      <ScreenTitle title={t('account.title')} subtitle={t('account.subtitle')} />
      {!isApiConfigured ? (
        <AppCard>
          <AppText>{t('account.apiMissing')}</AppText>
        </AppCard>
      ) : userEmail ? (
        <AppCard>
          <AppText>{t('account.signedIn')}</AppText>
          <AppText style={{ fontSize: 18, fontWeight: '700' }}>{userEmail}</AppText>
          <AppText>{statusText}</AppText>
          <AppButton label={busy ? t('account.working') : t('account.sync')} onPress={() => void handleSync()} disabled={busy} />
          <AppButton label={t('account.signOut')} variant="secondary" onPress={() => void handleSignOut()} disabled={busy} />
        </AppCard>
      ) : (
        <AppCard>
          <AppInput
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            placeholder={t('account.email')}
          />
          <AppInput
            value={password}
            onChangeText={setPassword}
            autoCapitalize="none"
            autoComplete={creatingAccount ? 'new-password' : 'password'}
            secureTextEntry
            placeholder={t('account.password')}
          />
          <AppButton
            label={busy ? t('account.working') : creatingAccount ? t('account.create') : t('account.signIn')}
            onPress={() => void handleAuthentication()}
            disabled={busy}
          />
          <AppButton
            label={creatingAccount ? t('account.toggleSignIn') : t('account.toggleCreate')}
            variant="quiet"
            onPress={() => {
              setCreatingAccount((value) => !value);
              setMessage('');
            }}
          />
          <AppText>{statusText}</AppText>
        </AppCard>
      )}
      {message ? <AppText style={{ color: theme.danger }} accessibilityRole="alert">{message}</AppText> : null}
    </AppPage>
  );
}
