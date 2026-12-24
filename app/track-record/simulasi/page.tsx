import { redirect } from "next/navigation";

/** The reconstructed history now lives on the track record itself. */
export default function SimulationPage() {
  redirect("/track-record");
}
