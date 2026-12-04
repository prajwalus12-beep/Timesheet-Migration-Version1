import { redirect } from "next/navigation";
import { readFullSessionFromCookies } from "@/lib/session";

export default async function HomePage() {
  const session = await readFullSessionFromCookies();
  if (session?.twoFaVerified) {
    redirect("/timesheets");
  }
  redirect("/login");
}
