import "server-only";
import { getPraiseAdmin, type PraiseAdminDatabase } from "@/features/praise/server/supabaseAdmin";
import { parseClassKey } from "@/lib/classKey";
import { paths } from "@/lib/paths";
import { GRADES, PARTS, type ApplicationClassChoices } from "./application";
import { readApplicationEndDate, readApplicationStartDate } from "./dates";
import { isApplicationId, isRetreatId, readPublishedApplication, retreatFormPath } from "./forms";

async function retreatCalendarEnd(database: PraiseAdminDatabase, retreatId: string): Promise<string | null> {
  const end = readApplicationEndDate(await database.get(paths.retreatMetaField(retreatId, "endDate")));
  if (end) return end;
  const periods = await database.get(paths.periods(retreatId));
  if (!periods || typeof periods !== "object") return null;
  let latest: string | null = null;
  for (const period of Object.values(periods)) {
    const date = readApplicationEndDate(period?.endDate || period?.startDate);
    if (date && (!latest || date > latest)) latest = date;
  }
  return latest;
}

export async function getPublishedForm(retreatId: string, formId: string) {
  if (!isRetreatId(retreatId) || !isApplicationId(formId)) return null;
  const database = getPraiseAdmin().database;
  const form = readPublishedApplication(await database.get(retreatFormPath(retreatId, formId)));
  if (!form) return null;
  const end = readApplicationEndDate(form.details.dates) ?? await retreatCalendarEnd(database, retreatId);
  return { ...form, insuranceRetainedUntil: end ? new Date(`${end}T23:59:59.999+09:00`).toISOString() : null };
}

export async function getApplicationClassChoices(retreatId: string, dates: string): Promise<ApplicationClassChoices> {
  const { database, readRetreatClassRoster } = getPraiseAdmin();
  const start = readApplicationStartDate(dates)
    ?? readApplicationStartDate(await database.get(paths.retreatMetaField(retreatId, "startDate")));
  const year = start?.slice(0, 4) ?? await database.get(paths.retreatMetaField(retreatId, "year"));
  if ((typeof year !== "number" && typeof year !== "string") || !/^[1-9]\d{3}$/.test(String(year))) return {};

  const calendarYear = Number(year);
  const roster = calendarYear >= 2027
    ? await readRetreatClassRoster(calendarYear)
    : await database.get(paths.classes(calendarYear));
  const choices: ApplicationClassChoices = {};
  if (!roster || typeof roster !== "object" || Array.isArray(roster)) return choices;
  for (const [key, room] of Object.entries(roster)) {
    const parsed = parseClassKey(key);
    if (!parsed || !room || typeof room !== "object" || Array.isArray(room)) continue;
    const { buNum, grade, classNum } = parsed;
    const group = `${buNum}-${grade}`;
    if (key !== `${group}-${classNum}` || !PARTS.some(part => Number(part) === buNum)
      || !GRADES.some(value => Number(value) === grade) || classNum < 1 || classNum > 99) continue;
    const teacher = (room as { teacher?: unknown }).teacher;
    const name = typeof teacher === "string" ? teacher.trim().replace(/\s*선생님$/u, "") : "";
    const label = /^[\p{L}\p{M} .·,'’\/-]{1,60}$/u.test(name) && /\p{L}/u.test(name)
      ? `${classNum}반-${name}선생님` : `${classNum}반`;
    (choices[group] ??= {})[classNum] = label;
  }
  return choices;
}

export function applicationContact() {
  const name = process.env.RETREAT_APPLICATION_CONTACT_NAME?.trim();
  const phone = process.env.RETREAT_APPLICATION_CONTACT_PHONE?.trim();
  return name && phone && /^0\d{1,2}-\d{3,4}-\d{4}$/.test(phone) ? { name, phone } : undefined;
}
