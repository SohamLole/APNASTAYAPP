import { redirect } from "next/navigation";
import { getPrincipal } from "@/server/authorization/guards";
import { portalHome } from "@/server/authorization/policy";
export default async function Account() {
  const user = await getPrincipal();
  if (!user) redirect("/login");
  if (user.status !== "ENABLED" || !user.emailVerified)
    redirect("/access-denied");
  redirect(portalHome(user));
}
