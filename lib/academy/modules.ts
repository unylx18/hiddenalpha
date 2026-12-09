/**
 * Hidden Alpha Academy: 12 modules, badges and pass score. Public metadata only.
 * The quiz questions and answers live in the database (ha_private.academy_questions);
 * they are not in this repository because it is public.
 */
export type AcademyModule = { n: number; title: string; tier: "vip" | "vvip"; level: "pemula" | "menengah"; summary: string; practice: string };

export const BADGES = [
  { at: 1, id: "sr-explorer", name: "S/R Explorer", tier: "Bronze" },
  { at: 3, id: "market-apprentice", name: "Market Apprentice", tier: "Silver" },
  { at: 6, id: "technical-analyst", name: "Technical Analyst", tier: "Gold" },
  { at: 9, id: "risk-strategist", name: "Risk Strategist", tier: "Platinum" },
  { at: 12, id: "alpha-graduate", name: "Alpha Graduate", tier: "Diamond" },
] as const;

export const PASS_SCORE = 8; // of 10

export const MODULES: AcademyModule[] = [
  { n: 1, title: "Support & Resistance", tier: "vip", level: "pemula",
    summary: "Key levels, psikologi di balik level, zona, role reversal, breakout vs fakeout, dan risk : reward.",
    practice: "Buka Daily, 4H dan 1H BTC/USDT. Tandai 3 support dan 3 resistance, cari 1 breakout dan 1 fakeout, identifikasi 1 S/R flip. Catat entry hipotetis, stop loss, take profit, alasan dan invalidation, lalu simpan screenshot sebelum melihat pergerakan berikutnya." },
  { n: 2, title: "Market Structure", tier: "vip", level: "pemula",
    summary: "Swing high/low, HH-HL-LH-LL, uptrend/downtrend/range, BOS dan CHoCH dengan candle close, multi-timeframe.",
    practice: "Pakai bar replay BTC/USDT tanpa uang sungguhan. Tandai 2 HH/HL atau LH/LL, cari 1 BOS dan 1 CHoCH, tulis level break dan invalidation, simpan chart sebelum replay. Bandingkan dengan pergerakan berikutnya dan evaluasi prosesnya." },
  { n: 3, title: "Candlestick & Price Action", tier: "vip", level: "pemula",
    summary: "Anatomi candle (OHLC, body, wick, range), pin bar, engulfing, inside bar, doji, lokasi dan konfirmasi.",
    practice: "Dengan chart historis atau bar replay, temukan 2 pin bar, 2 engulfing, 1 inside bar dan 1 doji. Catat konteks, konfirmasi, invalidation dan hasil berikutnya." },
  { n: 4, title: "Trend & Market Regime", tier: "vip", level: "menengah",
    summary: "Arah vs regime, impulse & pullback, EMA 20/50, ADX untuk kekuatan, ATR untuk volatilitas, transisi regime.",
    practice: "Dengan bar replay, klasifikasikan 5 tanggal hanya dengan data saat itu. Catat swing, EMA, ADX, ATR% dan alasan label. Uji kembali setelah 5 candle dan dokumentasikan contoh gagal atau tidak jelas." },
  { n: 5, title: "Supply & Demand", tier: "vip", level: "menengah",
    summary: "Supply/demand zone, RBR-DBD-DBR-RBD, cara menggambar zona, departure, fresh/tested/invalidated, touch vs confirmation entry.",
    practice: "Dengan bar replay tanpa anotasi, tandai satu supply dan satu demand. Catat base, departure, status dan invalidation. Uji 20 contoh, termasuk zona yang gagal dan tidak tersentuh." },
  { n: 6, title: "Liquidity", tier: "vip", level: "menengah",
    summary: "Buy-side/sell-side liquidity, EQH/EQL, sweep vs breakout dengan candle close, internal vs external liquidity.",
    practice: "Dengan bar replay tanpa anotasi, tandai satu high dan satu low. Catat dua skenario (sweep dan breakout), reference dan invalidation. Uji 20 contoh, catat setup gagal dan no-trade." },
  { n: 7, title: "Volume Analysis", tier: "vvip", level: "menengah",
    summary: "Base vs quote volume, baseline 20 candle, RVOL, breakout dan sweep dengan volume, divergence, OBV.",
    practice: "Dengan bar replay tanpa anotasi, tandai satu high dan satu low. Hitung RVOL dan klasifikasikan close (breakout atau sweep). Uji 20 contoh, catat setup gagal dan no-trade." },
  { n: 8, title: "Technical Indicators", tier: "vvip", level: "menengah",
    summary: "SMA vs EMA, alignment dan crossover, RSI (overbought/oversold, divergence, midline), MACD, confluence tanpa double counting.",
    practice: "Dengan bar replay, tandai struktur dan EMA alignment, catat RSI saat close. Uji 20 contoh, sertakan contoh gagal dan keputusan no-trade." },
  { n: 9, title: "Risk Management", tier: "vvip", level: "menengah",
    summary: "Invalidation, risk budget, position sizing, leverage, R:R, slippage, expectancy, drawdown, losing streak, risk limits.",
    practice: "Dengan bar replay tanpa level, tentukan invalidation dan entry. Hitung quantity, target dan planned risk. Uji 20 simulasi, catat actual R dan drawdown, termasuk setup gagal dan no-trade." },
  { n: 10, title: "Trading Psychology", tier: "vvip", level: "menengah",
    summary: "Process over outcome, FOMO, panic, revenge, overconfidence, loss aversion, confirmation bias, adherence dan journal.",
    practice: "Review 20 keputusan paper trading. Catat trigger, action, kepatuhan aturan dan R bila ada trade. Hitung adherence. No-trade yang valid juga dicatat." },
  { n: 11, title: "Backtesting & Strategy Development", tier: "vvip", level: "menengah",
    summary: "Hipotesis terukur, entry next open, fee & slippage, win rate vs profit factor, drawdown, look-ahead, overfitting, holdout, forward test.",
    practice: "Reproduksi backtest dari CSV dengan bar replay. Bandingkan hasil manual dengan script, catat setiap deviasi, lalu uji versi baru pada data baru. Paper trading saja." },
  { n: 12, title: "Trading Plan & Final Assessment", tier: "vvip", level: "menengah",
    summary: "Trading plan tertulis, konteks dan level, satu setup yang bisa diulang, invalidation, sizing dengan biaya, daily stop, checklist, journal.",
    practice: "Capstone: tulis trading playbook (market, setup, kondisi skip, risk budget, exit). Simpan rencana sebelum replay, jalankan minimal 10 keputusan bar replay termasuk no-trade, lalu nilai kepatuhan dan biaya serta jelaskan kelemahan dan perbaikan." },
];

/** Badge earned for a number of distinct modules passed. */
export const badgesFor = (passed: number) => BADGES.filter(b => passed >= b.at);
export const nextBadge = (passed: number) => BADGES.find(b => passed < b.at) ?? null;
