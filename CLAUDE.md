# CLAUDE.md

## After changing the Android app, send the APK via Blip

After any change that affects the Android app, including `app.json`, `assets/`, `src/` (the editor UI is bundled into the app), `index.js` and `modules/`, build a release APK and send it to the user's phone with Blip, driven through `ardia computer`. Don't wait to be asked.

1. Build:

   ```sh
   export PATH="/opt/homebrew/opt/node@24/bin:/opt/homebrew/bin:$PATH"
   npm run bundle                                  # regenerates editor.generated.js from src/
   npx expo prebuild -p android --no-install       # only after app.json, icon or plugin changes
   cd android && NODE_ENV=production ./gradlew :app:assembleRelease -PreactNativeArchitectures=arm64-v8a
   ```

   Run Gradle in the background. It takes about 1.5 minutes from a cold start and seconds when it's incremental.

2. Copy `android/app/build/outputs/apk/release/app-release.apk` to the session scratchpad as `MyAudioCutter.apk`, so the file the user receives has a readable name.
3. Open the file with Blip: `ardia computer call launch_app '{"bundle_id":"net.blip.macos","urls":["<abs path>/MyAudioCutter.apk"],"session":"blip"}'`.
4. Use `list_windows` with Blip's pid to find the on-screen window titled `MyAudioCutter.apk`. Read it with `get_window_state`, saving a screenshot with `screenshot_out_file`.
5. Click the **Galaxy S22 Ultra** row, which is the first recipient. It has no accessibility handle, so click it by pixel through `run_steps`: put `session` on `run_steps` itself, not on the step, and pass the `capture_id` from the read. In the 962×688 screenshot, the row was at about (666, 137).
6. Confirm the window title changes to "Open Blip on Galaxy S22 Ultra to accept", then call `end_session`. Leave the Blip window open: closing it cancels the transfer.
   - An ended session label is refused afterwards. Use a new label, such as `blip-<n>`, for each send.
   - `get_window_state` output can contain raw control characters. Parse it with `json.loads(..., strict=False)`.
7. Tell the user to accept the transfer in Blip on the phone and install the APK.
