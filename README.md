# Tossy

Clean your photo library by swiping: right to keep, left to toss. Hebrew and English.

### [Download Tossy for Android](https://github.com/yaad6658-wq/yaads-gallery-cleaning-project-/releases/latest/download/Tossy.apk)

1. Open the link on your Android phone (Android 11 or newer) and download the file.
2. Open the file. If Android asks, allow installing from this app. It may warn about an unknown developer, because Tossy isn't in the Play Store.
3. Open Tossy and choose **Allow all** when it asks for your photos.

Nothing is removed until you review it and approve Android's own prompt. Tossed photos wait in the trash for 30 days.
The app has no internet permission, so your photos can't leave your phone.

<div dir="rtl">

### [להורדת Tossy לאנדרואיד](https://github.com/yaad6658-wq/yaads-gallery-cleaning-project-/releases/latest/download/Tossy.apk)

1. פותחים את הקישור בטלפון אנדרואיד (גרסה 11 ומעלה) ומורידים את הקובץ.
2. פותחים את הקובץ. אם אנדרואיד מבקש, מאשרים התקנה מהאפליקציה הזו. ייתכן שתופיע אזהרה על מפתח לא מוכר, כי Tossy לא נמצאת בחנות Play.
3. פותחים את Tossy ובוחרים **לאשר הכול** כשהיא מבקשת גישה לתמונות.

שום דבר לא נמחק בלי מעבר אחרון ואישור. מה שמעיפים מחכה בפח 30 יום. לאפליקציה אין גישה לאינטרנט, ולכן התמונות לא יוצאות מהטלפון.

</div>

## For developers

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
