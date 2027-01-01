/** @vitest-environment jsdom */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createEvent, fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import RetreatApplyLayout, { viewport } from "./layout";

it("신청서와 교사 참석확인서는 휴대폰 확대를 막는 틀 안에서 열린다", () => {
  expect(viewport).toMatchObject({ initialScale: 1, maximumScale: 1, userScalable: false });
  render(<RetreatApplyLayout>신청서</RetreatApplyLayout>);
  expect(screen.getByText("신청서").className).toContain("zoomLock");
  const css = readFileSync(resolve(process.cwd(), "src/app/retreat/apply/zoomLock.module.css"), "utf8");
  expect(css).toMatch(/pointer: coarse[\s\S]*html:has\(\.zoomLock\) \* \{ touch-action: pan-x pan-y; \}/);
});

it("두 손가락 손짓이 만든 누르기만 버리고 보통 누르기와 PC의 ⌘ 누르기는 그대로 둔다", () => {
  render(<RetreatApplyLayout><label><input type="radio" name="part" />1부</label><input aria-label="이름" /></RetreatApplyLayout>);
  const radio = screen.getByRole("radio");
  const name = screen.getByLabelText("이름");
  const touch = (count: number) => fireEvent(window, Object.assign(new Event("touchstart"), { touches: Array(count) }));

  touch(2);
  const down = createEvent.mouseDown(name, { metaKey: true });
  fireEvent(name, down);
  expect(down.defaultPrevented).toBe(true);
  fireEvent.click(radio, { metaKey: true });
  expect(radio).not.toBeChecked();

  touch(1);
  fireEvent.click(radio);
  expect(radio).toBeChecked();

  const pc = createEvent.mouseDown(name, { metaKey: true });
  fireEvent(name, pc);
  expect(pc.defaultPrevented).toBe(false);
});
