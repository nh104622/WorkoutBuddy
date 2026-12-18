import { useLocales } from 'expo-localization';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useColorScheme as useSystemColorScheme } from 'react-native';

import {
  getAppSettings,
  saveAppSettings,
  type AppSettings,
  type LanguageMode,
  type ThemeMode,
} from './app-settings';
import { translate, type TranslationKey, type TranslationLanguage } from './app-messages';

const palettes = {
  light: {
    background: '#F5F7FB',
    surface: '#FFFFFF',
    surfaceMuted: '#EEF1F5',
    text: '#18212F',
    textSecondary: '#697586',
    border: '#E1E6ED',
    accent: '#3767D6',
    accentSoft: '#E6EEFF',
    onAccent: '#FFFFFF',
    danger: '#C2413A',
    tabBar: '#FFFFFF',
  },
  dark: {
    background: '#111722',
    surface: '#1B2431',
    surfaceMuted: '#263142',
    text: '#F3F6FA',
    textSecondary: '#A7B1C0',
    border: '#303B4B',
    accent: '#91AEFF',
    accentSoft: '#26385D',
    onAccent: '#101A2F',
    danger: '#FF9B92',
    tabBar: '#18212D',
  },
} as const;

type AppTheme = (typeof palettes)[keyof typeof palettes];

type AppThemeContextValue = {
  ready: boolean;
  onboardingComplete: boolean;
  themeMode: ThemeMode;
  languageMode: LanguageMode;
  language: TranslationLanguage;
  theme: AppTheme;
  setThemeMode: (mode: ThemeMode) => Promise<void>;
  setLanguageMode: (mode: LanguageMode) => Promise<void>;
  completeOnboarding: () => Promise<void>;
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;
};

const AppThemeContext = createContext<AppThemeContextValue | null>(null);

export function AppThemeProvider({ children }: React.PropsWithChildren) {
  const systemColorScheme = useSystemColorScheme();
  const locales = useLocales();
  const deviceLanguage = locales[0]?.languageCode;
  const [settings, setSettings] = useState<AppSettings>({
    themeMode: 'system',
    languageMode: 'system',
    onboardingComplete: false,
  });
  const settingsRef = useRef(settings);
  const [ready, setReady] = useState(false);
  const language: TranslationLanguage = settings.languageMode === 'system'
    ? deviceLanguage?.toLowerCase().startsWith('es') ? 'es' : 'en'
    : settings.languageMode;
  const t = useCallback(
    (key: TranslationKey, params?: Record<string, string | number>) => translate(language, key, params),
    [language],
  );

  useEffect(() => {
    void getAppSettings()
      .then((loaded) => {
        settingsRef.current = loaded;
        setSettings(loaded);
      })
      .catch((error: unknown) => {
        console.warn('Unable to load WorkoutBuddy preferences', error);
      })
      .finally(() => setReady(true));
  }, []);

  const updateSettings = useCallback(async (patch: Partial<AppSettings>) => {
    const next = { ...settingsRef.current, ...patch };
    settingsRef.current = next;
    await saveAppSettings(next);
    setSettings(next);
  }, []);

  const setThemeMode = useCallback(
    (themeMode: ThemeMode) => updateSettings({ themeMode }),
    [updateSettings],
  );
  const setLanguageMode = useCallback(
    (languageMode: LanguageMode) => updateSettings({ languageMode }),
    [updateSettings],
  );
  const completeOnboarding = useCallback(
    () => updateSettings({ onboardingComplete: true }),
    [updateSettings],
  );

  const value = useMemo<AppThemeContextValue>(() => {
    const resolvedColorScheme = settings.themeMode === 'system'
      ? systemColorScheme === 'dark' ? 'dark' : 'light'
      : settings.themeMode;

    return {
      ready,
      onboardingComplete: settings.onboardingComplete,
      themeMode: settings.themeMode,
      languageMode: settings.languageMode,
      language,
      theme: palettes[resolvedColorScheme],
      setThemeMode,
      setLanguageMode,
      completeOnboarding,
      t,
    };
  }, [
    completeOnboarding,
    language,
    ready,
    setLanguageMode,
    setThemeMode,
    settings,
    systemColorScheme,
    t,
  ]);

  return <AppThemeContext.Provider value={value}>{children}</AppThemeContext.Provider>;
}

export function useAppTheme(): AppThemeContextValue {
  const context = useContext(AppThemeContext);
  if (!context) {
    throw new Error('useAppTheme must be used inside AppThemeProvider.');
  }
  return context;
}

export function localizeMuscleGroup(
  t: AppThemeContextValue['t'],
  day: string,
): string {
  const key = `day.${day}` as TranslationKey;
  return t(key);
}

export function localizeMealType(
  t: AppThemeContextValue['t'],
  mealType: string,
): string {
  const keys: Record<string, TranslationKey> = {
    Breakfast: 'meal.breakfast',
    Lunch: 'meal.lunch',
    Dinner: 'meal.dinner',
    Snack: 'meal.snack',
  };
  return keys[mealType] ? t(keys[mealType]) : mealType;
}
