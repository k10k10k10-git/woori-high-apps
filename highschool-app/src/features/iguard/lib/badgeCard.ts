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

function gbsGrid(items: BadgeCardData["gbs"]): string {
  const columns = splitGbsPrintColumns(items)
    .filter(column => column.length > 0)
    .map(column => `<div class="badge-gbs-column">${column.map(item => {
      const groups = item.groups.join(", ") || "조 미지정";
      return `<div class="badge-gbs-item"><strong>${escapeHtml(groups)}</strong><span>${escapeHtml(item.place)}</span></div>`;
    }).join("")}</div>`)
    .join("");
  return `<h2>GBS 장소</h2>${columns
    ? `<div class="badge-gbs-grid">${columns}</div>`
    : '<p class="badge-empty">등록된 장소 없음</p>'}`;
}

function busTable(buses: BadgeCardData["buses"]): string {
  return `<h2>호차·동승</h2>${buses.length ? `
    <table class="badge-bus">
      <colgroup><col><col><col></colgroup>
      <thead><tr><th scope="col">호차</th><th scope="col">배정 조</th><th scope="col">동승 스탭</th></tr></thead>
      <tbody>${buses.map(bus => `<tr>
        <th scope="row">${escapeHtml(`${bus.day}일차 ${bus.busNo}호차`)}</th>
        <td>${escapeHtml(bus.groups.join(", ") || "조 미지정")}</td>
        <td>${escapeHtml(bus.companions.join(", ") || "-")}</td>
      </tr>`).join("")}</tbody>
    </table>` : '<p class="badge-empty">배정된 호차 없음</p>'}`;
}

function chunk<T>(items: readonly T[], size: number): T[][] {
  const lines: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    lines.push(items.slice(index, index + size));
  }
  return lines;
}

function printTableHeading(header: string, columns: number): string {
  return `<tr><td colspan="${columns}" class="badge-table-heading">${header}</td></tr>`;
}

function routeTable(rows: Array<{ label: string; lines: string[] }>, title: string, heading: string, order: string): string {
  const sectionTitle = `<h2>${escapeHtml(title)}</h2>`;
  if (!rows.length) return `${sectionTitle}<p class="badge-empty">등록된 이동 순서 없음</p>`;
  return `${sectionTitle}<table class="badge-route">
    <colgroup><col><col></colgroup>
    <thead><tr><th scope="col">${escapeHtml(heading)}</th><th scope="col">${escapeHtml(order)}</th></tr></thead>
    <tbody>${rows.map(({ label, lines }) => `<tr>
      <th scope="row">${escapeHtml(label)}</th>
      <td>${lines.length ? lines.map(line => `<div class="badge-route-line">${escapeHtml(line)}</div>`).join("") : "미배정"}</td>
    </tr>`).join("")}</tbody>
  </table>`;
}

function timelineTable(items: BadgeCardData["timeline"], header: string): string {
  if (!items.length) return `${header}<p class="badge-empty">등록된 일정 없음</p>`;
  return `<table class="badge-timeline">
    <colgroup><col><col><col></colgroup>
    <thead>${printTableHeading(header, 3)}<tr><th scope="col">시간</th><th scope="col">일정</th><th scope="col">담당</th></tr></thead>
    <tbody>${items.map(item => `<tr>
      <td class="badge-time">${escapeHtml(item.time)}</td>
      <th scope="row">${escapeHtml(item.label)}</th>
      <td>${item.assignments.length
        ? item.assignments.map(assignment => `<div class="badge-assignment">${escapeHtml(assignment)}</div>`).join("")
        : "-"}</td>
    </tr>`).join("")}</tbody>
  </table>`;
}

export function fitBadgeRoutePages(doc: Document) {
  for (const page of doc.querySelectorAll<HTMLElement>(".badge-route-page")) {
    page.classList.add("badge-measure-page");
    let scale = 1;
    // 축소할 때 글자·테두리의 반올림이 달라져서 적용한 크기로 다시 잰다.
    for (let attempt = 0; attempt < 4; attempt += 1) {
      page.style.setProperty("--badge-route-scale", String(scale));
      const { width, height } = page.getBoundingClientRect();
      // 인쇄할 수 있는 277mm에서 머리글과 페이지 경계의 여유를 남긴다.
      const availableHeight = (width * 270) / 190;
      if (!availableHeight || height <= availableHeight) break;
      scale *= availableHeight / height;
    }
    page.classList.remove("badge-measure-page");
    page.style.setProperty("--badge-route-scale", String(scale));
  }
}

