export const retreatApplication = {
  title: "2026 고등부 여름수련회",
  dates: "2026-07-24~2026-07-26",
  venue: "대웅경영개발원",
  address: "경기도 용인시 처인구 포곡읍 두계로 72",
  opensAt: "2026-06-21T00:00:00+09:00",
  closesAt: "2026-07-13T00:00:00+09:00",
  fees: [
    { title: "1차 등록", dates: "2026-06-21~2026-07-05", amount: "75,000원" },
    { title: "2차 등록", dates: "2026-07-06~2026-07-12", amount: "80,000원" },
  ],
} as const;

// 원본 신청서의 반 편성. 1부 3학년의 9반과 11반도 원본 번호를 유지한다.
const classesByGroup: Record<string, readonly string[]> = {
  "1-1": ["1", "2", "3", "4", "5", "6", "7", "8", "9"],
  "1-2": ["1", "2", "3", "4", "5", "6", "7"],
  "1-3": ["1", "2", "3", "4", "5", "6", "7", "9", "11"],
  "2-1": ["1", "2", "3", "4", "5", "6", "7", "8", "9"],
  "2-2": ["1", "2", "3", "4", "5", "6", "7", "8", "9"],
  "2-3": ["1", "2", "3", "4", "5", "6", "7"],
};

export function retreatClassOptions(part: string, grade: string) {
  return classesByGroup[`${part}-${grade}`] ?? [];
}

export const applicationDraft = {
  name: "",
  gender: "",
  part: "",
  grade: "",
  classNo: "",
  studentPhone: "",
  guardianPhone: "",
  insurance: "",
  notes: "",
  consent: false,
};

export type ApplicationDraft = typeof applicationDraft;
export type ApplicationStudentDetails = Pick<ApplicationDraft, "name" | "gender" | "part" | "grade" | "classNo" | "studentPhone" | "guardianPhone">;
export type ApplicationField = keyof ApplicationDraft;
export type ApplicationErrors = Partial<Record<ApplicationField, string>>;
export type ApplicationClassChoices = Record<string, Record<string, string>>;
export type RetreatApplicationRecord = ApplicationDraft & {
  id: string;
  submittedAt: number;
};

export const GENDERS = ["남", "여"] as const;
export const PARTS = ["1", "2"] as const;
export const GRADES = ["1", "2", "3"] as const;
export const DECISIONS = ["yes", "no"] as const;
export const APPLICATION_NAME_LIMIT = 40;
export const NOTES_MAX_LENGTH = 500;
export const applicationSteps = [
  { title: "기본 정보·연락처", fields: ["name", "gender", "part", "grade", "classNo", "studentPhone", "guardianPhone"] },
  { title: "보험·기타", fields: ["insurance", "notes"] },
  { title: "제출 확인", fields: ["consent"] },
] as const satisfies readonly { title: string; fields: readonly ApplicationField[] }[];

function normalizeMobile(value: string) {
  return value.trim().replace(/^(010)[ -]?(\d{4})[ -]?(\d{4})$/, "$1-$2-$3");
}

export function formatApplicationMobileInput(value: string) {
  const digits = value.normalize("NFKC").replace(/\D/g, "").slice(0, 11);
  return [digits.slice(0, 3), digits.slice(3, 7), digits.slice(7)].filter(Boolean).join("-");
}

export function normalizeApplication(draft: ApplicationDraft): ApplicationDraft {
  return {
    ...draft,
    ...normalizeApplicationStudent(draft),
    notes: draft.notes.trim(),
  };
}

export function normalizeApplicationStudent({ name, gender, part, grade, classNo, studentPhone, guardianPhone }: ApplicationStudentDetails): ApplicationStudentDetails {
  return {
    name: name.trim(), gender, part, grade, classNo,
    studentPhone: normalizeMobile(studentPhone),
    guardianPhone: normalizeMobile(guardianPhone),
  };
}

export function isApplicationName(name: string) {
  return name.length <= APPLICATION_NAME_LIMIT && /^[\p{L}\p{M} .·'’-]+$/u.test(name) && /\p{L}/u.test(name);
}

export function validateApplicationStudent(draft: ApplicationStudentDetails, classes?: readonly string[]): ApplicationErrors {
  const errors: ApplicationErrors = {};
  const mobile = /^010-\d{4}-\d{4}$/;
  if (!isApplicationName(draft.name)) {
    errors.name = "이름을 40자 이내로 입력해 주세요.";
  }
  if (!GENDERS.some((value) => draft.gender === value)) errors.gender = "성별을 선택해 주세요.";
  if (!PARTS.some((value) => draft.part === value)) errors.part = "부서를 선택해 주세요.";
  if (!GRADES.some((value) => draft.grade === value)) errors.grade = "학년을 선택해 주세요.";
  if (classes ? !classes.includes(draft.classNo) : !/^[1-9]\d?$/.test(draft.classNo)) {
    errors.classNo = classes ? "소속 반을 선택해 주세요." : "소속 반을 입력해 주세요.";
  }
  if (draft.studentPhone !== "없음" && !mobile.test(draft.studentPhone)) errors.studentPhone = "학생 연락처를 입력하거나 ‘학생 휴대전화 없음’을 선택해 주세요.";
  if (!mobile.test(draft.guardianPhone)) errors.guardianPhone = "보호자 연락처를 010-0000-0000 형식으로 입력해 주세요.";
  return errors;
}

export function validateApplication(draft: ApplicationDraft, classes?: readonly string[]): ApplicationErrors {
  const errors = validateApplicationStudent(draft, classes);
  if (!DECISIONS.some((value) => draft.insurance === value)) errors.insurance = "여행자보험 신청 여부를 선택해 주세요.";
  if (draft.notes.length > NOTES_MAX_LENGTH || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(draft.notes)) errors.notes = "기타 사항을 500자 이내로 입력해 주세요.";
  if (/\d{6}[\s‐‑–—-]*\d{7}/.test(draft.notes.normalize("NFKC"))) errors.notes = "기타 사항에서 주민등록번호를 지워 주세요.";
  if (draft.consent !== true) errors.consent = "신청 정보 수집 및 이용에 동의해 주세요.";
  return errors;
}

export function isApplicationDraft(value: unknown): value is ApplicationDraft {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const candidate = value as Record<string, unknown>;
  const fields = Object.entries(applicationDraft);
  return Object.keys(candidate).length === fields.length && fields.every(([field, sample]) =>
    Object.hasOwn(candidate, field) && typeof candidate[field] === typeof sample);
}

export function receiptCode(id: string) {
  return id.slice(0, 8).toUpperCase();
}
