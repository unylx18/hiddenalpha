# Email Hidden Alpha

Supabase tidak membaca repo ini di production. Tempel manual.
Jangan memakai `{{ .ConfirmationURL }}` selama Site URL masih `http://localhost:3000`:
link itu membuka supabase.co, lalu jatuh ke localhost.

Template di folder ini mengarah ke `https://hiddenalpha.vercel.app/auth/confirm`
dengan `token_hash`. Halaman itu meminta satu ketukan (supaya pemindai email
tidak menghabiskan token), lalu `verifyOtp`.

| File | Dashboard | Subject |
| --- | --- | --- |
| `confirmation.html` | Confirm signup | Konfirmasi email kamu untuk Hidden Alpha |
| `magic-link.html` | Magic link | Link masuk Hidden Alpha |
| `recovery.html` | Reset password | Reset password Hidden Alpha |

## URL Configuration

1. **Site URL:** `https://hiddenalpha.vercel.app`
2. **Redirect URLs:**
   - `https://hiddenalpha.vercel.app/auth/callback`
   - `http://localhost:3000/auth/callback`
3. Simpan.

`emailRedirectTo` di aplikasi tetap mengirim `/auth/callback` (alur PKCE `code`).
Itu hanya dihormati kalau URL-nya ada di allowlist. Template `token_hash` di atas
tidak bergantung pada Site URL.

## Confirm email

Boleh tetap menyala. Kalau dimatikan, pendaftaran langsung mendapat sesi dan
aplikasi membuka onboarding tanpa email. Keduanya didukung.

`supabase/config.toml` `[auth].site_url` hanya untuk `supabase start` lokal.
