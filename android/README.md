# Hidden Alpha untuk Android

Aplikasi ini membuka https://www.hiddenalpha.app layar penuh (Trusted Web Activity). Isi aplikasi selalu
sama dengan website, jadi perubahan website tidak butuh APK baru. APK baru hanya perlu kalau ikon, nama,
splash atau pengaturan di folder ini berubah.

- `SplashActivity` memutar video pembuka (`res/raw/splash_video.mp4`, dari aplikasi 1.0.3), lalu membuka
  website. Notifikasi push muncul sebagai notifikasi aplikasi ini.
- `HiddenAlphaApp` menyimpan laporan kalau aplikasi crash. Setelah crash, aplikasi memakai web view bawaan
  (mode cadangan, tanpa notifikasi push) dan menawarkan mengirim laporan.
- Ikon di `res/mipmap-*` berasal dari aplikasi 1.0.3.
- Splash website terpisah: `lib/splash/film.ts`.

## Rilis versi baru
1. Naikkan `versionCode` dan `versionName` di `app/build.gradle`, dan versi di `lib/android-app.ts`.
2. Push. GitHub Actions membuat APK tanpa tanda tangan di branch `android-unsigned-build`
   (atau jalankan `scripts/build-android.sh` di Mac).
3. Tanda tangani dengan kunci rilis, lalu simpan sebagai `public/downloads/hiddenalpha.apk`:

       apksigner sign --ks hiddenalpha-release.jks --out hiddenalpha.apk hiddenalpha-unsigned.apk

**Kunci `hiddenalpha-release.jks` tidak boleh masuk repo ini** (repo-nya publik). Kalau kunci hilang,
pengguna lama tidak bisa update dan harus pasang ulang. Sidik jari kunci ada di
`public/.well-known/assetlinks.json`; kalau tidak cocok, aplikasi menampilkan bar alamat browser.
