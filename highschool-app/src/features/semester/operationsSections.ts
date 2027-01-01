import type { SEMESTER_TRAINING_TABS } from "@/features/portal/featureCatalog";

/** 학기 운영 주소의 구역 이름과 화면 탭. page와 loading이 함께 쓴다. */
export const OPERATIONS_TAB_BY_SECTION: Partial<Record<string, (typeof SEMESTER_TRAINING_TABS)[number]>> = {
  overview: "출석",
  applications: "신청",
  placements: "배치",
  attendance: "출석",
  curriculum: "커리큘럼",
  archive: "아카이브",
  settings: "설정",
};
