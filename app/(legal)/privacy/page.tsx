import type { Metadata } from "next";
import { LegalPage, SUPPORT_EMAIL } from "@/components/legal/legal-page";

export const metadata: Metadata = { title: "Kebijakan Privasi" };

export default function PrivacyPage() {
  return <LegalPage title="Kebijakan Privasi" updated="2 Desember 2026">
    <p>Kebijakan ini menjelaskan data pribadi apa yang dikumpulkan Hidden Alpha, untuk apa, dan pilihan yang kamu punya. Kami memproses data pribadi sesuai Undang-Undang Pelindungan Data Pribadi (UU No. 27 Tahun 2022).</p>

    <h2>Data yang kami kumpulkan</h2>
    <ul>
      <li><b className="text-[var(--ha-ink)]">Data akun:</b> alamat email, nama yang kamu berikan, dan jika masuk dengan Google, profil dasar yang dibagikan Google (nama dan email).</li>
      <li><b className="text-[var(--ha-ink)]">Jawaban pengaturan:</b> market yang kamu trade, tingkat pengalaman, dan risiko per trade pilihanmu.</li>
      <li><b className="text-[var(--ha-ink)]">Data pembayaran:</b> paket, nomor invoice, jumlah, metode pembayaran, nama pengirim, bukti transfer yang kamu upload dan hash transaksi USDT. Bukti transfer disimpan privat dan hanya bisa dilihat kamu dan admin. Untuk mencegah penyalahgunaan trial kami menyimpan hash (bukan data asli) dari email, ID perangkat acak dan alamat IP saat trial diaktifkan.</li>
      <li><b className="text-[var(--ha-ink)]">Telegram (opsional):</b> chat ID dan username Telegram jika kamu menghubungkan bot alert.</li>
      <li><b className="text-[var(--ha-ink)]">Referral:</b> siapa yang mengundangmu dan apakah hadiah sudah diberikan.</li>
      <li><b className="text-[var(--ha-ink)]">Pencegahan penyalahgunaan trial:</b> hash satu arah (SHA-256) dari alamat email yang dinormalkan. Hash ini tidak bisa dibaca kembali menjadi email dan disimpan agar trial hanya diberikan sekali per email.</li>
      <li><b className="text-[var(--ha-ink)]">Data teknis:</b> log yang diperlukan untuk menjalankan dan mengamankan layanan, seperti alamat IP dan waktu permintaan.</li>
    </ul>
    <p>Jurnal, entri portofolio, watchlist dan aturan risikomu disimpan di browser-mu sendiri, bukan di server kami.</p>

    <h2>Tujuan penggunaan</h2>
    <ul>
      <li>Membuat akun, memberi akses, dan menjaga keamanannya.</li>
      <li>Memproses pembayaran dan menyimpan catatan yang diwajibkan hukum.</li>
      <li>Mengirim email layanan (link masuk, konfirmasi) dan alert Telegram yang kamu aktifkan.</li>
      <li>Meningkatkan layanan dengan data penggunaan agregat yang tidak mengidentifikasi individu.</li>
    </ul>
    <p>Kami tidak menjual data pribadimu.</p>

    <h2>Pihak yang menerima data</h2>
    <p>Hanya penyedia yang menjalankan layanan untuk kami: Supabase (database dan autentikasi, region Singapura), Vercel (hosting), Telegram (jika kamu memakai alert), layanan push browser seperti Google/Apple/Mozilla (jika kamu mengaktifkan notifikasi HP) dan Google (jika kamu memakai login Google). Masing-masing memproses data hanya untuk menyediakan layanannya kepada kami. Sebagian penyedia memproses data di luar Indonesia.</p>

    <h2>Lama penyimpanan</h2>
    <p>Data akun disimpan selama akunmu aktif. Saat kamu menghapus akun dari halaman Akun, profil, langganan, link Telegram dan data referral langsung dihapus. Catatan pembayaran disimpan tanpa identitasmu selama diwajibkan aturan pajak dan akuntansi.</p>

    <h2>Hak-hakmu</h2>
    <p>Dari halaman Akun kamu bisa mengunduh semua datamu (ekspor JSON) dan menghapus akunmu kapan saja. Untuk permintaan lain seperti koreksi data atau penarikan persetujuan, email <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>. Kami merespons dalam 3 x 24 jam.</p>

    <h2>Cookie</h2>
    <p>Kami hanya memakai cookie yang diperlukan agar kamu tetap login. Kami tidak memakai cookie iklan.</p>
  </LegalPage>;
}
