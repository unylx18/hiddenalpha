# Email konfirmasi Hidden Alpha

File `confirmation.html` adalah template **Confirm signup**. Supabase tidak membaca
repo ini di production. Tempel manual. Jangan ubah Site URL production dari sini.

## Dashboard (production)

Supabase → Authentication → URL Configuration:

1. **Site URL:** `https://hiddenalpha.vercel.app`
2. **Redirect URLs**, tambahkan persis:
   - `https://hiddenalpha.vercel.app/auth/callback`
   - `http://localhost:3000/auth/callback` (hanya supaya signup lokal tetap bisa)
3. Simpan.

Selama Site URL masih `http://localhost:3000` dan callback production tidak ada di
allowlist, Supabase mengabaikan `emailRedirectTo` dan email konfirmasi membuka
`http://localhost:3000/?code=...`.

## Template

Supabase → Authentication → Emails → **Confirm signup**:

- **Subject:** `Konfirmasi email kamu untuk Hidden Alpha`
- **Body:** isi `confirmation.html` (termasuk `{{ .ConfirmationURL }}`).

Template lain (magic link, reset password, ganti email) ada di
`docs/email-templates.md`. Supaya pengirimnya bukan "Supabase", pasang SMTP sendiri
(Authentication → Emails → SMTP), misalnya Resend, nama pengirim **Hidden Alpha**.

## Lokal

`npm run dev` di localhost tetap mengirim `emailRedirectTo` ke
`http://localhost:3000/auth/callback`. Itu sengaja. Yang rusak adalah email dari
situs production yang jatuh ke localhost.

`supabase/config.toml` `[auth].site_url` hanya untuk Supabase lokal (`supabase start`),
bukan dashboard production.
