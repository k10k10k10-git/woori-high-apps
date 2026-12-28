import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { applicationContact, getApplicationClassChoices, getPublishedForm } from "@/features/retreatApplication/settings";
import { insuranceSettings } from "@/features/retreatApplication/insuranceSettings";
import { retreatPosterUrl } from "@/features/retreatApplication/poster";
import RetreatApplicationForm from "../../RetreatApplicationForm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "수련회 신청서 | 분당우리교회 고등부",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function PublishedRetreatApplication({ params }: {
  params: Promise<{ retreatId: string; formId: string }>;
}) {
  const { retreatId, formId } = await params;
  const form = await getPublishedForm(retreatId, formId);
  if (!form) notFound();
  const intake = form.open ? { retreatId, formId } : null;
  const insuranceKey = intake ? insuranceSettings(retreatId, formId, form.insuranceRetainedUntil)?.publicKey : undefined;
  const posterSrc = form.details.posterId && retreatPosterUrl(retreatId, formId, form.details.posterId);
  const classChoices = intake ? await getApplicationClassChoices(retreatId, form.details.dates).catch(() => null) : undefined;
  return <RetreatApplicationForm details={form.details} intake={intake} contact={applicationContact()} insuranceKey={insuranceKey}
    insuranceUnavailable={!!intake && !insuranceKey} posterSrc={posterSrc} classChoices={classChoices} />;
}
