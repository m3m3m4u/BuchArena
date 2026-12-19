import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { currentSwUser } from "@/lib/schreibwerkstatt/auth";

export const dynamic = "force-dynamic";

export default async function KontoLayout({ children }: { children: ReactNode }) {
  const user = await currentSwUser();
  if (!user) {
    redirect("/auth?redirect=/schreibwerkstatt/konto");
  }
  return <>{children}</>;
}
