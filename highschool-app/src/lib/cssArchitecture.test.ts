import { readdirSync, readFileSync, statSync } from "node:fs";
import { resolve, join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (file: string) => readFileSync(resolve(process.cwd(), file), "utf8");

describe("CSS architecture", () => {
  it("keeps theme and interaction compatibility outside the global foundation", () => {
    const layout = read("src/app/layout.tsx");
    expect(layout).toContain('import "./theme-compat.css"');
    expect(layout).toContain('import "./interaction-controls.css"');
    expect(layout).toContain('import "./portal-surfaces.css"');
    expect(read("src/app/globals.css").split("\n").length).toBeLessThan(2_350);
  });

  // 리디자인마다 "20XX redesign" 섹션을 globals.css 아래에 덧붙이면, 같은 클래스가
  // 본문과 지층 두 곳에서 정의되어 어느 규칙이 이기는지 알 수 없게 된다.
  // 2026-09-03에 마지막 지층("2026 Preserve redesign")을 표면 파일로 접어 없앴다.
  it("globals.css에 리디자인 지층을 쌓지 않는다", () => {
    const css = read("src/app/globals.css");
    expect(css, "리디자인 규칙은 globals가 아니라 해당 표면 파일(portal-surfaces.css 등)에 둘 것")
      .not.toMatch(/redesign|리디자인 지층/i);
  });

  it("limits important overrides to compatibility boundaries", () => {
    const globalCount = read("src/app/globals.css").match(/!important/g)?.length ?? 0;
    const themeCount = read("src/app/theme-compat.css").match(/!important/g)?.length ?? 0;
    expect(globalCount).toBeLessThanOrEqual(20);
    expect(themeCount).toBeLessThanOrEqual(50);
  });
});

// ════════════════════════════════════════════════════════════
// 색 계약 (2026-09-02 신설)
//
// 이 저장소는 두 계보가 합쳐진 결과다 — 학생 출석부 계열의 "CSS 변수 디자인
// 시스템"과 수련회 계열의 Tailwind. 그래서 화면에서 색을 쓰는 방법이 두 가지가
// 되었고, Tailwind 임의값(bg-[#edf4ff])이 섞이면 다크 대응이 토큰 재정의로
// 따라오지 못해 theme-compat.css가 !important로 덮어야 했다.
//
// 규칙은 하나다: **화면(TSX)에서 색을 임의값 hex로 박지 않는다.**
//   · 팔레트 유틸리티(bg-amber-50 등)는 theme-compat.css가 다크로 리매핑한다 — 허용
//   · var(--token) 참조도 허용
//   · `[#rrggbb]` 형태만 금지. 색은 CSS 파일에서 토큰으로 정한다.
// ════════════════════════════════════════════════════════════

function tsxFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(join(process.cwd(), dir))) {
    const rel = `${dir}/${entry}`;
    if (statSync(join(process.cwd(), rel)).isDirectory()) { out.push(...tsxFiles(rel)); continue; }
    if (entry.endsWith(".tsx") && !entry.endsWith(".test.tsx")) out.push(rel);
  }
  return out;
}

