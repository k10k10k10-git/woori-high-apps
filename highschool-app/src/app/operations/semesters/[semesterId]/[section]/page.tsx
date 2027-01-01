import { notFound } from "next/navigation";
import SemesterClient from "@/app/semester/[id]/SemesterClient";
import { OPERATIONS_TAB_BY_SECTION } from "@/features/semester/operationsSections";

export default async function Page({ params }: { params: Promise<{ semesterId: string; section: string }> }) {
  const { semesterId, section } = await params;
  const tab = Object.hasOwn(OPERATIONS_TAB_BY_SECTION, section) ? OPERATIONS_TAB_BY_SECTION[section] : undefined;
  if (!tab) notFound();
  return <SemesterClient semesterId={decodeURIComponent(semesterId)} initialTab={tab} />;
}
