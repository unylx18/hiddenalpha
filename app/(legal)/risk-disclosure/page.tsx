import type { Metadata } from "next";
import { LegalPage } from "@/components/legal/legal-page";

export const metadata: Metadata = { title: "Pengungkapan Risiko" };

export default function RiskDisclosurePage() {
  return <LegalPage title="Pengungkapan Risiko" updated="2 Desember 2026">
    <p><b className="text-[var(--ha-ink)]">Trading derivatif kripto berisiko tinggi. Kamu bisa kehilangan seluruh dana yang dipakai di sebuah posisi, dan dengan leverage kerugian terjadi sangat cepat.</b> Baca halaman ini sebelum bertindak berdasarkan apa pun di Hidden Alpha.</p>

    <h2>Apa itu Hidden Alpha, dan apa yang bukan</h2>
    <ul>
      <li>Hidden Alpha adalah perangkat lunak yang menerapkan aturan teknikal tetap pada data pasar publik dan menampilkan hasilnya. Sifatnya analisis pasar untuk edukasi.</li>
      <li>Hidden Alpha bukan saran investasi, keuangan, hukum atau pajak, dan tidak ada yang di dalamnya merupakan rekomendasi bahwa suatu trade cocok untukmu.</li>
      <li>Hidden Alpha bukan broker, exchange, manajer investasi atau kustodian. Kami tidak pernah memegang danamu, terhubung ke saldo exchange-mu, atau menaruh order atas namamu.</li>
    </ul>

    <h2>Sinyal bisa dan akan kalah</h2>
    <ul>
      <li>Sinyal adalah hasil aturan yang diterapkan pada data harga masa lalu. Pasar berubah, dan aturan yang dulu berhasil bisa berhenti berhasil.</li>
      <li>Rentetan kalah itu normal. Beberapa stop loss berturut-turut bukan tanda kerusakan.</li>
      <li>Hasil yang kami publikasikan dalam dolar adalah simulasi untuk modal dan risiko per sinyal tertentu, dan belum termasuk biaya exchange, funding dan slippage. Hasil nyatamu akan berbeda, dan bisa lebih buruk.</li>
      <li>Hasil masa lalu, termasuk track record live yang kami tampilkan, tidak menjamin hasil di masa depan.</li>
    </ul>

    <h2>Leverage</h2>
    <p>Leverage yang disarankan dihitung supaya stop loss berada jauh sebelum harga likuidasi. Itu batas atas, bukan target. Leverage lebih tinggi tidak mengubah seberapa jauh harga harus bergerak melawanmu sampai kena stop loss; yang berubah adalah berapa banyak uang yang hilang saat itu terjadi. Banyak trader rugi karena memakai leverage yang terlalu besar untuk modalnya.</p>

    <h2>Risiko data dan teknis</h2>
    <p>Data pasar berasal dari penyedia data pihak ketiga dan bisa terlambat, salah atau tidak tersedia. Alert, termasuk lewat Telegram, bisa terlambat atau tidak terkirim. Selalu cek harga live di exchange sebelum trading.</p>

    <h2>Tanggung jawabmu</h2>
    <ul>
      <li>Hanya trading dengan uang yang siap hilang.</li>
      <li>Pastikan trading derivatif kripto legal untukmu dan gunakan exchange yang berizin.</li>
      <li>Setiap trade yang kamu buka adalah keputusanmu sendiri.</li>
    </ul>
  </LegalPage>;
}
