import { router } from 'expo-router';
import { Text, View } from 'react-native';

import { AppButton, AppCard, AppPage, AppTopBar, ChoiceChip, ScreenTitle, SectionTitle } from '../components/ui';
import type { LanguageMode, ThemeMode } from '../lib/app-settings';
import { useAppTheme } from '../lib/app-theme';

export default function SettingsScreen() {
  const { theme, themeMode, languageMode, t, setThemeMode, setLanguageMode } = useAppTheme();
  const themeChoices: { value: ThemeMode; label: 'settings.system' | 'settings.light' | 'settings.dark' }[] = [
    { value: 'system', label: 'settings.system' },
    { value: 'light', label: 'settings.light' },
    { value: 'dark', label: 'settings.dark' },
  ];
  const languageChoices: { value: LanguageMode; label: 'settings.languageSystem' | 'settings.english' | 'settings.spanish' }[] = [
    { value: 'system', label: 'settings.languageSystem' },
    { value: 'en', label: 'settings.english' },
    { value: 'es', label: 'settings.spanish' },
  ];

  return (
    <AppPage>
      <AppTopBar showProfile={false} showBack />
      <ScreenTitle title={t('settings.title')} subtitle={t('settings.subtitle')} />

      <AppCard>
        <SectionTitle>{t('settings.appearance')}</SectionTitle>
        <Text style={{ color: theme.textSecondary }}>{t('settings.theme')}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {themeChoices.map((choice) => (
            <ChoiceChip
              key={choice.value}
              label={t(choice.label)}
              selected={themeMode === choice.value}
              onPress={() => void setThemeMode(choice.value)}
            />
          ))}
        </View>
        <Text style={{ color: theme.textSecondary, marginTop: 4 }}>{t('settings.language')}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {languageChoices.map((choice) => (
            <ChoiceChip
              key={choice.value}
              label={t(choice.label)}
              selected={languageMode === choice.value}
              onPress={() => void setLanguageMode(choice.value)}
            />
          ))}
        </View>
      </AppCard>

      <AppCard>
        <AppButton label={t('settings.profile')} icon="user-round" variant="secondary" onPress={() => router.push('/onboarding')} />
        <AppButton label={t('settings.routine')} icon="dumbbell" variant="secondary" onPress={() => router.push('/routine')} />
        <AppButton label={t('settings.account')} icon="cloud" variant="secondary" onPress={() => router.push('/account')} />
      </AppCard>

      <Text style={{ color: theme.textSecondary, fontSize: 13, lineHeight: 19 }}>{t('settings.about')}</Text>
    </AppPage>
  );
}
