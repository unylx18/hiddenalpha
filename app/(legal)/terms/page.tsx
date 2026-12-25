import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, SupportLink } from "@/components/legal/legal-page";
import { PLANS, REFERRAL_TRIAL_HOURS, formatIdr } from "@/lib/billing/plans";

export const metadata: Metadata = { title: "Syarat Layanan" };

export default function TermsPage() {
  return <LegalPage title="Syarat Layanan" updated="2 Desember 2026">
    <p>Syarat ini berlaku saat kamu membuat akun atau memakai Hidden Alpha (&ldquo;layanan&rdquo;). Dengan memakai layanan, kamu menyetujuinya. Kalau tidak setuju, jangan gunakan layanan ini.</p>

    <h2>1. Layanan</h2>
    <p>Hidden Alpha menyediakan analisis pasar berbasis aturan, sinyal trading, chart, kalkulator risiko, jurnal, alat portofolio dan alert Telegram untuk pasar kripto dan forex. Layanan bersifat edukasi dan informasi, bukan saran investasi, dan kami bukan broker maupun exchange. Baca <Link href="/risk-disclosure">Pengungkapan Risiko</Link>.</p>

    <h2>2. Akun</h2>
    <ul>
      <li>Kamu harus berusia minimal 18 tahun dan cakap hukum untuk membuat perjanjian ini.</li>
      <li>Jaga keamanan login-mu. Kamu bertanggung jawab atas aktivitas di akunmu.</li>
      <li>Satu orang satu akun. Jangan berbagi akun atau membuat banyak akun untuk memperpanjang trial. Trial tidak diberikan untuk email sekali pakai.</li>
    </ul>

    <h2>3. Trial, paket dan pembayaran</h2>
    <ul>
      <li>Mendaftar gratis dan membuka Radar serta log hasil sinyal, tanpa data pembayaran. Fitur VIP terbuka dengan paket berbayar, kode VIP, atau link referral ({REFERRAL_TRIAL_HOURS / 24} hari). Lama akses kode VIP tertera saat kode dipakai. Kode memiliki kuota dan tanggal kedaluwarsa, dan kode uji coba hanya bisa dipakai sekali dalam 30 hari per orang dan per perangkat. Hidden Alpha dapat menolak akses gratis untuk email sementara atau perangkat yang sudah memakainya.</li>
      <li>Setelah masa akses gratis (trial) habis, akses memerlukan paket berbayar: VIP ({formatIdr(PLANS.monthly.priceIdr)} per bulan atau {formatIdr(PLANS.yearly.priceIdr)} per tahun) atau VVIP ({formatIdr(PLANS.vvip_monthly.priceIdr)} per bulan atau {formatIdr(PLANS.vvip_yearly.priceIdr)} per tahun). Harga sudah termasuk pajak yang berlaku kecuali disebutkan lain.</li>
      <li>Pembayaran dilakukan lewat QRIS, transfer bank atau USDT (BEP20) ke rekening/alamat yang tertera di halaman pembayaran, lalu diverifikasi manual oleh admin. Paket aktif setelah pembayaran terverifikasi. Paket tidak diperpanjang otomatis. Membayar sebelum periode berakhir menambah periode baru di atas sisa masa aktif. Pembayaran USDT ke jaringan atau alamat yang salah tidak dapat kami pulihkan.</li>
      <li>Karena kamu bisa mencoba layanan penuh secara gratis sebelum membayar, pembayaran tidak dapat dikembalikan, kecuali diwajibkan hukum atau kami gagal menyediakan layanan yang sudah kamu bayar.</li>
      <li>Kami dapat mengubah harga untuk periode berikutnya. Perubahan tidak berlaku untuk periode yang sudah dibayar.</li>
    </ul>

    <h2>4. Program referral</h2>
    <p>Pengguna yang mendaftar lewat link referral mendapat trial VIP {REFERRAL_TRIAL_HOURS / 24} hari. Pemilik link mendapat 30 hari akses VIP gratis saat pengguna tersebut pertama kali membayar. Referral ke diri sendiri atau penyalahgunaan lain membatalkan hadiah.</p>

    <h2>5. Penggunaan yang dilarang</h2>
    <p>Jangan menjual ulang, mempublikasikan ulang atau menyebarkan sinyal atau konten lain dari layanan (termasuk meneruskan alert Telegram ke grup), melakukan scraping, mengganggu layanan, atau memakainya untuk melanggar hukum.</p>

    <h2>6. Hak kekayaan intelektual</h2>
    <p>Layanan, perangkat lunak dan kontennya milik Hidden Alpha. Entri jurnal dan datamu tetap milikmu.</p>

    <h2>7. Tanpa jaminan dan batas tanggung jawab</h2>
    <p>Layanan disediakan &ldquo;sebagaimana adanya&rdquo;. Kami tidak menjamin sinyal akurat, layanan selalu tersedia, atau kamu akan mendapat keuntungan. Sejauh diizinkan hukum, kami tidak bertanggung jawab atas kerugian trading atau kerugian tidak langsung, dan total tanggung jawab kami terbatas pada jumlah yang kamu bayar dalam 3 bulan sebelum klaim.</p>

    <h2>8. Penghentian</h2>
    <p>Kamu bisa berhenti kapan saja dan menghapus akunmu sendiri dari halaman Akun. Kami dapat menangguhkan akun yang melanggar syarat ini. Bantuan: <SupportLink/>.</p>

    <h2>9. Perubahan dan hukum yang berlaku</h2>
    <p>Kami dapat memperbarui syarat ini dan akan memberi tahu perubahan penting. Syarat ini tunduk pada hukum Republik Indonesia.</p>
  </LegalPage>;
}
