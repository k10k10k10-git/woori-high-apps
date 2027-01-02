/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import PostsView from "./PostsView";
import type { IguardPost } from "@/features/iguard/lib/types";

const mocks = vi.hoisted(() => ({
  saveIguardPost: vi.fn(),
  deleteIguardPost: vi.fn(),
  updateIguardPostFields: vi.fn(),
  toast: vi.fn(),
}));
vi.mock("@/features/iguard/lib/db", () => mocks);
vi.mock("@/context/UIContext", () => ({ useUI: () => ({ toast: mocks.toast, uiConfirm: vi.fn() }) }));

const posts: IguardPost[] = [
  { id: "a", area: "교회", name: "1층" },
  { id: "b", area: "수련회장", name: "1층 벨보이" },
  { id: "c", area: "교회 ", name: "602호 뒷정리 담당" },
  { id: "d", name: "이동 지원" },
];
afterEach(() => { cleanup(); vi.clearAllMocks(); });

it("떨어져 있던 같은 구역의 행을 모아 구역 제목을 한 셀로 내림 병합한다", () => {
  render(<PostsView retreatId="test" posts={posts} />);
  const church = screen.getByRole("rowheader", { name: "교회" });
  expect(church.getAttribute("rowspan")).toBe("2");
  expect(church.getAttribute("scope")).toBe("rowgroup");
  const group = within(church.closest("tbody")!);
  expect(group.getByRole("textbox", { name: "1층 이름" })).toBeTruthy();
  expect(group.getByRole("textbox", { name: "602호 뒷정리 담당 이름" })).toBeTruthy();
  expect(group.queryByRole("textbox", { name: "1층 벨보이 이름" })).toBeNull();
  expect(screen.getByRole("rowheader", { name: "미지정" })).toBeTruthy();
});

it("구역 변경은 선택한 포스트에만 저장하고 저장된 구역으로 다시 묶는다", async () => {
  const savedPosts = posts.map(post => post.id === "a" ? { ...post, area: "수련회장" } : post);
  const { rerender } = render(<PostsView retreatId="test" posts={posts} />);
  fireEvent.click(screen.getByRole("button", { name: "1층 구역 변경" }));
  const area = screen.getByRole("combobox", { name: "1층 구역" });
  expect(within(area).getAllByRole("option").map(option => option.textContent)).toEqual([
    "미지정", "교회", "수련회장", "새 구역 직접 입력",
  ]);
  fireEvent.change(area, { target: { value: "area:수련회장" } });
  expect(screen.getByRole("rowheader", { name: "교회" }).getAttribute("rowspan")).toBe("2");
  fireEvent.click(screen.getByRole("button", { name: "변경 1개 저장" }));
  await waitFor(() => expect(mocks.updateIguardPostFields).toHaveBeenCalledWith("test", { a: { area: "수련회장" } }));
  rerender(<PostsView retreatId="test" posts={savedPosts} />);
  expect(screen.getByRole("rowheader", { name: "수련회장" }).getAttribute("rowspan")).toBe("2");
  expect(within(screen.getByRole("rowheader", { name: "수련회장" }).closest("tbody")!).getByRole("textbox", { name: "1층 이름" })).toBeTruthy();
});

it("새 구역을 직접 입력하고 저장하면 새 구역 셀이 생긴다", async () => {
  const { rerender } = render(<PostsView retreatId="test" posts={posts} />);
  const toggle = screen.getByRole("button", { name: "1층 구역 변경" });
  fireEvent.click(toggle);
  fireEvent.change(screen.getByRole("combobox", { name: "1층 구역" }), { target: { value: "custom" } });
  expect(screen.getByRole("button", { name: "모두 저장됨" }).hasAttribute("disabled")).toBe(true);
  fireEvent.change(screen.getByRole("textbox", { name: "1층 새 구역 이름" }), { target: { value: "본관 " } });
  fireEvent.click(toggle);
  fireEvent.click(toggle);
  expect((screen.getByRole("textbox", { name: "1층 새 구역 이름" }) as HTMLInputElement).value).toBe("본관 ");
  fireEvent.click(screen.getByRole("button", { name: "변경 1개 저장" }));
  await waitFor(() => expect(mocks.updateIguardPostFields).toHaveBeenCalledWith("test", { a: { area: "본관" } }));
  rerender(<PostsView retreatId="test" posts={posts.map(post => post.id === "a" ? { ...post, area: "본관" } : post)} />);
  expect(screen.getByRole("rowheader", { name: "본관" })).toBeTruthy();
});
