import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, View } from 'react-native';

import { AppButton, AppCard, AppInput, AppPage, AppText, AppTopBar, ChoiceChip, ScreenTitle } from '../components/ui';
import { beginAccountDeletion } from '../lib/account-deletion';
import { beginDeviceErase } from '../lib/device-erase';
import { useAppTheme } from '../lib/app-theme';
import {
  ApiError,
  NetworkError,
  getCachedAccount,
  isApiConfigured,
  requestAccountEmail,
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
  const knownAccountEmail = useRef<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [removeLocal, setRemoveLocal] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(getSyncStatus());

  useEffect(() => {
    const unsubscribe = subscribeToSyncStatus((status) => {
      setSyncStatus(status);
      if (status.state === 'signed-out' && knownAccountEmail.current) {
        setEmail(knownAccountEmail.current);
        knownAccountEmail.current = null;
        setUserEmail(null);
        setCreatingAccount(false);
        setMessage(t('account.sessionExpired'));
      }
    });
    void initializeSyncService()
      .then(() => getCachedAccount())
      .then((account) => {
        knownAccountEmail.current = account?.email ?? null;
        setUserEmail(knownAccountEmail.current);
      })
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
      if (creatingAccount) {
        await signUp(email.trim(), password);
        setCreatingAccount(false);
        setPassword('');
        setMessage(t('account.verifySent'));
        return;
      }
      const account = await signIn(email.trim(), password);
      await activateAccountStorageScope(account.id);
      knownAccountEmail.current = account.email;
      setUserEmail(account.email);
      await handleAuthenticationChanged();
      if (next === 'welcome') {
        router.dismissTo({ pathname: '/welcome', params: { step: '1' } });
      } else {
        router.replace('/');
      }
    } catch (error) {
      if (creatingAccount && (error instanceof NetworkError || (error instanceof ApiError && error.status >= 500))) {
        setCreatingAccount(false);
        setMessage(t('account.registrationUncertain'));
      } else {
        setMessage(error instanceof ApiError && error.status === 401
          ? t('account.signInFailed')
          : error instanceof Error ? error.message : t('validation.saveFailed'));
      }
    } finally {
      setBusy(false);
    }
  };

  const handleEmailRequest = async (purpose: 'verify' | 'reset') => {
    if (!email.trim()) {
      setMessage(t('account.enterEmail'));
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      await requestAccountEmail(email.trim(), purpose);
      setMessage(t('account.emailSent'));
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
      knownAccountEmail.current = null;
      setUserEmail(null);
      await handleAuthenticationChanged();
      setMessage(revoked ? t('account.signedOut') : t('account.signOutWarning'));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : t('validation.saveFailed'));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = () => {
    Alert.alert(t('account.deleteConfirm'), t(removeLocal ? 'account.deleteConfirmLocal' : 'account.deleteConfirmKeep'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('account.delete'),
        style: 'destructive',
        onPress: () => {
          setBusy(true);
          setMessage('');
          void (async () => {
            try {
              const account = await getCachedAccount();
              if (!account || account.email !== userEmail) throw new Error(t('account.offline'));
              await beginAccountDeletion(account, deletePassword, removeLocal);
              knownAccountEmail.current = null;
              setUserEmail(null);
              setDeletePassword('');
              setDeleteOpen(false);
            } catch (error) {
              setMessage(error instanceof Error ? error.message : t('validation.saveFailed'));
            } finally {
              setBusy(false);
            }
          })();
        },
      },
    ]);
  };

  const handleDeviceErase = () => {
    Alert.alert(t('account.eraseDevice'), t('account.eraseDeviceWarning'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('account.eraseDeviceConfirm'),
        style: 'destructive',
        onPress: () => {
          setBusy(true);
          setMessage('');
          void beginDeviceErase()
            .catch((error: unknown) => setMessage(error instanceof Error ? error.message : t('validation.saveFailed')))
            .finally(() => setBusy(false));
        },
      },
    ]);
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
          <AppButton label={t('account.delete')} variant="quiet" onPress={() => setDeleteOpen((value) => !value)} disabled={busy} />
          {deleteOpen ? (
            <>
              <AppText>{t('account.deleteDescription')}</AppText>
              <AppText>{t('account.deleteLocalChoice')}</AppText>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                <ChoiceChip label={t('account.keepLocal')} selected={!removeLocal} onPress={() => setRemoveLocal(false)} />
                <ChoiceChip label={t('account.removeLocal')} selected={removeLocal} onPress={() => setRemoveLocal(true)} />
              </View>
              <AppInput
                value={deletePassword}
                onChangeText={setDeletePassword}
                autoCapitalize="none"
                autoComplete="password"
                secureTextEntry
                placeholder={t('account.password')}
              />
              <AppButton label={t('account.delete')} onPress={handleDelete} disabled={busy || !deletePassword} />
            </>
          ) : null}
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
          {!creatingAccount ? (
            <>
              <AppButton label={t('account.forgotPassword')} variant="quiet" onPress={() => void handleEmailRequest('reset')} disabled={busy} />
              <AppButton label={t('account.resendVerification')} variant="quiet" onPress={() => void handleEmailRequest('verify')} disabled={busy} />
            </>
          ) : null}
          <AppText>{statusText}</AppText>
        </AppCard>
      )}
      <AppButton label={t('account.eraseDevice')} variant="quiet" onPress={handleDeviceErase} disabled={busy} />
      {message ? <AppText style={{ color: theme.danger }} accessibilityRole="alert">{message}</AppText> : null}
    </AppPage>
  );
}
