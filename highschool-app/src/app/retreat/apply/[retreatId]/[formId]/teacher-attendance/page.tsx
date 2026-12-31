import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { insuranceSettings } from "@/features/retreatApplication/insuranceSettings";
import { retreatPosterUrl } from "@/features/retreatApplication/poster";
import { getPublishedForm } from "@/features/retreatApplication/settings";
import TeacherAttendanceForm from "./TeacherAttendanceForm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "수련회 교사 참석 확인 | 분당우리교회 고등부",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function TeacherAttendancePage({ params }: {
  params: Promise<{ retreatId: string; formId: string }>;
}) {
  const { retreatId, formId } = await params;
  const form = await getPublishedForm(retreatId, formId);
  if (!form) notFound();
  const { retreatName, title, titleAccent, titleAccentColor, scripture, dates, venue, address, posterId } = form.details;
  const insuranceKey = form.open ? insuranceSettings(retreatId, formId, form.insuranceRetainedUntil)?.publicKey : undefined;
  return <TeacherAttendanceForm retreatId={retreatId} formId={formId} open={form.open}
    details={{ retreatName, title, titleAccent, titleAccentColor, scripture, dates, venue, address }}
    posterSrc={posterId && retreatPosterUrl(retreatId, formId, posterId)} insuranceKey={insuranceKey} />;
}
