export interface Student {
  id: string;
  personId?: string;
  name: string;
  num: number;
  grade: number;
  class: number;
  buNum?: number;  // 1=1부, 2=2부
  birth: string;
  phone: string;
  pPhone: string;
  addr: string;
  photo: string;
  school: string;
}

export interface ClassData {
  teacher: string;
  students: Record<string, Student>;
}

export type ParticipantResponseLink = { formId: string; responseId: string };

export interface Participant {
  name: string;
  gender: string;
  grade: number;
  class: number;
  bu: string; // "1부" | "2부"
  studentId?: string | null; // matched Firebase ID
  registeredAt: string;
  phone?: string | null;
  pPhone?: string | null;
  extra?: string; // 특이사항
  applicationResponse?: ParticipantResponseLink; // 비공개 참가자 연락처 경로에서만 보관
  // 시트 원본 전체 열(주민등록번호 등 고정 필드로 못 뽑아낸 값 포함) — 시트 파싱 직후에만 존재.
  // {h: 헤더, v: 값} 쌍 배열 — 시트 헤더엔 Firebase 키 금지 문자(./#/[] 등)가 흔해 Record 키로는 저장 불가.
  // ⚠ 참가자 저장(retreats/{id}/participants, 이가드도 읽는 공용 경로)에는 절대 넣지 말 것 —
  //   민감정보는 retreatsPrivate/{id}/syncDuplicates(중복신청 검토용)에서만 다룬다.
  raw?: { h: string; v: string }[];
}

// 시트 동기화 중 발견된 중복 신청 그룹 — 기본은 최초 신청 유지, 관리자가 다른 신청을 선택할 수 있음
export interface SyncDuplicateGroup {
  name: string;
  bu: string;
  entries: Participant[];
  resolvedIndex?: number;   // 유지할 entries 인덱스 (기본 0 = 최초 신청)
  participantKey?: string;  // 이 그룹이 저장된 participants 키 — 선택 변경 시 갱신 대상
}

export interface Group {
  id: string;
  name: string; // "1조", "2조"...
  bu: string; // "1부" | "2부"
  teachers: string[];
  leader: string;
  studentIds: string[];
  gbs?: string; // GBS 장소 (예: "5012호")
  staff?: string; // 조 스태프
}

export interface TeacherAttendance {
  id: string;
  name: string;
  bu: string; // "1부" | "2부" | "스탭"
  classKey: string; // "1학년 1반" or 스탭 직함
  status: "전참" | "부분참" | "불참";
  note?: string;
  arrivalInfo?: string;
  transport?: string;
  gender?: "남" | "여";
  idNumber?: string;
  age?: string;
  role?: string;
  corps?: "선발대" | "본대" | "후발대";
  lateArrival?: string;
  programTeam?: string;
  worship?: boolean;
  source?: "attendance-db" | "manual-assistant" | "manual-retreat";
  originType?: "class-teacher" | "official-staff" | "assistant-staff" | "manual-teacher";
  // 출석부 원본과의 안정적 연결 키 — 불러오기 재실행 시 개명/반변경에도 중복 생성 대신 갱신(upsert).
  //   반교사: `class:{부-학년-반}`(공동 담임 반은 `class:{부-학년-반}:{이름}`),  공식스탭: `staff:{teacherStaff 노드키}`
  originKey?: string;
}

export interface CarPool {
  id: string;
  studentName: string;
  studentId?: string | null;
  grade: number;
  class: number;
  bu: string;
  phone?: string;
  pPhone?: string;
  desiredTime: string; // "금요일 오후" | "토요일 오전" | 기타
  location: string; // 픽업 장소
  teacherDriver?: string; // 배정된 교사
  note?: string;
}

export interface Room {
  id: string;
  dong?: string; // 동/건물 (숙소 건물이 여러 개인 수련회장 — 없으면 단일 건물로 간주)
  roomNumber: string;
  capacity: number;
  type: string; // "남" | "여"
  studentIds: string[];
  teachers?: string[]; // 방에 배정된 교사 이름 목록
}

export interface Retreat {
  id: string;
  name: string;
  year: number;
  sheetId: string;
  sheetGid: string;
  createdAt: number;
  groupCount: number;
  startDate?: string; // YYYY-MM-DD 수련회 시작일
  endDate?: string;   // YYYY-MM-DD 수련회 종료일
}

