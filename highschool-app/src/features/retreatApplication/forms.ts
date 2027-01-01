import { readApplicationDates } from "./dates";

export const retreatNameField = { key: "retreatName", label: "수련회 이름", max: 100 } as const;
export const titleAccentField = { key: "titleAccent", label: "강조 문구", max: 100 } as const;
export const defaultTitleAccentColor = "#146c94";
/** 2027-01-01 이전 기본색. 직접 고른 색이 아니라 저장할 때 함께 들어간 값이라 새 기본색으로 읽는다. */
const formerDefaultAccentColor = "#006451";

function linearChannel(channel: number) {
  const value = channel / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

// 배경에 강조색을 8% 섞은 영역에서도 작은 글자의 대비를 4.5:1 이상 유지한다.
const accentLuminanceLimit = (linearChannel(231) + 0.05) / 4.5 - 0.05;

export function applicationAccent(color?: string) {
  if (!color || color === defaultTitleAccentColor || color === formerDefaultAccentColor) return undefined;
  const weights = [0.2126, 0.7152, 0.0722];
  let channels = [1, 3, 5].map(index => Number.parseInt(color.slice(index, index + 2), 16));
  const luminance = () => channels.reduce((total, channel, i) => total + weights[i] * linearChannel(channel), 0);
  while (luminance() > accentLuminanceLimit) channels = channels.map(channel => Math.floor(channel * 0.9));
  return "#" + channels.map(channel => channel.toString(16).padStart(2, "0")).join("");
}

export const eventFields = [
  { key: "title", label: "제목", max: 100 },
  { key: "scripture", label: "성구", max: 400 },
  { key: "dates", label: "일정", max: 4000 },
  { key: "venue", label: "장소", max: 120 },
  { key: "address", label: "주소", max: 240 },
] as const;

export const registrationPeriodFields = [
  { key: "firstRegistrationPeriod", label: "1차 등록기간", max: 400 },
  { key: "secondRegistrationPeriod", label: "2차 등록기간", max: 400 },
] as const;
export const registrationRounds = [
  { label: "1차", deadline: { key: "firstRegistrationDeadline", label: "1차 마감일", max: 10 }, fee: { key: "firstRegistrationFee", label: "1차 회비", max: 15 } },
  { label: "2차", deadline: { key: "secondRegistrationDeadline", label: "2차 마감일", max: 10 }, fee: { key: "secondRegistrationFee", label: "2차 회비", max: 15 } },
] as const;

export const paymentAccountField = { key: "paymentAccount", label: "입금 계좌", max: 160 } as const;
const commonFields = [...eventFields, paymentAccountField] as const;
const roundFields = registrationRounds.flatMap(({ deadline, fee }) => [deadline, fee]);
export const formFields = [...eventFields, ...roundFields, paymentAccountField] as const;
const periodFields = [...eventFields, ...registrationPeriodFields, paymentAccountField] as const;
const legacyFields = [...eventFields, { key: "paymentSchedule", label: "입금 일정", max: 800 }, paymentAccountField] as const;

type ScheduledFormDetails = Record<(typeof formFields)[number]["key"], string>;
export type RetreatFormDetails = ScheduledFormDetails & { retreatName: string; titleAccent: string; titleAccentColor: string; posterId?: string };
export type PublishedRetreatFormDetails = (ScheduledFormDetails
  | Record<(typeof periodFields)[number]["key"], string>
  | Record<(typeof legacyFields)[number]["key"], string>) & { retreatName?: string; titleAccent?: string; titleAccentColor?: string; posterId?: string };

export const isRetreatId = (value: unknown): value is string =>
  typeof value === "string" && /^[a-z\d_-]{1,128}$/i.test(value);
export const isApplicationId = (value: unknown): value is string =>
  typeof value === "string" && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value);
export const isPosterId = (value: unknown): value is string =>
  typeof value === "string" && /^[a-f0-9]{64}$/.test(value);

function readFields<Key extends string>(value: unknown, definitions: readonly { key: Key; max: number }[]): Record<Key, string> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const entry = value as Record<string, unknown>;
  const fields = definitions.map(({key, max}) => {
    const field = entry[key];
    return [key, typeof field === "string" && field.length <= max ? field.trim() : ""] as const;
  });
  if (fields.some(([, value]) => !value || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value))) return null;
  return Object.fromEntries(fields) as Record<Key, string>;
}

