/** @vitest-environment jsdom */
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import ModalScrollManager from "./ModalScrollManager";

beforeEach(() => vi.stubGlobal("scrollTo", vi.fn()));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("열린 창이 숨긴 화면에만 남아 있으면 문서 스크롤을 잠그지 않는다", async () => {
  const page = (hidden: boolean) => <><ModalScrollManager /><main hidden={hidden}><div role="dialog" aria-modal="true" /></main></>;
  const view = render(page(false));
  await waitFor(() => expect(document.body.style.position).toBe("fixed"));
  view.rerender(page(true));
  await waitFor(() => expect(document.body.style.position).toBe(""));
  view.rerender(page(false));
  await waitFor(() => expect(document.body.style.position).toBe("fixed"));
});
