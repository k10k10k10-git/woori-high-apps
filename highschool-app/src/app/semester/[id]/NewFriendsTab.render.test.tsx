/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import NewFriendsTab from "./NewFriendsTab";
import { SemesterEditProvider } from "@/features/semester/EditContext";
import type { NewFriend } from "@/features/semester/types";

const first: NewFriend = { id: "same-id", name: "가상학생1", school: "첫학교", part: "1부", grade: 1, decision: "미정", createdAt: "2026-08-01T00:00:00Z" };
const second: NewFriend = {
  ...first, name: "가상학생2", school: "둘학교", part: "2부", grade: 2, decision: "등록", owner: "가상담당", week1Date: "2026-08-02", week2Date: "2026-08-09",
  assignedClassKey: "2-2-3", rosterSync: { studentId: "nf_same-id", classKey: "2-2-3", syncedAt: "2026-08-10T00:00:00Z" },
};
const props = {
  friends: [first, second],
  getRecordKey: (friend: NewFriend) => `${friend === first ? "2026-1" : "2026-2"}:${friend.id}`,
  getPrivateValue: (friend: NewFriend) => friend === first
    ? { phone: "010-0000-1234" }
    : { phone: "010-0000-5678", teamMemo: "첫 줄\n둘째 줄", pastoralNotes: "가상 심방 메모" },
};

afterEach(cleanup);

function search(query: string) {
  fireEvent.change(screen.getByRole("searchbox", { name: "새친구 검색" }), { target: { value: query } });
}

function renderList(canEdit = true, friends = props.friends) {
  return render(<SemesterEditProvider canEdit={canEdit}><NewFriendsTab {...props} friends={friends} /></SemesterEditProvider>);
}

describe("새친구 지난 기록 — 보기만", () => {
  it("PC 표와 모바일 목록에 같은 결과와 원래 번호를 표시하고 빈 결과를 초기화한다", () => {
    renderList();
    search("2부 둘학교");
    expect(screen.getByRole("status")).toHaveTextContent("검색 결과 1명 / 전체 2명");
    expect(within(screen.getByRole("table")).queryByText("가상학생1")).not.toBeInTheDocument();
    expect(within(screen.getByLabelText("새친구 지난 기록 모바일 목록")).getByText(/No. 2/)).toBeInTheDocument();
    search("없는학생");
    expect(screen.getByText("검색 결과가 없습니다.")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "전체 목록 보기" }));
    expect(screen.getByRole("status")).toHaveTextContent("전체 2명");
    expect(screen.getByRole("searchbox")).toHaveFocus();
  });

  it("쓸 수 있는 역할에게도 등록·고치기·삭제·반영 단추와 입력 칸이 없다", () => {
    renderList();
    // 단추는 이름(지난 기록 열기)뿐이고 입력 칸은 찾기 하나뿐이다.
    expect(new Set(screen.getAllByRole("button").map((button) => button.textContent))).toEqual(new Set(["가상학생1", "가상학생2"]));
    expect(screen.getAllByRole("searchbox")).toHaveLength(1);
    expect(screen.queryAllByRole("textbox")).toHaveLength(0);
    fireEvent.click(within(screen.getByRole("table")).getByRole("button", { name: "가상학생2" }));
    const dialog = screen.getByRole("dialog", { name: "가상학생2 지난 기록" });
    for (const role of ["textbox", "combobox", "checkbox", "radio", "spinbutton"]) expect(within(dialog).queryAllByRole(role)).toHaveLength(0);
    expect(dialog.querySelectorAll("input, select, textarea")).toHaveLength(0);
    expect(within(dialog).getAllByRole("button").map((button) => button.getAttribute("aria-label") ?? button.textContent)).toEqual(["닫기", "닫기"]);
  });

  it("다른 학기에 같은 ID 가 있어도 고른 사람의 기록과 메모를 그대로 보여 준다", () => {
    renderList();
    search("5678");
    fireEvent.click(within(screen.getByRole("table")).getByRole("button", { name: "가상학생2" }));
    const dialog = screen.getByRole("dialog", { name: "가상학생2 지난 기록" });
    const value = (label: string) => within(dialog).getByText(label).nextElementSibling;
    expect(value("본인 연락처")).toHaveTextContent("010-0000-5678");
    expect(value("바나바 담당")).toHaveTextContent("가상담당");
    expect(value("1주차")).toHaveTextContent("2026-08-02");
    expect(value("2주차")).toHaveTextContent("2026-08-09");
    expect(value("배정 반")).toHaveTextContent("2부 2학년 3반");
    expect(value("비고")?.textContent).toBe("첫 줄\n둘째 줄");
    expect(value("교역자 심방·특이사항")).toHaveTextContent("가상 심방 메모");
    expect(value("주소")).toHaveTextContent("-");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("searchbox")).toHaveValue("5678");
  });

  it("출석부에 반영된 사람만 표시하고, 남은 단계를 할 일처럼 보이지 않는다", () => {
    renderList();
    const table = within(screen.getByRole("table"));
    expect(table.getByText("가상학생2").closest("tr")).toHaveTextContent("출석부 반영");
    expect(table.getByText("가상학생1").closest("tr")).not.toHaveTextContent(/출석부 반영|대기|처리중/);
  });

  it("조회 전용 역할에서는 연락처로 검색할 수 없고 지난 기록 창도 열 수 없다", () => {
    renderList(false);
    expect(screen.queryByText(/010-0000/)).not.toBeInTheDocument();
    search("5678");
    expect(screen.getByText("검색 결과가 없습니다.")).toBeInTheDocument();
    search("가상학생2");
    const button = within(screen.getByRole("table")).getByRole("button", { name: "가상학생2" });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("실시간 수정으로 검색 조건에서 벗어난 학생을 결과에서 제거한다", () => {
    const view = renderList();
    search("둘학교");
    view.rerender(<SemesterEditProvider canEdit><NewFriendsTab {...props} friends={[first, { ...second, school: "새학교" }]} /></SemesterEditProvider>);
    expect(screen.getByText("검색 결과가 없습니다.")).toBeInTheDocument();
  });

  it("기록이 하나도 없으면 없다고 알린다", () => {
    renderList(true, []);
    expect(screen.getAllByText("지난 기록이 없습니다.")).toHaveLength(2);
  });
});
