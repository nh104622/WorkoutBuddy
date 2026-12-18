import { describe, expect, it } from 'vitest';

import withAndroidWindowsBuild from './with-android-windows-build';

async function applyMod(contents, language = 'groovy') {
  const config = withAndroidWindowsBuild({});
  return config.mods.android.appBuildGradle({
    modRequest: {},
    modResults: { contents, language },
  });
}

describe('Windows Android build config', () => {
  it('adds the Windows-only CMake setting once', async () => {
    const first = await applyMod('android {\n    defaultConfig {\n    }\n}');
    const contents = first.modResults.contents;
    expect(contents).toContain('System.getProperty("os.name").toLowerCase().contains("windows")');
    expect(contents).toContain('arguments "-DCMAKE_OBJECT_PATH_MAX=240"');
    const second = await applyMod(contents);
    expect(second.modResults.contents).toBe(contents);
  });

  it('rejects unexpected Gradle formats', async () => {
    await expect(applyMod('android {}')).rejects.toThrow('unique Android defaultConfig');
    await expect(applyMod('android {}', 'kotlin')).rejects.toThrow('requires a Groovy');
  });
});
