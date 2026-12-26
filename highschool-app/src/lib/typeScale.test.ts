import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { TYPE_SCALE_BOOT_SCRIPT, usesRoleScale } from "./typeScale";

function cssFiles(dir: string): string[] {
  return readdirSync(join(process.cwd(), dir), { recursive: true, encoding: "utf8" })
    .filter((name) => name.endsWith(".css")).map((name) => `${dir}/${name}`);
}
const read = (file: string) => readFileSync(join(process.cwd(), file), "utf8");

describe("화면 위계 스위치", () => {
  it.each(["/", "/teams", "/teams/praise/terms/2026-2/roster", "/sunday-ministry/admin", "/semester/2026-2", "/operations/accounts", "/training", "/events", "/events/a1/administration", "/retreat/a1"])("%s 는 켠다", (path) => {
    expect(usesRoleScale(path)).toBe(true);
  });

  it.each(["/events/a1/field", "/events/a1/programs", "/retreat/a1/field", "/retreat/a1/programs/x", "/retreat/apply", "/retreat/apply/a/b"])("%s 는 아직 켜지 않는다", (path) => {
    expect(usesRoleScale(path)).toBe(false);
  });

  it("비슷한 이름의 다른 경로는 켜지 않는다", () => {
    expect(usesRoleScale("/teamsheet")).toBe(false);
  });

  it("첫 그림 스크립트가 같은 판정을 한다", () => {
    for (const path of ["/", "/teams", "/teams/praise", "/teamsheet", "/unknown", "/events", "/retreat/a1", "/events/a1/field", "/retreat/a1/programs/x", "/retreat/apply/a/b"]) {
      const dataset: Record<string, string> = {};
      new Function("location", "document", TYPE_SCALE_BOOT_SCRIPT)({ pathname: path }, { documentElement: { dataset } });
      expect(dataset.typeScale === "roles", path).toBe(usesRoleScale(path));
    }
  });
});

describe("글자 역할 계약", () => {
  it("화면 CSS는 글자 크기를 숫자로만 적지 않고 역할로 고른다", () => {
    const violations = cssFiles("src").filter((file) => !file.endsWith("type-roles.css")).flatMap((file) =>
      (read(file).match(/font-size:\s*[\d.]+(?:px|rem)\s*[;}!]/g) ?? []).map((hit) => `${file}: ${hit}`));
    expect(violations, "var(--role-meta|sub|body|card|section|page|metric)를 쓸 것").toEqual([]);
  });

  it("가장 작은 역할은 13px이다", () => {
    const rems = [...read("src/app/type-roles.css").matchAll(/--role-(?:metric|page|section|card|body|sub|meta):\s*([\d.]+)rem/g)].map((m) => Number(m[1]) * 16);
    expect(rems).toHaveLength(10);
    expect(Math.min(...rems)).toBe(13);
  });
});
