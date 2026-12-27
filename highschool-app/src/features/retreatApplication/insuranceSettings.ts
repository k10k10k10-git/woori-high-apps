import "server-only";
import { constants, createHash, createPrivateKey, createPublicKey, privateDecrypt } from "node:crypto";
import { isApplicationId, isRetreatId } from "./forms";
import {
  insuranceRecordLabel, readInsuranceCiphertext, residentNumberPattern,
  type InsuranceCiphertext, type InsurancePublicKey, type InsuranceRecordScope,
} from "./insuranceCrypto";

type InsuranceApproval = { retainedUntil: string; insurer?: string; spki?: unknown };

function legacyInsuranceApproval(retreatId: string, formId: string): InsuranceApproval | null {
  try {
    const config = JSON.parse(process.env.RETREAT_INSURANCE_APPROVED_FORM ?? "null");
    const insurer = config?.insurer;
    if (config?.retreatId !== retreatId || config?.formId !== formId
      || (insurer !== undefined && (typeof insurer !== "string" || !insurer.trim() || insurer.length > 100))
      || typeof config.retainedUntil !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:Z|\+09:00)$/.test(config.retainedUntil)
      || !Number.isFinite(Date.parse(config.retainedUntil))) return null;
    return { retainedUntil: config.retainedUntil, insurer: insurer?.trim(), spki: config.spki };
  } catch {
    return null;
  }
}

export function insuranceSettings(retreatId: string, formId: string, scheduledUntil: string | null = null) {
  if (process.env.RETREAT_INSURANCE_ENABLED !== "true" || !isRetreatId(retreatId) || !isApplicationId(formId)) return null;
  try {
    const approval = legacyInsuranceApproval(retreatId, formId);
    let retainedUntil = scheduledUntil;
    if (approval && (!retainedUntil || Date.parse(approval.retainedUntil) < Date.parse(retainedUntil))) {
      retainedUntil = approval.retainedUntil;
    }
    const pem = process.env.RETREAT_INSURANCE_PRIVATE_KEY?.trim();
    if (!retainedUntil || !(Date.parse(retainedUntil) > Date.now())
      || !pem || pem.length > 4096
      || !pem.startsWith("-----BEGIN PRIVATE KEY-----") || !pem.endsWith("-----END PRIVATE KEY-----")) return null;
    const privateKey = createPrivateKey(pem);
    const bits = privateKey.asymmetricKeyDetails?.modulusLength;
    if (privateKey.asymmetricKeyType !== "rsa" || !bits || ![2048, 3072, 4096].includes(bits)) return null;
    const publicDer = createPublicKey(privateKey).export({ type: "spki", format: "der" });
    const spki = publicDer.toString("base64");
    if (approval?.spki !== undefined && approval.spki !== spki) return null;
    const publicKey: InsurancePublicKey = {
      spki,
      keyId: createHash("sha256").update(publicDer).digest("hex"),
      ...(approval?.insurer === undefined ? {} : { insurer: approval.insurer }),
      retainedUntil: new Date(retainedUntil).toISOString(),
    };
    return { publicKey, privateKey, bytes: bits / 8 };
  } catch {
    return null;
  }
}

export function decryptStoredInsuranceNumber(
  entry: InsuranceCiphertext,
  settings: NonNullable<ReturnType<typeof insuranceSettings>>,
  scope: InsuranceRecordScope,
) {
  try {
    const plaintext = privateDecrypt({
      key: settings.privateKey,
      padding: constants.RSA_PKCS1_OAEP_PADDING,
      oaepHash: "sha256",
      oaepLabel: insuranceRecordLabel(scope),
    }, Buffer.from(entry.ciphertext, "base64"));
    try {
      const number = plaintext.toString("utf8");
      return residentNumberPattern.test(number) ? number : null;
    } finally {
      plaintext.fill(0);
    }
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
