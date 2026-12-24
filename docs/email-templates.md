# Template email Supabase (Bahasa Indonesia)

Confirm signup, magic link, dan reset password yang dipakai production ada di
`supabase/templates/` (`confirmation.html`, `magic-link.html`, `recovery.html`).
Salinan yang sama ada di bawah. `{{ .ConfirmationURL }}` membuka supabase.co lalu
Site URL. Selama Site URL masih localhost, link itu jatuh ke `http://localhost:3000`.

Langkah Site URL, redirect allowlist, dan subject: `supabase/templates/README.md`.

Template ganti email di bawah masih memakai `{{ .ConfirmationURL }}`. Setelah Site URL
production disimpan, link itu aman. Agar pengirimnya bukan "Supabase", pasang SMTP
sendiri (Authentication → Emails → SMTP), misalnya Resend.

Gaya yang dipakai: latar gelap, tombol cyan, sesuai aplikasi.

---

## Confirm signup

**Subject:** Konfirmasi email kamu untuk Hidden Alpha

```html
<div style="background:#04121c;padding:32px 16px;font-family:Arial,sans-serif;color:#e9f7ff">
  <div style="max-width:480px;margin:0 auto;background:#071d2c;border:1px solid #14364d;border-radius:14px;padding:28px">
    <p style="margin:0 0 18px;font-weight:800;letter-spacing:-.5px">HIDDEN <span style="color:#22c8f5">ALPHA</span></p>
    <h1 style="font-size:20px;margin:0 0 10px">Satu langkah lagi</h1>
    <p style="color:#8eb2c5;line-height:1.6;margin:0 0 22px">Tekan tombol di bawah untuk mengonfirmasi email dan memulai trial VIP gratis 72 jam kamu (7 hari kalau kamu daftar lewat link teman).</p>
    <a href="https://www.hiddenalpha.app/auth/confirm?token_hash={{ .TokenHash }}&amp;type=signup&amp;next=%2Fonboarding" style="display:inline-block;background:#22c8f5;color:#03121c;font-weight:700;text-decoration:none;padding:12px 22px;border-radius:10px">Konfirmasi email</a>
    <p style="color:#5f8196;font-size:12px;line-height:1.6;margin:22px 0 0">Kalau kamu tidak mendaftar di Hidden Alpha, abaikan email ini.</p>
  </div>
</div>
```

## Magic link

**Subject:** Link masuk Hidden Alpha

```html
<div style="background:#04121c;padding:32px 16px;font-family:Arial,sans-serif;color:#e9f7ff">
  <div style="max-width:480px;margin:0 auto;background:#071d2c;border:1px solid #14364d;border-radius:14px;padding:28px">
    <p style="margin:0 0 18px;font-weight:800;letter-spacing:-.5px">HIDDEN <span style="color:#22c8f5">ALPHA</span></p>
    <h1 style="font-size:20px;margin:0 0 10px">Masuk ke akunmu</h1>
    <p style="color:#8eb2c5;line-height:1.6;margin:0 0 22px">Tekan tombol di bawah untuk masuk. Link ini hanya berlaku sekali dan akan kedaluwarsa dalam 1 jam.</p>
    <a href="https://www.hiddenalpha.app/auth/confirm?token_hash={{ .TokenHash }}&amp;type=magiclink&amp;next=%2Fradar" style="display:inline-block;background:#22c8f5;color:#03121c;font-weight:700;text-decoration:none;padding:12px 22px;border-radius:10px">Masuk ke Hidden Alpha</a>
    <p style="color:#5f8196;font-size:12px;line-height:1.6;margin:22px 0 0">Tidak meminta link ini? Abaikan saja, akunmu tetap aman.</p>
  </div>
</div>
```

## Reset password

**Subject:** Reset password Hidden Alpha

```html
<div style="background:#04121c;padding:32px 16px;font-family:Arial,sans-serif;color:#e9f7ff">
  <div style="max-width:480px;margin:0 auto;background:#071d2c;border:1px solid #14364d;border-radius:14px;padding:28px">
    <p style="margin:0 0 18px;font-weight:800;letter-spacing:-.5px">HIDDEN <span style="color:#22c8f5">ALPHA</span></p>
    <h1 style="font-size:20px;margin:0 0 10px">Buat password baru</h1>
    <p style="color:#8eb2c5;line-height:1.6;margin:0 0 22px">Kami menerima permintaan reset password untuk akunmu. Tekan tombol di bawah untuk membuat password baru.</p>
    <a href="https://www.hiddenalpha.app/auth/confirm?token_hash={{ .TokenHash }}&amp;type=recovery&amp;next=%2Freset-password" style="display:inline-block;background:#22c8f5;color:#03121c;font-weight:700;text-decoration:none;padding:12px 22px;border-radius:10px">Reset password</a>
    <p style="color:#5f8196;font-size:12px;line-height:1.6;margin:22px 0 0">Tidak meminta reset? Abaikan email ini; password lamamu tetap berlaku.</p>
  </div>
</div>
```

## Change email address

**Subject:** Konfirmasi email baru Hidden Alpha

```html
<div style="background:#04121c;padding:32px 16px;font-family:Arial,sans-serif;color:#e9f7ff">
  <div style="max-width:480px;margin:0 auto;background:#071d2c;border:1px solid #14364d;border-radius:14px;padding:28px">
    <p style="margin:0 0 18px;font-weight:800;letter-spacing:-.5px">HIDDEN <span style="color:#22c8f5">ALPHA</span></p>
    <h1 style="font-size:20px;margin:0 0 10px">Konfirmasi email baru</h1>
    <p style="color:#8eb2c5;line-height:1.6;margin:0 0 22px">Tekan tombol di bawah untuk memakai {{ .NewEmail }} sebagai email akun Hidden Alpha kamu.</p>
    <a href="{{ .ConfirmationURL }}" style="display:inline-block;background:#22c8f5;color:#03121c;font-weight:700;text-decoration:none;padding:12px 22px;border-radius:10px">Konfirmasi email baru</a>
  </div>
</div>
```
