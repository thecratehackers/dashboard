import { auth } from "@/auth";
import { redirect } from "next/navigation";
import JourneyDetailClient from "./JourneyDetailClient";

export default async function JourneyDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await auth();

  if (!session?.user) {
    redirect("/login");
  }

  const { id } = await params;

  return <JourneyDetailClient id={id} />;
}
