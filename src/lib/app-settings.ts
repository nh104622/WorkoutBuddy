import AsyncStorage from '@react-native-async-storage/async-storage';

export type ThemeMode = 'system' | 'light' | 'dark';
export type LanguageMode = 'system' | 'en' | 'es';

export type AppSettings = {
  themeMode: ThemeMode;
  languageMode: LanguageMode;
  onboardingComplete: boolean;
};

const STORAGE_KEY = 'workoutbuddy.app-settings';
const DEFAULT_SETTINGS: AppSettings = {
  themeMode: 'system',
  languageMode: 'system',
  onboardingComplete: false,
};

const FITNESS_DATA_KEYS = [
  'fitflow.workout-sessions',
  'fitflow.weight-entries',
  'fitflow.body-measurements',
  'fitflow.food-entries',
  'fitflow.nutrition-profile',
  'fitflow.routine',
  'fitflow.workout-targets',
] as const;

function isAppSettings(value: unknown): value is Partial<AppSettings> {
  return typeof value === 'object' && value !== null;
}

export async function getAppSettings(): Promise<AppSettings> {
  const serialized = await AsyncStorage.getItem(STORAGE_KEY);
  if (!serialized) {
    return DEFAULT_SETTINGS;
  }

  try {
    const parsed: unknown = JSON.parse(serialized);
    if (!isAppSettings(parsed)) {
      throw new Error('Stored app settings are invalid.');
    }

    return {
      themeMode: parsed.themeMode === 'light' || parsed.themeMode === 'dark'
        ? parsed.themeMode
        : 'system',
      languageMode: parsed.languageMode === 'en' || parsed.languageMode === 'es'
        ? parsed.languageMode
        : 'system',
      onboardingComplete: parsed.onboardingComplete === true,
    };
  } catch (error) {
    console.warn('Unable to read WorkoutBuddy app settings', error);
    return DEFAULT_SETTINGS;
  }
}

export async function saveAppSettings(settings: AppSettings): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
}

export async function hasExistingFitnessData(): Promise<boolean> {
  const activeAccountId = await AsyncStorage.getItem('fitflow.active-account');
  const keys = FITNESS_DATA_KEYS.flatMap((key) => [
    key,
    ...(activeAccountId ? [`${key}.account.${activeAccountId}`] : []),
  ]);
  const values = await AsyncStorage.multiGet(keys);
  return values.some(([, value]) => value !== null);
}
