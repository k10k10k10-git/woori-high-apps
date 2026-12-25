import "server-only";
import { getPraiseAdmin } from "@/features/praise/server/supabaseAdmin";
import { isApplicationId, isRetreatId, readFormDetails, retreatFormPath } from "./forms";

export async function getPublishedForm(retreatId: string, formId: string) {
  if (!isRetreatId(retreatId) || !isApplicationId(formId)) return null;
  const database = getPraiseAdmin().database;
  const value = await database.get(retreatFormPath(retreatId, formId));
  const details = readFormDetails(value);
  if (!details) return null;
  const settings = value as { open?: unknown; sheetId?: unknown };
  const open = settings.open === true
    && typeof settings.sheetId === "string" && /^[a-zA-Z0-9_-]{10,100}$/.test(settings.sheetId);
  return { details, open };
}

export function applicationContact() {
  const name = process.env.RETREAT_APPLICATION_CONTACT_NAME?.trim();
  const phone = process.env.RETREAT_APPLICATION_CONTACT_PHONE?.trim();
  return name && phone && /^0\d{1,2}-\d{3,4}-\d{4}$/.test(phone) ? { name, phone } : undefined;
}
