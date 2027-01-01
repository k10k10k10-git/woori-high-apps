import {
  Group, IguardBus, IguardGbsPlace, IguardMeal, IguardMovement, IguardSeating,
  IguardPost, IguardScheduleBlock, IguardStaff, PartialAttendanceMap, Room, Student,
} from "./types";
import { parseBusStaffNames } from "./busStaff";
import { normalizeStaffIdentityName } from "./staffIdentity";
import { buildMealOrderSummaries } from "./mealOrder";
import { effectiveGbsPlace } from "./gbsPlaces";
import { groupDisplayName, sortGroupsByDisplayNumber } from "@/lib/groupNumber";
import { parseAssignedAreas, roomMatchesAssignedAreas } from "./assignedArea";
import { isCancelledStudent } from "./busParticipation";
import { escapeHtml } from "@/lib/exportUtils";
import { compareBlocks, timeRangeLabel } from "./scheduleTime";
import { personalAssignmentLabel } from "./personalDuty";

export interface BadgeCardBus {
  day: number;
  busNo: number;
  groups: string[];
  companions: string[];
}

export interface BadgeCardRoom {
  label: string;
  studentNames: string[];
}

export interface BadgeCardData {
  staffId: string;
  staffName: string;
  buses: BadgeCardBus[];
  meals: Array<{ label: string; groups: string[] }>;
  gbs: Array<{ place: string; groups: string[] }>;
  seating: Array<{ label: string; zones: string[]; zoneGroups: string[][] }>;
  timeline: Array<{
    day: number;
    time: string;
    label: string;
    assignments: string[];
  }>;
  assignedRooms: BadgeCardRoom[];
  unmatchedAreaDetails: string[];
}

export interface BadgeCardInput {
  staff: IguardStaff[];
  groups: Group[];
  groupStaff: Record<string, string[]>;
  gbs: Record<string, IguardGbsPlace>;
  buses: IguardBus[];
  meals: IguardMeal[];
  seating: IguardSeating[];
  schedule: IguardScheduleBlock[];
  posts: IguardPost[];
  movements: IguardMovement[];
  rooms: Room[];
  students: Record<string, Student>;
  partial: PartialAttendanceMap;
  cellColors: Record<string, string>;
}

function roomLabel(room: Room): string {
  const dong = room.dong?.trim();
  const number = room.roomNumber.replace(/호$/u, "");
  return dong ? `${dong} ${number}호` : `${number}호`;
}

function activeStudentNames(
  room: Room,
  students: Record<string, Student>,
  partial: PartialAttendanceMap,
  cellColors: Record<string, string>,
): string[] {
  return (room.studentIds || [])
    .filter(id => !isCancelledStudent(id, cellColors) && partial[id]?.type !== "당일참석")
    .map(id => students[id]?.name ?? "명단 미상");
}

