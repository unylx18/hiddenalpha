import type { MetadataRoute } from "next";

/** Installable on phones ("Tambahkan ke layar utama"): opens full screen on the Radar. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Hidden Alpha",
    short_name: "Hidden Alpha",
    description: "Radar pasar crypto, terminal, sinyal dan analyst dalam satu aplikasi.",
    start_url: "/radar",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#020c13",
    theme_color: "#03090f",
    lang: "id",
    categories: ["finance"],
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Sinyal", url: "/signals" },
      { name: "Terminal", url: "/terminal" },
      { name: "Private Analyst", url: "/analyst" },
    ],
  };
}
