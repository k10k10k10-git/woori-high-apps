import type { Metadata } from "next";
import Link from "next/link";
import { retreatApplication } from "@/features/retreatApplication/application";
import RetreatApplicationForm from "./RetreatApplicationForm";
import styles from "./application.module.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: `${retreatApplication.title} 신청서 | 분당우리교회`,
  description: "분당우리교회 고등부 수련회 안내 및 참가 신청",
  robots: { index: false, follow: false },
};

export default async function RetreatApplicationPage({ searchParams }: { searchParams: Promise<{ view?: string | string[] }> }) {
  if ((await searchParams).view === "mobile") {
    return (
      <main className={`${styles.page} ${styles.mobilePreview}`}>
        <header className={styles.mobilePreviewHeader}>
          <strong>모바일 미리보기</strong>
          <Link href="/retreat/apply">전체 화면으로</Link>
        </header>
        <iframe className={styles.mobilePreviewFrame} src="/retreat/apply" title="모바일 수련회 신청서" width={390} height={844} />
      </main>
    );
  }

  return <RetreatApplicationForm intake={null} />;
}