export type RetreatProgramStatus = "draft" | "review" | "confirmed" | "published";

export type RetreatProgramKind = "main" | "post" | "sports" | "reflection" | "mixed" | "other";

/** 게임 여부와 별개인 실제 활동의 성격. 프로그램 하나에서 여러 종류를 섞을 수 있다. */
export type RetreatProgramActivityType =
  | "game"
  | "reflection"
  | "video"
  | "briefing"
  | "movement"
  | "setup"
  | "worship"
  | "cleanup"
  | "other";

/** 프로그램 안의 한 활동이 실제로 운영되는 방식. 프로그램 전체 유형과 분리한다. */
export type RetreatProgramOperationMode = "whole" | "course" | "group" | "alliance" | "break";

/** 한 활동에 참여하는 단위. 같은 진행 방식도 참가 단위는 수련회마다 달라질 수 있다. */
export type RetreatProgramParticipationMode = "individual" | "retreatGroup" | "allianceTeam" | "department" | "temporary";

export interface RetreatProgramTask {
  id: string;
  title: string;
  assignee?: string;
  dueDate?: string | null;
  /** 기존 done만 있는 행은 todo/done으로 읽는다. */
  status?: "todo" | "doing" | "blocked" | "done";
  priority?: "normal" | "high";
  /** 특정 진행 블록에서 만들어진 작업. */
  postId?: string;
  /** 회의 결정에서 만들어진 작업이면 원본 결정을 추적한다. */
  sourceDecisionId?: string;
  /** 같은 결정 ID가 다른 회의에서도 생길 수 있으므로 원본 회의도 함께 추적한다. */
  sourceMeetingId?: string;
  blocker?: string;
  done: boolean;
  createdAt: number;
  updatedAt: number;
}

export type RetreatProgramDecisionStatus = "discussing" | "decided" | "deferred";

export interface RetreatProgramDecision {
  id: string;
  title: string;
  status: RetreatProgramDecisionStatus;
  assignee?: string;
  dueDate?: string | null;
  postId?: string;
  taskId?: string;
  createdAt: number;
  updatedAt: number;
}

/** 한 번의 프로그램 준비회의. 관리자 전용 retreatsPrivate에 저장하며 결정은 회의 하위에 둔다. */
export interface RetreatProgramMeeting {
  id: string;
  title: string;
  date: string;
  agenda?: string;
  notes?: string;
  nextMeetingDate?: string | null;
  closed?: boolean;
  decisions?: Record<string, RetreatProgramDecision>;
  createdAt: number;
  updatedAt: number;
}

/**
 * 게임·포스트 한 칸. 기존 준비 시트가 게임마다 같은 13개 항목을 반복해 적던 것을 그대로 옮겼다.
 * (게임 이름·컨셉·장소·러닝타임·힌트·참여 인원·진행 스탭·준비물·규칙·스탭 역할·준비/진행 주의·기타)
 */
export interface RetreatProgramPost {
  id: string;
  order: number;
  name: string;
  /** 없으면 구버전 게임 블록으로 읽는다. */
  activityType?: RetreatProgramActivityType;
  /** 전체 진행·코스 순환·조별 협력 등 이 활동의 운영 방식. 없으면 구버전 기본값(전체 진행)으로 읽는다. */
  operationMode?: RetreatProgramOperationMode;
  /** 개인·기존 조·연합팀 등 참가자 묶음. 없으면 구버전 기본값(기존 조)으로 읽는다. */
  participationMode?: RetreatProgramParticipationMode;
  scoreEnabled?: boolean;
  /** 현장 리허설이 필요한 블록만 상태를 기록한다. */
  testStatus?: "notNeeded" | "needed" | "testing" | "passed";
  blocker?: string;
  concept?: string;
  place?: string;
  duration?: string;
  startTime?: string;
  endTime?: string;
  hint?: string;
  headcount?: string;
  staff?: string;
  materials?: string;
  rules?: string;
  staffRoles?: string;
  prepCautions?: string;
  runCautions?: string;
  extra?: string;
  matches?: Record<string, RetreatProgramMatch>;
  createdAt: number;
  updatedAt: number;
}

