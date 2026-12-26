import "server-only";
import { createHash, createPublicKey } from "node:crypto";
import { isApplicationId, isRetreatId } from "./forms";
import { readInsuranceCiphertext, type InsurancePublicKey } from "./insuranceCrypto";

export function insuranceSettings(retreatId: string, formId: string) {
  if (process.env.RETREAT_INSURANCE_ENABLED !== "true") return null;
  try {
    const config = JSON.parse(process.env.RETREAT_INSURANCE_APPROVED_FORM ?? "null");
    if (!config || !isRetreatId(config.retreatId) || !isApplicationId(config.formId)
      || config.retreatId !== retreatId || config.formId !== formId
      || typeof config.exporterUid !== "string" || !/^[a-z\d_-]{1,128}$/i.test(config.exporterUid)
      || typeof config.insurer !== "string" || !config.insurer.trim() || config.insurer.length > 100
      || typeof config.retainedUntil !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:Z|\+09:00)$/.test(config.retainedUntil)
      || !(Date.parse(config.retainedUntil) > Date.now())
      || typeof config.spki !== "string" || config.spki.length > 1000) return null;
    const der = Buffer.from(config.spki, "base64");
    if (der.toString("base64") !== config.spki) return null;
    const key = createPublicKey({ key: der, type: "spki", format: "der" });
    const bits = key.asymmetricKeyDetails?.modulusLength;
    if (key.asymmetricKeyType !== "rsa" || !bits || ![2048, 3072, 4096].includes(bits)) return null;
    const publicDer = key.export({ type: "spki", format: "der" });
    const publicKey: InsurancePublicKey = {
      spki: publicDer.toString("base64"),
      keyId: createHash("sha256").update(publicDer).digest("hex"),
      insurer: config.insurer.trim(),
      retainedUntil: new Date(config.retainedUntil).toISOString(),
    };
    return { publicKey, exporterUid: config.exporterUid as string, bytes: bits / 8 };
  } catch {
    return null;
  }
}

export function validInsuranceForKey(value: unknown, settings: NonNullable<ReturnType<typeof insuranceSettings>>) {
  const entry = readInsuranceCiphertext(value);
  if (!entry || entry.keyId !== settings.publicKey.keyId) return null;
  const bytes = Buffer.from(entry.ciphertext, "base64");
  return bytes.length === settings.bytes && bytes.toString("base64") === entry.ciphertext ? entry : null;
}
