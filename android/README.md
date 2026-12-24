# Hidden Alpha untuk Android

Aplikasi ini membuka https://www.hiddenalpha.app layar penuh (Trusted Web Activity). Isi aplikasi selalu
sama dengan website, jadi perubahan website tidak butuh APK baru. APK baru hanya perlu kalau ikon, nama,
splash atau pengaturan di folder ini berubah.

- `SplashActivity` memutar film pembuka (`assets/splash.html`) sambil menyiapkan browser.
  Setelah film selesai, activity yang sama membuka website.
- `HiddenAlphaApp` menyimpan laporan kalau aplikasi crash; laporan ditawarkan untuk dikirim saat dibuka lagi.
- Film pembuka ada di `lib/splash/film.ts`, dipakai juga oleh website. Setelah mengubahnya, jalankan
  `scripts/build-android-splash.sh`.

## Rilis versi baru
1. Naikkan `versionCode` dan `versionName` di `app/build.gradle`, dan versi di `lib/android-app.ts`.
2. Push. GitHub Actions membuat APK tanpa tanda tangan di branch `android-unsigned-build`
   (atau jalankan `scripts/build-android.sh` di Mac).
3. Tanda tangani dengan kunci rilis, lalu simpan sebagai `public/downloads/hiddenalpha.apk`:

       apksigner sign --ks hiddenalpha-release.jks --out hiddenalpha.apk hiddenalpha-unsigned.apk

**Kunci `hiddenalpha-release.jks` tidak boleh masuk repo ini** (repo-nya publik). Kalau kunci hilang,
pengguna lama tidak bisa update dan harus pasang ulang. Sidik jari kunci ada di
`public/.well-known/assetlinks.json`; kalau tidak cocok, aplikasi menampilkan bar alamat browser.
