# MyAudioCutter

A local audio editor for Android (Expo) and Mac (TanStack Start). Both use the same waveform, Web Audio preview and FFmpeg edit instructions. The Android app bundles its editor and runs offline. The Mac server listens only on [127.0.0.1:3017](http://127.0.0.1:3017).

## Edit a track

1. Open a file. Drag the green handles to trim it, type seconds or minutes and seconds, or use the quarter-second controls.
2. Choose **Cut out**, adjust the orange range and tap **Cut**. Select another kept block to repeat. To divide a block without deleting audio, tap the waveform inside it and choose **Split**.
3. Select a kept block to set its fade-in and fade-out in seconds. The fade controls accept decimals. Durations are limited to the length of the block.
4. Play follows the original timeline, skipping gaps and stopping at the final edge. Use Restart to return to the first kept sample. The total shows the edited duration.
5. Choose **Save audio**. Save a copy or match the original format and confirm replacement. Replacement is destructive. Keep a backup of important recordings.

Exports re-encode audio. MP3 and M4A target 320 kbps. FLAC, WAV, AAC, Ogg Vorbis and Opus are also available, subject to installed codecs and browser or Android WebView decoding support. Artwork, chapters and some tags may be lost. The editor decodes the track in memory and is intended for songs, with up to 100 kept blocks. Android accepts files up to 100 MB. Android document providers can refuse writes. Use Save as new in that case.

## Run locally on a Mac

Install Node 24, FFmpeg and Android platform tools. With Homebrew, use `brew install ffmpeg` and `brew install --cask android-platform-tools` if needed.

```sh
npm ci
npm run build
npm start
```

Open [MyAudioCutter](http://127.0.0.1:3017) in Chrome or Edge to edit Mac files in place. Browsers without the File System Access API can import files and download copies. After setup, double-click **Start Audio Cutter.command** to start and open the app. For development, use `npm run dev` instead. Run `npm test` with FFmpeg installed to test edits and rendered audio samples. With the server running and Chrome installed, run `node scripts/check-web-draft.mjs` to test draft recovery in a temporary browser profile.

The web editor stores one draft and a copy of the audio in this browser. Refreshing the page restores the edit, including undo and redo. Opening another track replaces the draft. Replacing the original or clearing site data removes it. Phone edits can reopen from the browser copy, but saving back to the phone requires the same server session and a connected phone.

### Edit a connected Android phone

On a Galaxy S22 Ultra, open Settings → About phone → Software information and tap Build number seven times to enable Developer options. Only authorize a trusted Mac.

- **USB** — Enable USB debugging in Developer options, connect with a data cable, unlock the phone and approve the Mac. Ordinary USB file transfer alone is insufficient.
- **Wi-Fi** — On the same trusted Wi-Fi network, turn on Wireless debugging. Select Pair device with pairing code. Run `adb pair PHONE_IP:PAIRING_PORT` on the Mac and enter the code when prompted. If needed, run `adb connect PHONE_IP:CONNECTION_PORT` using the address on the main Wireless debugging screen. The ports usually differ and can change. See [Android's wireless debugging guide](https://developer.android.com/tools/adb#wireless-android11-command-line).
- **Tailscale** — Experimental. After pairing locally, a direct `adb connect PHONE_TAILSCALE_IP:CONNECTION_PORT` may work if Android accepts connections on that interface, Wi-Fi debugging stays active and tailnet access rules permit it. This has not been verified on the S22 Ultra. The app does not enable any network listener on the phone. Avoid exposing ADB to the internet.

Confirm the phone appears as `device` in `adb devices`, then choose **Browse phone**. The Mac reads shared Music, Download, Recordings, Podcasts and Ringtones folders recursively. Copies get a “ (cut)” suffix in the same folder. Rename any previous copy before creating another. The bridge checks the source digest, stages and verifies the new file, moves it into place and requests a media rescan. Turn off debugging when finished. The web server can stay on loopback for both USB and wireless use.

## Android build

Install Android Studio with its SDK, Java runtime and NDK, plus `brew install patchelf`. Set ANDROID_HOME and JAVA_HOME, then run the following after installing npm dependencies.

```sh
npm run bundle
npx expo prebuild -p android --no-install
cd android
NODE_ENV=production ./gradlew :app:assembleRelease -PreactNativeArchitectures=arm64-v8a
```

The local APK is under `android/app/build/outputs/apk/release/`. Expo's generated project uses a development signing key by default. Configure your own signing before distribution. For development use `npm run android`. Regenerate the embedded editor with `npm run bundle` after changing its UI. Expo Go lacks the native modules required here.

The Expo app hosts bundled React UI in a WebView. A local Kotlin module uses Android's system file picker, checks for external changes and verifies writes. Android document writes cannot guarantee atomic replacement across providers. The app attempts to restore the cached original on a failed write. Clear app cache to remove cached audio. The app saves the open edit as a draft and restores it when you return, even after Android closes the app. Opening another file or replacing the original discards the draft. If the cache was cleared, the app reads the original document again. The encoder uses [FFmpeg Kit Next via @wekor](https://github.com/wekor/ffmpeg-kit-react-native) with the audio package. The config plugin adds the missing libc++ dependency to libavcodec during Android builds.
