# Tossy

Swipe right to keep, left to toss. Android 11 and newer; Hebrew and English.

- `App.tsx` – screens and the toss, restore and delete flows
- `src/logic.ts` – all rules, tested by `npm test`
- `src/library.ts` – access to the phone's photos (`library.web.ts` is a fake library for browser testing: `npx expo start --web`)
- `modules/photo-box` – native Android part: lists media and opens Android's trash, restore and delete dialogs

Tossed items go to Android's own 30-day trash. The app has no internet permission.

## Release build

    npx expo prebuild -p android
    cd android && ./gradlew :app:assembleRelease -PreactNativeArchitectures=arm64-v8a,armeabi-v7a

Then sign with `apksigner` and `tossy-release.jks`. Raise `versionCode` in `app.json` for every update. An update signed
with a different key will not install over the old one.

## iPhone

Not supported yet: it needs an iOS version of `src/library.ts` and an Apple Developer account.