/**
 * 프로그램에서만 사용하는 연합팀. 수련회 기본 조(groups)는 참조할 뿐 수정하지 않는다.
 * groupIds는 Firebase 배열 대신 ID 맵으로 저장해 조 하나만 원자적으로 옮길 수 있게 한다.
 */
export interface RetreatProgramCompetitionTeam {
  id: string;
  order: number;
  name: string;
  color?: "blue" | "red" | "yellow" | "green" | "purple" | "orange";
  groupIds?: Record<string, true>;
  createdAt: number;
  updatedAt: number;
}

/** 대진 한 경기. 시트의 "대진표"·"대진표 타임키퍼용" 두 탭을 한 줄로 합쳤다. */
export interface RetreatProgramMatch {
  id: string;
  /** 몇 라운드인지 — 시트가 라운드를 열로 두던 것을 행 속성으로 옮겼다. */
  round: number;
  order: number;
  teamA?: string;
  teamB?: string;
  time?: string;
  place?: string;
  result?: string;
  createdAt: number;
  updatedAt: number;
}

/** 물품 상태 — 시트의 "구매 여부" 열이 쓰던 값들. */
export type RetreatProgramItemStatus = "todo" | "ordered" | "purchased" | "inChurch" | "toMake";

export type RetreatProgramProcurementType = "purchase" | "church" | "borrow" | "rent" | "make" | "service";
export type RetreatProgramFulfillmentStatus = "requested" | "approved" | "ordered" | "received" | "packed" | "onsite" | "returned";
export type RetreatProgramSettlementStatus = "notNeeded" | "pending" | "submitted" | "settled";

/** 물품·예산 한 줄. 시트의 물품리스트(항목·이름·수량·가격·총액·링크)를 옮겼다. */
export interface RetreatProgramItem {
  id: string;
  order: number;
  name: string;
  /**
   * 이 물품을 쓰는 게임(posts의 id). 비어 있으면 프로그램 공통 물품이다.
   * 시트에서 게임 탭 하나에 준비물이 같이 있던 구조를 되살리기 위한 연결이고,
   * 물품·예산 탭은 이 값으로 묶어 게임별 소계를 낸다.
   */
  postId?: string;
  /** postId 이전에 쓰던 자유 텍스트 항목명 — 읽기 호환용. 새 입력은 postId를 쓴다. */
  group?: string;
  status: RetreatProgramItemStatus;
  procurementType?: RetreatProgramProcurementType;
  fulfillmentStatus?: RetreatProgramFulfillmentStatus;
  settlementStatus?: RetreatProgramSettlementStatus;
  quantity?: number;
  unitPrice?: number;
  actualAmount?: number;
  assignee?: string;
  storagePlace?: string;
  link?: string;
  note?: string;
  createdAt: number;
  updatedAt: number;
}

/** 역할·배치 한 줄. 시트의 "교사 가이드&역할분배"·"위치 배정"을 합친 형태. */
export interface RetreatProgramRole {
  id: string;
  order: number;
  role: string;
  /** 이 역할이 붙는 게임(posts의 id). 비어 있으면 프로그램 전체 역할이다. */
  postId?: string;
  assignee?: string;
  place?: string;
  headcount?: string;
  detail?: string;
  createdAt: number;
  updatedAt: number;
}

export type RetreatProgramPublishedSnapshot = Pick<RetreatProgram,
  | "order" | "title" | "kind" | "date" | "startTime" | "endTime" | "place" | "lead" | "team"
  | "theme" | "scripture" | "objective" | "summary" | "flow" | "rules" | "briefing" | "script"
  | "materials" | "tasks" | "posts" | "items" | "roles" | "competitionTeams"
>;

export interface RetreatProgramRelease {
  id: string;
  sourceUpdatedAt: number;
  releasedAt: number;
  snapshot: RetreatProgramPublishedSnapshot;
}

/**
 * 수련회 프로그램의 공개 준비 원본.
 * 행정이 소유하는 retreats/{id}/programs 아래에 두고 이가드는 published 상태만 읽는다.
 * meetings는 retreatsPrivate에서 별도 구독한 뒤 편집 화면에서만 병합하는 런타임 필드다.
 */