function readScheduledFormDetails(value: unknown): ScheduledFormDetails | null {
  const details = readFields(value, formFields);
  if (!details || registrationRounds.some(({ deadline, fee }) =>
    readApplicationDates(details[deadline.key])?.[0] !== details[deadline.key] || !/^\d+$/.test(details[fee.key]),
  )) return null;
  return details;
}

export function readTitleAccent(value: unknown, title: string): string | null {
  const raw = (value as { titleAccent?: unknown } | null)?.titleAccent;
  if (raw === undefined || (typeof raw === "string" && !raw.trim())) return "";
  const accent = readFields(value, [titleAccentField])?.titleAccent;
  return accent && title.includes(accent) ? accent : null;
}

function readTitleAccentColor(value: unknown): string {
  const color = (value as { titleAccentColor?: unknown } | null)?.titleAccentColor;
  const picked = typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color) ? color.toLowerCase() : defaultTitleAccentColor;
  return picked === formerDefaultAccentColor ? defaultTitleAccentColor : picked;
}

export function readFormDetails(value: unknown): RetreatFormDetails | null {
  const details = readScheduledFormDetails(value);
  const name = readFields(value, [retreatNameField]);
  if (!details || !name) return null;
  const titleAccent = readTitleAccent(value, details.title);
  return titleAccent === null ? null : { ...details, titleAccent, titleAccentColor: readTitleAccentColor(value), ...name };
}

export function readEditedFormDetails(values: Record<string, unknown>, original: PublishedRetreatFormDetails): PublishedRetreatFormDetails | null {
  if ("firstRegistrationDeadline" in original || roundFields.some(({ key }) => values[key])) {
    return readFormDetails(values);
  }
  const common = readFields(values, commonFields);
  const name = readFields(values, [retreatNameField]);
  if (!common || !name) return null;
  const titleAccent = readTitleAccent(values, common.title);
  return titleAccent === null ? null : { ...original, ...common, titleAccent, titleAccentColor: readTitleAccentColor(values), ...name };
}

export function readPublishedFormDetails(value: unknown): PublishedRetreatFormDetails | null {
  const details = value && typeof value === "object" && roundFields.some(({ key }) => Object.hasOwn(value, key))
    ? readScheduledFormDetails(value)
    : readFields(value, periodFields) ?? readFields(value, legacyFields);
  const posterId = (value as { posterId?: unknown } | null)?.posterId;
  return details ? {
    ...details,
    titleAccent: readTitleAccent(value, details.title) ?? "",
    titleAccentColor: readTitleAccentColor(value),
    ...readFields(value, [retreatNameField]),
    ...(isPosterId(posterId) ? { posterId } : {}),
  } : null;
}

export function readPublishedApplication(value: unknown) {
  const details = readPublishedFormDetails(value);
  const form = value as { open?: unknown; deleted?: unknown } | null;
  if (!details || form?.deleted === true) return null;
  return { details, open: form?.open === true };
}

export const retreatFormsPath = (retreatId: string) => `retreatsPrivate/${retreatId}/applicationForms`;
export const retreatFormPath = (retreatId: string, formId: string) => `${retreatFormsPath(retreatId)}/${formId}`;
export const formResponsesPath = (retreatId: string, formId: string) => `retreatsPrivate/${retreatId}/applicationResponses/${formId}`;
export const teacherAttendanceResponsesPath = (retreatId: string, formId: string) => `retreatsPrivate/${retreatId}/teacherAttendanceResponses/${formId}`;
export const teacherAttendanceSheetPath = (retreatId: string) => `retreatsPrivate/${retreatId}/teacherAttendanceSheetId`;
export const applicationResponseSheetPath = (retreatId: string) => `retreatsPrivate/${retreatId}/applicationResponseSheetId`;
export const formLink = (retreatId: string, formId: string) => `/retreat/apply/${encodeURIComponent(retreatId)}/${encodeURIComponent(formId)}`;
export const teacherAttendanceLink = (retreatId: string, formId: string) => `${formLink(retreatId, formId)}/teacher-attendance`;
