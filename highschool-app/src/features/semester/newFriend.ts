import type { NewFriend, NewFriendPrivate } from "./types";

const digits = (value?: string) => (value ?? "").replace(/\D/g, "");
const normalizedName = (value?: string) => (value ?? "").replace(/\s/g, "").toLocaleLowerCase("ko");

/** 브라우저·서버의 로컬 시간대와 관계없이 한국 기준 입력 날짜를 만든다. */
export function koreaDateInputValue(date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const value = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${value.year}-${value.month}-${value.day}`;
}

/** 이전 레코드는 createdAt의 한국 날짜를 등록일로 보여 주어 별도 마이그레이션 없이 호환한다. */
export function newFriendRegisteredDate(friend: Pick<NewFriend, "registeredDate" | "createdAt">): string {
  if (friend.registeredDate) return friend.registeredDate;
  const created = new Date(friend.createdAt);
  return Number.isNaN(created.getTime()) ? friend.createdAt.slice(0, 10) : koreaDateInputValue(created);
}

/** 출석부에 들어간 새친구인가. 출석부 연결이 생기기 전의 giftDate 기록도 완료로 읽는다. */
export function isNewFriendOnRoster(friend: Pick<NewFriend, "rosterSync" | "giftDate">): boolean {
  return Boolean(friend.rosterSync || friend.giftDate);
}

export function formatKoreanPhone(value?: string): string {
  const number = digits(value).slice(0, 11);
  if (!number) return "";
  if (number.startsWith("02")) {
    if (number.length <= 2) return number;
    if (number.length <= 5) return `${number.slice(0, 2)}-${number.slice(2)}`;
    if (number.length <= 9) return `${number.slice(0, 2)}-${number.slice(2, 5)}-${number.slice(5)}`;
    return `${number.slice(0, 2)}-${number.slice(2, 6)}-${number.slice(6)}`;
  }
  if (number.length <= 3) return number;
  if (number.length <= 7) return `${number.slice(0, 3)}-${number.slice(3)}`;
  if (number.length <= 10) return `${number.slice(0, 3)}-${number.slice(3, 6)}-${number.slice(6)}`;
  return `${number.slice(0, 3)}-${number.slice(3, 7)}-${number.slice(7)}`;
}

export function formatClassLabel(classKey?: string): string {
  if (!classKey) return "미배정";
  const match = classKey.match(/^(\d+)-(\d+)-(\d+)$/);
  return match ? `${match[1]}부 ${match[2]}학년 ${match[3]}반` : classKey;
}

export function formatNewFriendGrade(grade?: number): string {
  return grade && grade > 0 ? `${grade}학년` : "학년 미입력";
}

/** 목록에 보이는 정보만 검색한다. 연락처는 조회 권한이 있을 때만 호출자가 전달한다. */
export function matchesNewFriendSearch(friend: NewFriend, query: string, priv?: NewFriendPrivate): boolean {
  const normalize = (value?: string) => normalizedName((value ?? "").normalize("NFKC").replace(/[()-]/g, ""));
  const terms = query.trim().split(/\s+/).map(normalize).filter(Boolean);
  if (terms.length === 0) return true;
  const fields = [
    friend.name, friend.school, friend.owner, friend.part, formatNewFriendGrade(friend.grade),
    friend.decision, formatClassLabel(friend.assignedClassKey), isNewFriendOnRoster(friend) ? "출석부 반영" : "",
    newFriendRegisteredDate(friend), friend.week1Date, friend.week2Date,
    priv?.phone, priv?.parentPhone,
  ].map(normalize);
  return terms.every((term) => fields.some((field) => field.includes(term)));
}