export function buildBadgeCard(staffId: string, input: BadgeCardInput): BadgeCardData | null {
  const member = input.staff.find(candidate => candidate.id === staffId);
  if (!member) return null;
  const memberKey = normalizeStaffIdentityName(member.name);
  const staffNames = input.staff.map(candidate => candidate.name);

  const buses = input.buses
    .filter(bus => parseBusStaffNames(bus.staff).some(name => normalizeStaffIdentityName(name) === memberKey))
    .map(bus => {
      const allStaff = parseBusStaffNames(bus.staff);
      return {
        day: bus.day === 3 ? 3 : 1,
        busNo: bus.busNo,
        groups: (bus.groupIds || [])
          .map(groupId => input.groups.find(group => group.id === groupId))
          .filter((group): group is Group => !!group)
          .map(group => groupDisplayName(group, input.groups)),
        companions: allStaff.filter(name => normalizeStaffIdentityName(name) !== memberKey),
      };
    })
    .sort((a, b) => a.day - b.day || a.busNo - b.busNo);

  const areaDetails = [...new Set(
    input.movements
      .filter(movement => movement.staffId === staffId && movement.detail?.trim())
      .map(movement => movement.detail!.trim()),
  )];
  const postNames = new Map(input.posts.map(post => [
    post.id,
    post.area ? `[${post.area}] ${post.name}` : post.name,
  ]));
  const timeline = [...input.schedule]
    .sort(compareBlocks)
    .map(block => {
      const assignments = input.movements
        .filter(movement => movement.staffId === staffId && movement.blockId === block.id)
        .map(movement => {
          const post = postNames.get(movement.postId) || "삭제된 포스트";
          return personalAssignmentLabel([
            post,
            movement.round,
            movement.note,
          ].filter(Boolean).join(" · "), staffNames);
        })
        .filter(Boolean);
      return {
        day: block.day,
        time: timeRangeLabel(block),
        label: block.label,
        assignments,
      };
    });
  const assignedRoomMap = new Map<string, BadgeCardRoom>();
  const unmatchedAreaDetails: string[] = [];
  areaDetails.forEach(detail => {
    const areas = parseAssignedAreas(detail);
    if (!areas) {
      unmatchedAreaDetails.push(detail);
      return;
    }
    const matched = input.rooms.filter(room => roomMatchesAssignedAreas(room, areas));
    if (matched.length === 0) unmatchedAreaDetails.push(detail);
    matched.forEach(room => {
      const names = activeStudentNames(room, input.students, input.partial, input.cellColors);
      if (names.length === 0) return;
      assignedRoomMap.set(room.id, { label: roomLabel(room), studentNames: names });
    });
  });

  return {
    staffId,
    staffName: member.name,
    buses,
    meals: buildMealOrderSummaries(input.meals, input.groups),
    gbs: sortGroupsByDisplayNumber(input.groups)
      .map(group => ({
        place: effectiveGbsPlace(group, input.gbs),
        groups: [groupDisplayName(group, input.groups)],
      }))
      .filter(item => !!item.place),
    seating: [...input.seating]
      .sort((a, b) => a.day - b.day || a.order - b.order)
      .map(session => ({
        label: `${session.day}일차 ${session.label}`,
        zones: (session.zones || []).map(zone => {
          const labels = zone.groupIds
            .map(groupId => input.groups.find(group => group.id === groupId))
            .filter((group): group is Group => !!group)
            .map(group => groupDisplayName(group, input.groups));
          return `${zone.name}: ${labels.join(" → ") || "미배정"}`;
        }),
        zoneGroups: (session.zones || []).map(zone =>
          zone.groupIds
            .map(groupId => input.groups.find(group => group.id === groupId))
            .filter((group): group is Group => !!group)
            .map(group => groupDisplayName(group, input.groups)),
        ),
      })),
    timeline,
    assignedRooms: [...assignedRoomMap.values()].sort((a, b) => a.label.localeCompare(b.label, "ko", { numeric: true })),
    unmatchedAreaDetails,
  };
}

export function splitGbsPrintColumns(
  items: BadgeCardData["gbs"],
): [BadgeCardData["gbs"], BadgeCardData["gbs"]] {
  const displayNumber = (item: BadgeCardData["gbs"][number]): number | null => {
    const match = item.groups[0]?.match(/^\s*(\d+)\s*조?\s*$/);
    return match ? Number(match[1]) : null;
  };
  const firstColumn = items.filter(item => {
    const number = displayNumber(item);
    return number !== null && number <= 10;
  });
  const secondColumn = items.filter(item => {
    const number = displayNumber(item);
    return number === null || number > 10;
  });
  return [firstColumn, secondColumn];
}

function gbsTable(items: BadgeCardData["gbs"]): string {
  const [first, second] = splitGbsPrintColumns(items);
  function cell(item?: BadgeCardData["gbs"][number]) {
    return item ? `<td><b>${escapeHtml(item.groups.join(", ") || "조 미지정")}</b> ${escapeHtml(item.place)}</td>` : "<td></td>";
  }
  const rows = Array.from({ length: Math.max(first.length, second.length) }, (_, index) =>
    `<tr>${cell(first[index])}${cell(second[index])}</tr>`);
  return printTable("GBS 장소", "badge-gbs", [], rows, "등록된 장소 없음");
}

