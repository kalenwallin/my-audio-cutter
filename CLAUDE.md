# CLAUDE.md

## After changing the Android app, send the APK to the phone

After any change that affects the Android app, including `app.json`, `assets/`, `src/` (the editor UI is bundled into the app), `index.js` and `modules/`, build a release APK and send it to the user's phone with `mysend`. Don't wait to be asked.

1. Build:

   ```sh
   export PATH="/opt/homebrew/opt/node@24/bin:/opt/homebrew/bin:$PATH"
   npm run bundle                                  # regenerates editor.generated.js from src/
   npx expo prebuild -p android --no-install       # only after app.json, icon or plugin changes
   cd android && NODE_ENV=production ./gradlew :app:assembleRelease -PreactNativeArchitectures=arm64-v8a
   ```

   Run Gradle in the background. It takes about 1.5 minutes from a cold start and seconds when it's incremental.

2. Copy `android/app/build/outputs/apk/release/app-release.apk` to the session scratchpad as `MyAudioCutter.apk`, so the file the user receives has a readable name.
3. Send it: `mysend <abs path>/MyAudioCutter.apk --to s22`. It returns once the phone has saved the file.
4. Tell the user to install the APK on the phone.
