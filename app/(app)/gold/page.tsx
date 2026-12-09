import { redirect } from "next/navigation";

/** Gold signals live in the Signals feed (Gold XAU tab), like the crypto engines. */
export default function GoldPage() {
  redirect("/signals?cat=gold");
}
