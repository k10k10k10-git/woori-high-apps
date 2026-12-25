import "server-only";
import { getPraiseAdmin } from "@/features/praise/server/supabaseAdmin";
import { isApplicationId, isRetreatId, readPublishedFormDetails, retreatFormPath } from "./forms";

export async function getPublishedForm(retreatId: string, formId: string) {
  if (!isRetreatId(retreatId) || !isApplicationId(formId)) return null;
  const database = getPraiseAdmin().database;
  const value = await database.get(retreatFormPath(retreatId, formId));
  const details = readPublishedFormDetails(value);
  if (!details) return null;
  const form = value as { open?: unknown; deleted?: unknown };
  if (form.deleted === true) return null;
  return { details, open: form.open === true };
}

export function applicationContact() {
  const name = process.env.RETREAT_APPLICATION_CONTACT_NAME?.trim();
  const phone = process.env.RETREAT_APPLICATION_CONTACT_PHONE?.trim();
  return name && phone && /^0\d{1,2}-\d{3,4}-\d{4}$/.test(phone) ? { name, phone } : undefined;
}
