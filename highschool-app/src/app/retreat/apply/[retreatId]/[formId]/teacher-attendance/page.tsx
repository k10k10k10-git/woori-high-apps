import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { formatApplicationDates } from "@/features/retreatApplication/dates";
import { getPublishedForm } from "@/features/retreatApplication/settings";
import styles from "../../../application.module.css";
import TeacherAttendanceForm from "./TeacherAttendanceForm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "수련회 교사 참석확인서 | 분당우리교회 고등부",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function TeacherAttendancePage({ params }: {
  params: Promise<{ retreatId: string; formId: string }>;
}) {
  const { retreatId, formId } = await params;
  const form = await getPublishedForm(retreatId, formId);
  if (!form?.teacherAttendanceEnabled) notFound();
  const { retreatName, title, dates, venue, address } = form.details;
  return <div className={styles.page}>
    <main className={styles.column} data-screen="teacher-attendance">
      <header className={styles.masthead}>분당우리교회 서현고등부</header>
      <div className={`${styles.formHeading} mt-4`}>
        <p>{retreatName && retreatName !== title ? `${retreatName} · ${title}` : title}</p>
        <h1>교사 참석확인서</h1>
      </div>
      <dl className={styles.facts}>
        <div><dt>일정</dt><dd>{formatApplicationDates(dates, "with-weekday")}</dd></div>
        <div><dt>장소</dt><dd>{venue}<small>{address}</small></dd></div>
      </dl>
      {form.open ? <TeacherAttendanceForm retreatId={retreatId} formId={formId} />
        : <p className={styles.notice} role="status">교사 참석 응답 접수가 마감되었습니다.</p>}
    </main>
  </div>;
}
