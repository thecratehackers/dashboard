import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import JourneysClient from "./JourneysClient";

function JourneysLoading() {
  return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center">
      <div className="text-slate-400">Loading...</div>
    </div>
  );
}

export default async function JourneysPage() {
  const session = await auth();

  if (!session?.user) {
    redirect("/login");
  }

  return (
    <Suspense fallback={<JourneysLoading />}>
      <JourneysClient />
    </Suspense>
  );
}
