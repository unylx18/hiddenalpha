"use client";

import { useLayoutEffect, useRef } from "react";
import { playSplash } from "@/lib/splash/film";
import { SPLASH_KEY, splashGate, splashGateScript } from "@/lib/splash/gate";

/** Opening film over the app. Plays once per session; tap or press any key to skip. */
export default function Splash() {
  const box = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const root = document.documentElement;
    if (!canvas.current || !box.current) return;
    if (root.dataset.splash !== "on" && !splashGate(SPLASH_KEY)) return;
    const font = getComputedStyle(document.body).fontFamily;
    box.current.dataset.playing = "";
    const stop = playSplash(canvas.current, { through: true, font }, () => {
      delete root.dataset.splash;
      try { sessionStorage.setItem(SPLASH_KEY, "seen"); } catch { /* private mode */ }
    });
    const skip = () => stop();
    window.addEventListener("pointerdown", skip, { once: true });
    window.addEventListener("keydown", skip, { once: true });
    return () => { window.removeEventListener("pointerdown", skip); window.removeEventListener("keydown", skip); };
  }, []);
  return <>
    <script dangerouslySetInnerHTML={{ __html: splashGateScript }}/>
    <div ref={box} className="ha-splash" aria-hidden><canvas ref={canvas}/></div>
  </>;
}
