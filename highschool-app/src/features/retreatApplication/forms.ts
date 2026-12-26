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
export const paymentAccountField = { key: "paymentAccount", label: "입금 계좌", max: 160 } as const;
export const formFields = [...eventFields, ...registrationPeriodFields, paymentAccountField] as const;
export const legacyFields = [...eventFields, { key: "paymentSchedule", label: "입금 일정", max: 800 }, paymentAccountField] as const;

export type RetreatFormDetails = Record<(typeof formFields)[number]["key"], string>;
export type PublishedRetreatFormDetails = RetreatFormDetails | Record<(typeof legacyFields)[number]["key"], string>;

export const isRetreatId = (value: unknown): value is string =>
  typeof value === "string" && /^[a-z\d_-]{1,128}$/i.test(value);
export const isApplicationId = (value: unknown): value is string =>
  typeof value === "string" && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value);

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

export function readFormDetails(value: unknown): RetreatFormDetails | null {
  return readFields(value, formFields);
}

export function readPublishedFormDetails(value: unknown): PublishedRetreatFormDetails | null {
  return readFormDetails(value) ?? readFields(value, legacyFields);
}

export const retreatFormsPath = (retreatId: string) => `retreatsPrivate/${retreatId}/applicationForms`;
export const retreatFormPath = (retreatId: string, formId: string) => `${retreatFormsPath(retreatId)}/${formId}`;
export const formResponsesPath = (retreatId: string, formId: string) => `retreatsPrivate/${retreatId}/applicationResponses/${formId}`;
export const formLink = (retreatId: string, formId: string) => `/retreat/apply/${encodeURIComponent(retreatId)}/${encodeURIComponent(formId)}`;
