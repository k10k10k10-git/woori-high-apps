import { expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ notFound: vi.fn(() => { throw new Error("404"); }) }));
vi.mock("@/features/teams/TeamWorkspace", () => ({ default: () => null }));

import { SUNDAY_MINISTRY_TEAMS } from "@/features/portal/featureCatalog";
import * as route from "./page";

it("정해진 팀 주소를 모두 빌드 때 만들고 그 밖의 주소는 404로 둔다", async () => {
  const { generateStaticParams, dynamicParams } = route as { generateStaticParams?: () => { team: string }[]; dynamicParams?: boolean };
  expect(generateStaticParams?.()).toEqual(SUNDAY_MINISTRY_TEAMS.map(({ key }) => ({ team: key })));
  expect(dynamicParams).toBe(false);
  await expect(route.default({ params: Promise.resolve({ team: "nope" }) })).rejects.toThrow("404");
});

it("정적 결과에는 팀 키만 넘기고 권한 판정은 클라이언트 화면에 맡긴다", async () => {
  const page = await route.default({ params: Promise.resolve({ team: "praise" }) });
  expect(page.props).toEqual({ teamKey: "praise" });
});