export interface RetreatProgram {
  id: string;
  order: number;
  title: string;
  kind: RetreatProgramKind;
  status: RetreatProgramStatus;
  date?: string;
  startTime?: string;
  endTime?: string;
  place?: string;
  lead?: string;
  team?: string;
  theme?: string;
  scripture?: string;
  objective?: string;
  summary?: string;
  flow?: string;
  rules?: string;
  briefing?: string;
  script?: string;
  materials?: string;
  notes?: string;
  /** 아이디어·회의록 — 시트의 "아이디어/회의록", "최종 선정 프로그램 회의록"에 해당 */
  ideas?: string;
  decisions?: string;
  tasks?: Record<string, RetreatProgramTask>;
  meetings?: Record<string, RetreatProgramMeeting>;
  posts?: Record<string, RetreatProgramPost>;
  items?: Record<string, RetreatProgramItem>;
  roles?: Record<string, RetreatProgramRole>;
  /** 프로그램 전용 연합팀. 수련회 기본 조 편성과는 독립이다. */
  competitionTeams?: Record<string, RetreatProgramCompetitionTeam>;
  /** 현장에서 읽는 변경 불가 배포본. 편집 원본과 분리한다. */
  releases?: Record<string, RetreatProgramRelease>;
  activeReleaseId?: string;
  createdAt: number;
  updatedAt: number;
}

export interface RetreatPeriod {
  id: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  theme?: string;
  label?: string;    // 예: "1부", "2부"
}

export interface Milestone {
  id: string;
  title: string;
  targetDate: string; // YYYY-MM-DD
  done: boolean;
  note?: string | null;
  createdAt?: number;
  updatedAt?: number;
  sourceSite?: string;
}

export interface PartialAttendance {
  id: string;
  type: "선복귀" | "후발대" | "당일참석";
  day?: 1 | 2 | 3;   // 당일참석 전용 — 참석하는 일차 (Rules validate: 1~3)
  note?: string;
  updatedAt?: number;
}

export interface AttendanceRecord {
  [sessionKey: string]: string; // "X" = present
}

export interface Cancellation {
  id: string;
  bu: "1부" | "2부";
  grade: number;
  class: number;
  name: string;
  phone?: string;
  reason?: string;
  account?: string; // 환불 계좌
  note?: string;
  paymentAmount?: number | null;
  studentKey?: string; // 신청자 취합 연동용 (buNum_studentId)
}

export interface SupplyItem {
  id: string;
  name: string;
  actualQty?: string;
  buyQty?: string;
  price?: number;
  link?: string;
  note?: string;
}

export interface SnackItem {
  id: string;
  category: string; // "첫째날 야식" | "둘째날 야식" | "스탭 간식" | "GBS 간식"
  name: string;
  qty?: string;
  unitPrice?: number; // 개당 단가 — 있으면 금액 = 수량(숫자 부분) × 단가로 자동 계산
  price?: number;
  link?: string;
  note?: string;
}

export interface BrainstormComment {
  id: string;
  author: string;
  text: string;
  createdAt: number;
}

export interface BrainstormNote {
  id: string;
  title?: string;        // 카드 제목 (선택)
  text: string;
  color: string;         // 스티키 노트 색상 키 (yellow/blue/green/pink/purple)
  author: string;        // 작성자 표시 이름
  createdAt: number;
  updatedAt?: number;
  x?: number;            // 캔버스 내 자유 배치 좌표 (px, 가상 캔버스 기준)
  y?: number;
  comments?: Record<string, Omit<BrainstormComment, "id">>;
}

// ── 행정물품 체크리스트 (구매가 아닌 현재 재고·준비 여부 관리) ──────

export const ADMIN_SUPPLY_KINDS = ["행정물품", "의약품"] as const;
export type AdminSupplyKind = typeof ADMIN_SUPPLY_KINDS[number];

export interface AdminSupplyItem {
  id: string;
  kind: AdminSupplyKind; // "행정물품" | "의약품" — 상위 분류(내부 탭)
  name: string;
  category?: string;   // 예: "사무용품", "감기약" — 같은 kind 내 세부 분류(자유 입력)
  neededQty?: string;  // 필요 수량 (예: "20개")
  stockQty?: string;   // 현재 재고
  checked: boolean;    // 준비 완료 여부
  note?: string;
}

