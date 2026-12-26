import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function cssFiles(dir: string): string[] {
  return readdirSync(join(process.cwd(), dir), { recursive: true, encoding: "utf8" })
    .filter((name) => name.endsWith(".css")).map((name) => `${dir}/${name}`);
}
const read = (file: string) => readFileSync(join(process.cwd(), file), "utf8");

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
