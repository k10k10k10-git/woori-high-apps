/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ create: vi.fn(), toast: vi.fn() }));
vi.mock("@/lib/db", () => ({ createRetreat: mocks.create }));
vi.mock("@/context/UIContext", () => ({ useUI: () => ({ toast: mocks.toast }) }));

import NewRetreatButton from "./NewRetreatButton";

afterEach(() => { cleanup(); vi.resetAllMocks(); });

it("생성 창에서 선택한 이전 수련회를 전달하고 재시도할 수 있게 선택을 보존한다", async () => {
  mocks.create.mockRejectedValue(new Error("원본에 복제 가능한 이가드 구조가 없습니다."));
  render(<NewRetreatButton
    retreats={[{ id: "old", name: "지난 수련회", year: 2026, sheetId: "", sheetGid: "", createdAt: 0, groupCount: 0 }]}
    hrefAfterCreate={(id) => `/events/${id}/field`}
  />);
  fireEvent.click(screen.getByRole("button", { name: /새 수련회/ }));
  const dialog = within(screen.getByRole("dialog", { name: "새 수련회 만들기" }));
  const source = dialog.getByRole("combobox", { name: /이전 수련회 구조로 시작/ });
  expect(source).toHaveValue("");
  fireEvent.change(dialog.getByRole("textbox", { name: /수련회 이름/ }), { target: { value: "새 수련회" } });
  fireEvent.change(source, { target: { value: "old" } });
  fireEvent.click(dialog.getByRole("button", { name: "만들기" }));

  expect(await dialog.findByRole("alert")).toHaveTextContent("원본에 복제 가능한 이가드 구조가 없습니다.");
  expect(mocks.create).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ name: "새 수련회" }), "old");
  expect(source).toHaveValue("old");
});
