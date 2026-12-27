/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import ToolMenu from "./ToolMenu";

afterEach(cleanup);

function setup() {
  const run = vi.fn();
  render(<><ToolMenu label="내보내기"><button type="button" onClick={run}>PDF</button></ToolMenu><p>바깥</p></>);
  const summary = screen.getByText("내보내기");
  const menu = summary.closest("details")!;
  menu.open = true;
  return { run, summary, menu };
}

it("항목을 고르면 실행하고 닫으며 포커스를 이름표에 남긴다", () => {
  const { run, summary, menu } = setup();
  fireEvent.click(screen.getByRole("button", { name: "PDF" }));
  expect(run).toHaveBeenCalledOnce();
  expect(menu.open).toBe(false);
  expect(summary).toHaveFocus();
});

it("ESC와 바깥 누르기로 닫는다", () => {
  const { menu } = setup();
  fireEvent.keyDown(screen.getByRole("button", { name: "PDF" }), { key: "Escape" });
  expect(menu.open).toBe(false);
  menu.open = true;
  fireEvent.pointerDown(screen.getByText("바깥"));
  expect(menu.open).toBe(false);
});