function printTable(title: string, className: string, headings: string[], rows: string[], empty: string) {
  if (!rows.length) return `<div class="badge-empty"><strong>${escapeHtml(title)}</strong><p>${escapeHtml(empty)}</p></div>`;
  return `<table class="${className}">
    ${title ? `<caption>${escapeHtml(title)}</caption>` : ""}
    ${headings.length ? `<thead><tr>${headings.map(heading => `<th scope="col">${escapeHtml(heading)}</th>`).join("")}</tr></thead>` : ""}
    <tbody>${rows.join("")}</tbody>
  </table>`;
}

function busTable(buses: BadgeCardData["buses"]): string {
  return printTable("호차·동승", "badge-bus", ["호차", "배정 조", "동승 스탭"], buses.map(bus => `<tr>
    <th scope="row">${escapeHtml(`${bus.day}일차 ${bus.busNo}호차`)}</th>
    <td>${escapeHtml(bus.groups.join(", ") || "조 미지정")}</td>
    <td>${escapeHtml(bus.companions.join(", ") || "-")}</td>
  </tr>`), "배정된 호차 없음");
}

function chunk<T>(items: readonly T[], size: number): T[][] {
  const lines: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    lines.push(items.slice(index, index + size));
  }
  return lines;
}

function mealTable(meals: BadgeCardData["meals"]) {
  return printTable("식사 이동", "badge-meals", [], meals.map(({ label, groups }) => {
    const lines = chunk(groups, 10).map((line, lineIndex) => `<div class="badge-meal-line">${line.map((group, index) =>
      `<span class="badge-meal-group"><span>${escapeHtml(group)}</span>${lineIndex * 10 + index < groups.length - 1 ? '<span class="badge-arrow">→</span>' : ""}</span>`,
    ).join("")}</div>`).join("");
    return `<tr><td><strong class="badge-route-label">${escapeHtml(label)}</strong>${lines || "<div>미배정</div>"}</td></tr>`;
  }), "등록된 이동 순서 없음");
}

function seatingTable(seating: BadgeCardData["seating"]) {
  return printTable("집회 이동", "badge-seating", [], seating.map(({ label, zoneGroups }) => {
    const lines = chunk(zoneGroups.map(groups => groups.join("\u200a·\u200a") || "미배정"), 2);
    return `<tr><th scope="row" class="badge-route-label">${escapeHtml(label)}</th><td>${lines.length
      ? lines.map((line, index) => `<div class="badge-route-line">${escapeHtml(line.join(" / ") + (index < lines.length - 1 ? " /" : ""))}</div>`).join("")
      : "미배정"}</td></tr>`;
  }), "등록된 이동 순서 없음");
}

function timelineTable(items: BadgeCardData["timeline"], day: number) {
  const dayNames = ["첫\\s*날", "둘째\\s*날", "셋째\\s*날"];
  const dayPrefix = new RegExp(`^\\s*(?:${[`${day}\\s*일\\s*차`, dayNames[day - 1]].filter(Boolean).join("|")})[\\s:·–-]+`);
  return printTable("", "badge-timeline", ["시간", "일정", "담당"], items.map(item => `<tr>
    <td class="badge-time">${escapeHtml(item.time).replace(/~\s*(?=\S)/, "<br>~")}</td>
    <th scope="row">${escapeHtml(item.label.replace(dayPrefix, "") || item.label)}</th>
    <td>${item.assignments.length
      ? item.assignments.map(assignment => `<div class="badge-assignment">${escapeHtml(assignment)}</div>`).join("")
      : "-"}</td>
  </tr>`), "등록된 일정 없음");
}

function fitsBadgeCard(card: HTMLElement, body: HTMLElement) {
  const padding = parseFloat(card.ownerDocument.defaultView!.getComputedStyle(card).paddingBottom);
  return body.getBoundingClientRect().bottom <= card.getBoundingClientRect().bottom - padding - 1;
}

