/** @vitest-environment jsdom */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { MinistryRoles } from "@/features/portal/accessPolicy";

const mocks = vi.hoisted(() => ({
  team: "worship", query: "",
  auth: { user: { uid: "pastor" } as { uid: string } | null, loading: false, roleError: null, roles: { semester: "pastor", retreat: "none" } as MinistryRoles, teamMemberships: {}, canSearchOfficialRoster: true },
}));
vi.mock("next/navigation", () => ({ useParams: () => ({ team: mocks.team }), useSearchParams: () => new URLSearchParams(mocks.query), useRouter: () => ({ push: vi.fn() }), notFound: () => { throw new Error("not found"); } }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("@/context/AuthContext", () => ({ useAuth: () => mocks.auth }));
vi.mock("@/features/sundayMinistry/db", () => { const wait = () => () => {}; return { subscribeSundayAdminChanges: wait, subscribeSundayNewFriends: wait, subscribeSundayNewFriendsPrivate: wait }; });
vi.mock("@/features/sundayMinistry/SundayMinistryTabs", () => ({ AdminChangesTab: () => null, RegistrationStatusTab: () => null }));
vi.mock("@/features/sundayMinistry/AttendanceBookTab", () => ({ default: () => null }));
vi.mock("@/features/sundayWorship/WorshipDocsTab", () => ({ default: () => null }));
vi.mock("@/features/sundayWorship/WorshipDutyTab", () => ({ default: () => null }));
vi.mock("@/features/sundayWorship/WorshipSeatingTab", () => ({ default: () => null }));
vi.mock("@/app/semester/[id]/NewFriendsTab", () => ({ default: () => null }));

import Loading from "./loading";
import Page from "./page";

afterEach(() => { cleanup(); mocks.team = "worship"; mocks.query = ""; Object.assign(mocks.auth, { user: { uid: "pastor" }, loading: false }); });

function header(container: HTMLElement) {
  return {
    text: container.querySelector("header")?.textContent,
    classes: [...container.querySelectorAll("header div, header h1, header label, header select")].map((node) => node.className),
    tabs: [...container.querySelectorAll("header [role=tab]")].map((tab) => [tab.textContent, tab.getAttribute("aria-selected"), tab.className]),
    team: container.querySelector("select")?.value,
  };
}

it.each([["worship", ""], ["worship", "예배 담당표"], ["barnabas", ""], ["admin", "연간 회계"], ["praise", ""], ["media", ""]])("%s 팀(탭 %s) 로딩 화면은 실제 화면과 머리글·탭이 같다", async (team, tab) => {
  mocks.team = team;
  mocks.query = tab ? `tab=${encodeURIComponent(tab)}` : "";
  const loading = header(render(<Loading />).container);
  cleanup();
  const page = header(render(await Page({ params: Promise.resolve({ team }), searchParams: Promise.resolve(tab ? { tab } : {}) })).container);
  expect(loading.text).toBeTruthy();
  expect(loading).toEqual(page);
});

it("찬양팀은 찬양 화면과 같은 첫 안내를 보인다", () => {
  mocks.team = "praise";
  render(<Loading />);
  expect(screen.getByRole("status")).toHaveTextContent("찬양팀 화면을 불러오고 있습니다…");
});

it("로그인 확인 전에는 권한 확인 안내만 보인다", () => {
  Object.assign(mocks.auth, { user: null, loading: true });
  const { container } = render(<Loading />);
  expect(container).toHaveTextContent("예배팀 주간·주일 업무 권한을 확인하고 있습니다");
  expect(container.querySelector("header")).toBeNull();
});