export interface SuppliesBudget {
  supplyBudget?: number;              // 물품(행정물품 비용) 예산
  snackBudgets?: Record<string, number>; // 간식 카테고리별 예산 (첫째날 야식/둘째날 야식/스탭 간식/GBS 간식)
}

// ── 식수 계산 (끼니별 식사 인원 — 수련원 통보용) ─────────────────

export const MEAL_ROLES = ["staff", "teacher", "minister", "student", "extra"] as const;
export type MealRole = typeof MEAL_ROLES[number];
export type MealRoleCounts = Record<MealRole, number>; // 스탭/교사/교역자/학생/기타(음향·조명 등)

export interface MealSlot {
  id: string;
  date: string;   // YYYY-MM-DD
  name: string;   // "아침" | "점심" | "저녁" (자유 입력 가능)
}

// 후발/선복귀 조정 그룹 — 의미 필드는 라벨이 아니라 "첫 식사"/"마지막 식사" 끼니.
// 같은 그룹이라도 마지막 식사가 다르면(예: "학생은 저녁 먹고") 항목을 나눠 입력한다.
export interface MealAdjustment {
  id: string;
  type: "후발" | "선복귀";
  label: string;            // 예: "금 저녁 후발"
  counts: MealRoleCounts;
  mealId: string;           // 후발=첫 식사 끼니 id, 선복귀=마지막 식사 끼니 id
  note?: string;
}

// DB 명단(교사 부분참·스탭 후발대·학생 부분참) 개인별 끼니 지정 — 키: "t_{teacherId}" | "s_{studentKey}"
export interface MealPersonAssignment {
  kind: "후발" | "선복귀";
  mealId?: string;   // 후발=첫 식사, 선복귀=마지막 식사 끼니 id — 미지정이면 계산에 반영 안 됨
  skip?: boolean;    // 식수 계산에서 제외 (식사 영향 없음)
}

export interface MealCountData {
  base?: MealRoleCounts;        // 기준 인원 (전원 참석 시)
  extraLabel?: string;          // 기타 인원 설명 (예: "음향/조명")
  meals?: MealSlot[];           // 끼니 목록 (기간에서 기본 생성 + 수동 편집)
  adjustments?: MealAdjustment[];
  personAssignments?: Record<string, MealPersonAssignment>;
  updatedAt?: number;
}

// ── 입금 미매칭 ────────────────────────────────────────────

export interface UnmatchedPayment {
  id: string;
  payerName: string;             // 입금자 이름 (학부모 성함)
  note?: string;                 // 메모 (입금액, 기타)
  resolvedStudentKey?: string;   // 연결된 participants 키
  resolvedStudentName?: string;  // 연결된 학생 이름
  resolvedStudentGrade?: number;
  resolvedStudentClass?: number;
  resolvedStudentId?: string;    // cellColor 업데이트용 studentId
  resolvedAt?: string;
  createdAt: number;
}

// ── 단체티 신청 ────────────────────────────────────────────

export const TSHIRT_DESIGNS = ["1번", "2번", "3번", "4번"] as const;
export const TSHIRT_SIZES   = ["XS(85)", "S(90)", "M(95)", "L(100)", "XL(105)", "2XL(110)", "3XL(115)"] as const;
export type TshirtDesign = typeof TSHIRT_DESIGNS[number];
export type TshirtSize   = typeof TSHIRT_SIZES[number];

export interface TshirtOrder {
  id: string;
  name: string;
  grade: number;
  class: number;
  bu: string;
  design: string;
  size: string;
  source: "sheet" | "manual";
  note?: string;
  createdAt: number;
}

// ── 의료 일지 ──────────────────────────────────────────────

export interface MedicalLog {
  id: string;
  name: string;
  bu?: string;
  grade?: number;
  classNum?: number;
  symptoms: string;
  medicines: string[];   // 처방한 약 목록
  outcome: string;       // 처리 결과
  note?: string;
  createdAt: number;
}

// ── 현장 등록 ──────────────────────────────────────────────

export interface OnSiteEntry {
  isOnSite: boolean;       // false = 기존 신청자 체크인, true = 현장 추가 등록
  name: string;
  grade: number;
  class: number;
  bu: string;
  gender: string;
  registeredAt: string;
  participantKey?: string; // isOnSite=false 일 때 participants 의 키 (p_0, p_1…)
}
