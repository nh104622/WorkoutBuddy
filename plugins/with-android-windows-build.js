const { withAppBuildGradle } = require('expo/config-plugins');

const marker = 'CMAKE_OBJECT_PATH_MAX=240';

module.exports = function withAndroidWindowsBuild(config) {
  return withAppBuildGradle(config, (result) => {
    if (result.modResults.language !== 'groovy') {
      throw new Error('Android Windows build configuration requires a Groovy app/build.gradle.');
    }

    const contents = result.modResults.contents;
    if (contents.includes(marker)) {
      return result;
    }

    const matches = [...contents.matchAll(/^\s{4}defaultConfig\s*\{/gm)];
    if (matches.length !== 1) {
      throw new Error('Could not locate a unique Android defaultConfig for the Windows build configuration.');
    }

    result.modResults.contents = contents.replace(matches[0][0], `${matches[0][0]}
        if (System.getProperty("os.name").toLowerCase().contains("windows")) {
            externalNativeBuild {
                cmake {
                    arguments "-D${marker}"
                }
            }
        }`);
    return result;
  });
};
