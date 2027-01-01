import { describe, expect, it } from "vitest";
import {
  formatClassLabel,
  formatKoreanPhone,
  formatNewFriendGrade,
  isNewFriendOnRoster,
  koreaDateInputValue,
  matchesNewFriendSearch,
  newFriendRegisteredDate,
} from "./newFriend";
import type { NewFriend } from "./types";

const friend = (partial: Partial<NewFriend> = {}): NewFriend => ({
  id: "2026_new_1",
  name: "새친구",
  part: "1부",
  grade: 1,
  decision: "미정",
  createdAt: "2026-08-11T00:00:00.000Z",
  ...partial,
});

describe("새친구 지난 기록 표시", () => {
  it("등록일은 수정값을 우선하고 기존 기록은 생성 시각의 한국 날짜로 보완한다", () => {
    expect(koreaDateInputValue(new Date("2026-08-29T15:30:00.000Z"))).toBe("2026-08-30");
    expect(newFriendRegisteredDate(friend({ createdAt: "2026-08-29T15:30:00.000Z" }))).toBe("2026-08-30");
    expect(newFriendRegisteredDate(friend({ registeredDate: "2026-08-28" }))).toBe("2026-08-28");
  });

  it("출석부에 들어간 기록과 예전 선물 기록만 완료로 읽는다", () => {
    expect(isNewFriendOnRoster(friend())).toBe(false);
    expect(isNewFriendOnRoster(friend({ decision: "등록", week2Date: "2026-08-09", assignedClassKey: "2-1-9" }))).toBe(false);
    expect(isNewFriendOnRoster(friend({ rosterSync: { studentId: "nf_1", classKey: "2-1-9", syncedAt: "now" } }))).toBe(true);
    expect(isNewFriendOnRoster(friend({ giftDate: "2026-08-16" }))).toBe(true);
  });

  it("연락처와 반을 읽기 좋은 형식으로 표시한다", () => {
    expect(formatKoreanPhone("01011112222")).toBe("010-1111-2222");
    expect(formatKoreanPhone("0311234567")).toBe("031-123-4567");
    expect(formatClassLabel("2-1-9")).toBe("2부 1학년 9반");
    expect(formatNewFriendGrade(2)).toBe("2학년");
    expect(formatNewFriendGrade(0)).toBe("학년 미입력");
  });
});

describe("새친구 목록 검색", () => {
  const target = friend({ name: "김 하늘", school: "우리High학교", owner: "이교사", part: "2부", grade: 2 });

  it("이름 일부와 공백·영문 대소문자를 무시하고 검색한다", () => {
    expect(matchesNewFriendSearch(target, " 김하늘 ")).toBe(true);
    expect(matchesNewFriendSearch(target, "하늘")).toBe(true);
    expect(matchesNewFriendSearch(target, "high")).toBe(true);
    expect(matchesNewFriendSearch(target, "없는학생")).toBe(false);
    expect(matchesNewFriendSearch(target, "   ")).toBe(true);
  });

  it("여러 조건은 같은 학생의 서로 다른 필드에서도 모두 일치해야 한다", () => {
    expect(matchesNewFriendSearch(target, "2부 2학년 이교사")).toBe(true);
    expect(matchesNewFriendSearch(target, "2부 1학년")).toBe(false);
    expect(matchesNewFriendSearch(target, "하늘 다른학교")).toBe(false);
  });

  it("화면에 보이는 '출석부 반영'으로 찾고, 보이지 않는 단계 이름으로는 찾지 않는다", () => {
    const done = friend({ rosterSync: { studentId: "nf_1", classKey: "2-1-9", syncedAt: "now" } });
    expect(matchesNewFriendSearch(done, "출석부 반영")).toBe(true);
    expect(matchesNewFriendSearch(target, "출석부 반영")).toBe(false);
    for (const hidden of ["대기", "처리중", "완료"]) expect(matchesNewFriendSearch(done, hidden)).toBe(false);
  });

  it("전달된 본인·보호자 연락처를 하이픈 유무와 무관하게 검색한다", () => {
    const priv = { phone: "010-0000-1234", parentPhone: "01000005678" };
    expect(matchesNewFriendSearch(target, "01000001234", priv)).toBe(true);
    expect(matchesNewFriendSearch(target, "010-0000-5678", priv)).toBe(true);
    expect(matchesNewFriendSearch(target, "하늘 5678", priv)).toBe(true);
    expect(matchesNewFriendSearch(target, "5678")).toBe(false);
  });

  it("목록에 표시하지 않는 심방·가족 메모와 주소는 검색에 포함하지 않는다", () => {
    expect(matchesNewFriendSearch(target, "민감내용", {
      pastoralNotes: "민감내용", familyNotes: "민감내용", teamMemo: "민감내용", address: "민감내용",
    })).toBe(false);
  });

  it("같은 ID의 다른 학생도 각각의 원본 정보로 검색한다", () => {
    const other = friend({ name: "박바다", school: "새학교" });
    expect([target, other].filter((item) => matchesNewFriendSearch(item, "바다"))).toEqual([other]);
  });
});