/** 색을 임의값으로 박는 Tailwind 유틸리티. 배경·글자·테두리·그라디언트·링·SVG. */
const ARBITRARY_COLOR = /\b(?:bg|text|border|from|via|to|ring|fill|stroke|decoration|outline|shadow|accent|caret|divide)-\[#[0-9a-fA-F]{3,8}\]/g;

describe("색 계약", () => {
  const files = tsxFiles("src");

  it("화면을 실제로 수집한다", () => {
    expect(files.length).toBeGreaterThan(100);
  });

  it("화면(TSX)에 임의값 hex 색이 없다 — 색은 CSS 토큰으로 정한다", () => {
    const violations: string[] = [];
    for (const file of files) {
      const hits = readFileSync(join(process.cwd(), file), "utf8").match(ARBITRARY_COLOR);
      if (hits) violations.push(`${file}: ${[...new Set(hits)].join(", ")}`);
    }
    expect(
      violations,
      `\n화면에 임의값 색이 있다. globals.css의 --color-*·--tone-* 토큰을 골라\n` +
      `컴포넌트 클래스(portal-surfaces.css 등)에서 참조하도록 옮길 것.\n${violations.join("\n")}\n`,
    ).toEqual([]);
  });

  it("의미 색 토큰은 라이트·다크 양쪽에 정의돼 있다", () => {
    const css = read("src/app/globals.css");
    const light = css.slice(0, css.indexOf('[data-theme="dark"]'));
    const dark = css.slice(css.indexOf('[data-theme="dark"]'));
    for (const token of [
      "--tone-accent-soft", "--tone-accent-ink", "--tone-accent-line",
      "--tone-warn-soft", "--tone-warn-ink", "--tone-warn-line",
      "--tone-danger-soft", "--tone-danger-ink", "--tone-danger-line",
      "--tone-info-soft", "--tone-info-ink", "--tone-info-line",
      "--tone-extra-soft", "--tone-extra-ink", "--tone-extra-line",
    ]) {
      expect(light, `${token}이 라이트(:root)에 없다`).toContain(`${token}:`);
      expect(dark, `${token}이 다크에 없다 — 다크에서 라이트 값이 그대로 남는다`).toContain(`${token}:`);
    }
  });
});

// ════════════════════════════════════════════════════════════
// 브랜드 색·아이콘 계약 (2027-01-01 로고의 파랑으로 교체)
//
// 초록 강조색을 쓰던 화면이 한 곳만 남아도 두 브랜드가 섞여 보인다. 코드에 적힌 색값의
// 색상각을 재서 초록 계열을 막고, 뜻이 초록인 곳만 이유와 함께 예외로 둔다.
// ════════════════════════════════════════════════════════════
const GREEN_ALLOWED: Record<string, string[]> = {
  "src/app/program-preparation.css": ["#34d399"], // 연합팀 이름이 '초록팀'
  "src/features/retreatApplication/forms.ts": ["#006451"], // 저장된 옛 기본값을 알아보는 값
  "src/app/BrainstormPanel.tsx": ["#f0fdf4", "#4ade80", "#86efac"], // 사용자가 고르는 초록 메모지
};

function sourceFiles(dir: string): string[] {
  return readdirSync(resolve(process.cwd(), dir), { withFileTypes: true }).flatMap((entry) => {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.(css|tsx?|html|svg)$/.test(entry.name) && !entry.name.includes(".test.") ? [path] : [];
  });
}

function isGreen([r, g, b]: number[]): boolean {
  const max = Math.max(r, g, b), spread = max - Math.min(r, g, b);
  if (spread < 5 || max !== g) return false;
  const hue = 60 * ((b - r) / spread + 2);
  return hue >= 75 && hue <= 175;
}

function greenColors(text: string): string[] {
  const hex = [...text.matchAll(/#([0-9a-f]{6})\b/gi)]
    .map((match) => [match[0].toLowerCase(), [0, 2, 4].map((at) => parseInt(match[1].slice(at, at + 2), 16))] as const);
  const rgb = [...text.matchAll(/rgba?\((\d+)[ ,]+(\d+)[ ,]+(\d+)/g)]
    .map((match) => [match[0], match.slice(1, 4).map(Number)] as const);
  return [...hex, ...rgb].filter(([, color]) => isGreen(color)).map(([raw]) => raw);
}

describe("브랜드 색·아이콘 계약", () => {
  it("초록을 실제로 가려낸다", () => {
    expect(greenColors("#077451 rgba(8, 122, 87, 0.2)")).toHaveLength(2);
    expect(greenColors("#146c94 #19a7ce #afd3e2 #f6f1f1 #825710")).toEqual([]);
  });

  it("옛 초록 강조색이 남은 화면이 없다", () => {
    const files = [...sourceFiles("src"), ...sourceFiles("public")];
    expect(files.length).toBeGreaterThan(200);
    const left = files.flatMap((file) => greenColors(read(file))
      .filter((color) => !GREEN_ALLOWED[file]?.includes(color)).map((color) => `${file} ${color}`));
    expect(left).toEqual([]);
  });

  it("화면에 쓰인 Tailwind 색 이름은 모두 palette.css가 정한 값이다", () => {
    const palette = read("src/app/palette.css");
    const names = new Set(sourceFiles("src").filter((file) => /\.tsx?$/.test(file)).flatMap((file) =>
      [...read(file).matchAll(/\b(?:bg|text|border|ring|from|to|via|fill|stroke|divide|outline|accent|decoration)-([a-z]+)-\d{2,3}\b/g)]
        .map((match) => match[1])));
    expect(names.size).toBeGreaterThan(5);
    expect([...names].filter((name) => !palette.includes(`--color-${name}-500:`))).toEqual([]);
  });

  it("로고와 홈 화면 아이콘 파일이 있다", async () => {
    const { default: manifest } = await import("@/app/manifest");
    const icons = (manifest().icons ?? []).map((icon) => `public${icon.src}`);
    expect(icons.length).toBeGreaterThanOrEqual(3);
    for (const file of [...icons, "public/brand/woori-high-mark.svg", "src/app/icon.svg", "src/app/apple-icon.png", "src/app/favicon.ico"]) {
      expect(statSync(resolve(process.cwd(), file)).size, file).toBeGreaterThan(200);
    }
  });
});
