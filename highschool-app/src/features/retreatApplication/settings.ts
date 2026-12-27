import "server-only";
import { getPraiseAdmin, type PraiseAdminDatabase } from "@/features/praise/server/supabaseAdmin";
import { paths } from "@/lib/paths";
import { readApplicationEndDate } from "./dates";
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

export function applicationContact() {
  const name = process.env.RETREAT_APPLICATION_CONTACT_NAME?.trim();
  const phone = process.env.RETREAT_APPLICATION_CONTACT_PHONE?.trim();
  return name && phone && /^0\d{1,2}-\d{3,4}-\d{4}$/.test(phone) ? { name, phone } : undefined;
}