/** 표 행 단위로 카드를 나눠 글자 크기를 유지하고, A4 한 면에 A6 네 장씩 둔다. */
export function layoutBadgePrintSheets(doc: Document) {
  const root = doc.querySelector(".badge-print");
  if (!root?.children.length || root.querySelector(".badge-sheet")) return;
  const templates = [...root.querySelectorAll<HTMLElement>(".badge-page")];
  const sheets: HTMLElement[] = [];

  function appendCard(template: HTMLElement, continued: boolean) {
    let sheet = sheets.at(-1);
    if (!sheet || sheet.children.length === 4) {
      sheet = doc.createElement("div");
      sheet.className = "badge-sheet";
      sheets.push(sheet);
      root!.append(sheet);
    }
    const card = template.cloneNode(false) as HTMLElement;
    const header = template.firstElementChild!.cloneNode(true) as HTMLElement;
    if (continued) header.querySelector("h1")!.append(" (계속)");
    const body = doc.createElement("div");
    body.className = "badge-body";
    card.append(header, body);
    sheet.append(card);
    return { card, body };
  }

  for (const template of templates) {
    template.remove();
    let page = appendCard(template, false);

    for (const item of [...template.querySelector(".badge-body")!.children]) {
      if (page.body.style.zoom) page = appendCard(template, true);
      if (item.tagName !== "TABLE") {
        page.body.append(item);
        if (!fitsBadgeCard(page.card, page.body)) {
          page = appendCard(template, true);
          page.body.append(item);
        }
        continue;
      }

      const table = item as HTMLTableElement;
      if (table.classList.contains("badge-timeline")) {
        page.body.append(table);
        if (fitsBadgeCard(page.card, page.body)) continue;

        table.classList.add("badge-timeline-compact");
        if (fitsBadgeCard(page.card, page.body)) continue;

        table.classList.remove("badge-timeline-compact");
        table.remove();
      }

      function appendTable() {
        const clone = table.cloneNode(false) as HTMLTableElement;
        for (const child of table.children) clone.append(child.cloneNode(child.tagName !== "TBODY"));
        page.body.append(clone);
        return clone.tBodies[0];
      }

      let rows: HTMLTableSectionElement | undefined;
      for (const row of [...table.tBodies[0].rows]) {
        if (page.body.style.zoom) page = appendCard(template, true);
        rows ??= appendTable();
        rows.append(row);
        if (fitsBadgeCard(page.card, page.body)) continue;

        const hasEarlierContent = rows.rows.length > 1 || page.body.children.length > 1;
        if (hasEarlierContent) {
          row.remove();
          if (!rows.rows.length) rows.closest("table")?.remove();
          page = appendCard(template, true);
          rows = appendTable();
          rows.append(row);
        }
        // 하나의 행 자체가 카드보다 긴 경우에만, 그 행을 담은 카드의 본문을 맞춘다.
        if (!fitsBadgeCard(page.card, page.body)) {
          const headerBottom = page.body.getBoundingClientRect().top;
          const padding = parseFloat(doc.defaultView!.getComputedStyle(page.card).paddingBottom);
          const available = page.card.getBoundingClientRect().bottom - headerBottom - padding - 2;
          if (available > 0) {
            const scale = Math.min(1, available / page.body.getBoundingClientRect().height);
            page.body.style.zoom = String(scale);
          }
          rows = undefined;
        }
      }
    }
  }
}