/** 사용자·운영 데이터는 이 함수에서 모두 escapeHtml을 거쳐 인쇄 HTML로 변환한다. */
export function badgeCardsHtml(cards: BadgeCardData[], retreatName: string, year: number): string {
  const retreatLabel = escapeHtml(`${retreatName} · ${year}년`);
  const cardHtml = cards.map(card => {
    const staffName = escapeHtml(card.staffName);
    const header = (title: string) => `<header><div><small>${retreatLabel}</small><h1>${escapeHtml(title)}</h1></div><strong>${staffName}</strong></header>`;
    const meals = card.meals.map(({ label, groups }) => ({
      label,
      lines: chunk(groups, 10).map((line, index) => `${index ? "→ " : ""}${line.join(" → ")}`),
    }));
    const seating = card.seating.map(({ label, zoneGroups }) => {
      const lines = chunk(zoneGroups.map(groups => groups.join(" · ") || "미배정"), 2);
      return { label, lines: lines.map((line, index) => `${line.join(" / ")}${index < lines.length - 1 ? " /" : ""}`) };
    });
    const days = [...new Set([1, 2, 3, ...card.timeline.map(item => item.day)])];
    const dailyPages = days.map(day => `<section class="badge-page">${timelineTable(card.timeline.filter(item => item.day === day), header(`${day}일차 일정`))}</section>`);
    return `<section class="badge-page">${header("호차·동승 / GBS 장소")}${busTable(card.buses)}${gbsGrid(card.gbs)}</section>
      <section class="badge-page badge-route-page">
        ${header("식사·집회 이동")}
        ${routeTable(meals, "식사 이동", "식사", "이동 순서")}
        ${routeTable(seating, "집회 이동", "프로그램", "구역별 조 순서")}
      </section>${dailyPages.join("")}`;
  }).join("");

  return `<style>
    .badge-page { color:#17202b; font-size:11pt; line-height:1.45; overflow-wrap:anywhere; }
    .badge-page header { display:grid; grid-template-columns:minmax(0, 1fr) minmax(24mm, 32%); align-items:end; gap:4mm; padding-bottom:3mm; margin-bottom:5mm; border-bottom:2px solid #146c94; break-after:avoid; }
    .badge-page header small { color:#475569; font-size:10pt; }
    .badge-page header strong { font-size:15pt; text-align:right; }
    .badge-page h1 { margin:1mm 0 0; font-size:20pt; line-height:1.25; }
    .badge-page h2 { margin:4mm 0 2mm; padding:0; border:0; color:#146c94; font-size:12pt; break-after:avoid; }
    .badge-page table { table-layout:fixed; margin:0 0 4mm; font-size:inherit; }
    .badge-page th, .badge-page td { border:1px solid #d6e1e7; padding:2mm 3mm; text-align:left; vertical-align:top; }
    .badge-page thead { display:table-header-group; }
    .badge-page thead th { background:#e9f3f8; color:#0b3a50; }
    .badge-page tbody th { background:#fff; }
    .badge-page tbody tr:nth-child(even) > * { background:#f6f9fb; }
    .badge-page tr, .badge-gbs-item { break-inside:avoid; }
    .badge-bus col:nth-child(-n+2) { width:25%; }
    .badge-route-page { display:flow-root; }
    .badge-route-page header { margin-bottom:2.5mm; padding-bottom:2mm; }
    .badge-route-page h1 { font-size:17pt; }
    .badge-route-page h2 { margin:3mm 0 1.2mm; font-size:11pt; }
    .badge-route-page table { margin-bottom:2mm; }
    .badge-route th, .badge-route td { line-height:1.35; padding:1mm 2mm; }
    .badge-route thead th { font-size:10pt; }
    .badge-route col:first-child { width:21%; }
    .badge-gbs-grid { display:grid; grid-template-columns:repeat(auto-fit, minmax(min(65mm, 100%), 1fr)); gap:4mm; }
    .badge-gbs-item { display:grid; grid-template-columns:13mm minmax(0, 1fr); gap:2mm; padding:1.6mm 2mm; border-bottom:1px solid #d6e1e7; }
    .badge-gbs-item strong, .badge-assignment { color:#146c94; }
    .badge-empty { color:#475569; margin:0 0 4mm; }
    .badge-timeline col:first-child { width:20%; }
    .badge-timeline col:nth-child(2) { width:30%; }
    .badge-timeline th, .badge-timeline td { padding:1mm 2.5mm; line-height:1.3; }
    .badge-page .badge-table-heading { padding:0; border:0; }
    .badge-time { font-variant-numeric:tabular-nums; }
    @media screen {
      html { background:#edf0f3; }
      .badge-page { max-width:210mm; margin:0 auto 6mm; padding:clamp(12px, 4vw, 10mm); background:#fff; }
      .badge-route-page.badge-measure-page { width:calc(190mm / var(--badge-route-scale, 1)); zoom:var(--badge-route-scale, 1); max-width:none; margin:0; padding:0; }
    }
    @media print {
      body { padding:0; }
      .badge-page + .badge-page { page-break-before:always; break-before:page; }
      .badge-route-page { width:calc(190mm / var(--badge-route-scale, 1)); zoom:var(--badge-route-scale, 1); break-inside:avoid; }
    }
  </style>${cardHtml}`;
}
