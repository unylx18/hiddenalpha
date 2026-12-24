import { playSplash } from "../../lib/splash/film";

declare global { interface Window { Android?: { done(): void } } }
const canvas = document.querySelector("canvas")!;
const start = () => playSplash(canvas, { font: "Geist, sans-serif" }, () => window.Android?.done());
// the wordmark needs Geist; the film starts regardless if the font is slow
Promise.race([document.fonts.load("600 40px Geist"), new Promise(r => setTimeout(r, 250))]).then(start, start);