/** 인쇄 원본의 사용자·운영 데이터는 escapeHtml을 거쳐 삽입한다. */
export function badgeCardsHtml(cards: BadgeCardData[], retreatName: string, year: number): string {
  const retreatLabel = escapeHtml(`${retreatName} · ${year}년`);
  const pages = cards.map(card => {
    const days = [...new Set([1, 2, 3, ...card.timeline.map(item => item.day)])];
    const sections = [
      { title: "호차·동승 / GBS 장소", body: busTable(card.buses) + gbsTable(card.gbs) },
      { title: "식사·집회 이동", body: mealTable(card.meals) + seatingTable(card.seating) },
      ...days.map(day => ({ title: `${day}일차 일정`, body: timelineTable(card.timeline.filter(row => row.day === day), day) })),
    ];
    return sections.map(({ title, body }, index) => `<section class="badge-page">
      <header>
        <div class="badge-meta"><span>${retreatLabel}</span><span>${index + 1}/${sections.length}</span></div>
        <div class="badge-title"><h1>${escapeHtml(title)}</h1><strong>${escapeHtml(card.staffName)}</strong></div>
      </header>
      <div class="badge-body">${body}</div>
    </section>`).join("");
  }).join("");

  return `<style>
    @page { size:A4 portrait; margin:0; }
    .badge-print { width:210mm; margin-inline:auto; }
    .badge-sheet { display:grid; grid-template-columns:repeat(2,105mm); grid-auto-rows:148mm; align-content:start; position:relative; width:210mm; height:296mm; background:#fff; }
    .badge-sheet::before, .badge-sheet::after { content:""; position:absolute; pointer-events:none; }
    .badge-sheet::before { top:0; bottom:0; left:105mm; border-left:.2mm dashed #9fadb5; }
    .badge-sheet::after { left:0; right:0; top:148mm; border-top:.2mm dashed #9fadb5; }
    .badge-page { width:105mm; height:148mm; padding:5mm; color:#17202b; background:#fff; font-size:10pt; line-height:1.25; overflow-wrap:anywhere; }
    .badge-page header { padding-bottom:1mm; margin-bottom:1.4mm; border-bottom:1px solid #146c94; }
    .badge-meta, .badge-title { display:flex; align-items:baseline; justify-content:space-between; gap:2mm; }
    .badge-meta { color:#475569; font-size:8pt; }
    .badge-title { margin-top:.6mm; }
    .badge-title h1 { min-width:0; margin:0; font-size:14pt; line-height:1.18; }
    .badge-title strong { max-width:37%; font-size:10pt; text-align:right; }
    .badge-body { display:flow-root; }
    .badge-page table { width:100%; table-layout:fixed; margin:0 0 1.2mm; font-size:inherit; }
    .badge-page caption { color:#146c94; text-align:left; font-weight:700; font-size:10pt; padding:0 0 .45mm; }
    .badge-page th, .badge-page td { border:1px solid #d6e1e7; padding:.65mm 1mm; background:#fff; text-align:left; vertical-align:top; }
    .badge-page thead th { background:#e9f3f8; color:#0b3a50; }
    .badge-page tbody tr:nth-child(even) > * { background:#f6f9fb; }
    .badge-bus th:first-child { width:26%; }
    .badge-bus td:nth-child(2), .badge-bus thead th:nth-child(2) { width:32%; }
    .badge-gbs td { padding-block:.6mm; }
    .badge-gbs b { color:#146c94; }
    .badge-meals, .badge-seating { font-family: Pretendard, 'Noto Sans KR', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif; line-height:1.14; }
    .badge-page .badge-meals td, .badge-page .badge-seating td { padding:.35mm .8mm; font-size:9.5pt; }
    .badge-page .badge-route-label { color:#3f525d; font-size:8pt; font-weight:600; line-height:1.18; word-break:keep-all; }
    .badge-meals .badge-route-label { display:block; margin-bottom:.25mm; }
    .badge-meal-line { display:grid; grid-template-columns:repeat(10,minmax(0,1fr)); font-variant-numeric:tabular-nums; }
    .badge-meal-group { display:flex; min-width:0; align-items:baseline; justify-content:space-between; }
    .badge-meal-group > :first-child { min-width:0; }
    .badge-arrow { font-size:6.5pt; color:#3f525d; flex:none; }
    .badge-page .badge-seating th { width:18%; padding:.35mm .8mm; }
    .badge-page .badge-timeline th, .badge-page .badge-timeline td { padding:.4mm .85mm; line-height:1.16; word-break:keep-all; }
    .badge-page .badge-timeline-compact tbody th, .badge-page .badge-timeline-compact tbody td { padding-block:.2mm; }
    .badge-timeline thead th:first-child { width:15%; }
    .badge-timeline thead th:nth-child(2) { width:29%; }
    .badge-time { font-size:9pt; font-variant-numeric:tabular-nums; }
    .badge-assignment + .badge-assignment { margin-top:.25mm; }
    .badge-empty { margin:0 0 2mm; color:#475569; }
    .badge-empty p { margin:.5mm 0 0; }
    @media screen {
      html { background:#edf0f3; }
      .badge-sheet + .badge-sheet { margin-top:6mm; }
    }
    @media print {
      body { margin:0; padding:0; }
      .badge-sheet { break-inside:avoid; }
      .badge-sheet + .badge-sheet { break-before:page; }
    }
  </style><div class="badge-print">${pages}</div>`;
}
