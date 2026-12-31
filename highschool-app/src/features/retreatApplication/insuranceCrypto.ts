export type InsurancePublicKey = {
  spki: string;
  keyId: string;
  insurer?: string;
  retainedUntil: string;
};

export type InsuranceCiphertext = { keyId: string; ciphertext: string; consent: true };
export type SavedInsurance = InsuranceCiphertext & { consentedAt: number };
export type InsuranceRow = { id: string; name: string; number: string };
export type InsuranceRecordScope = { retreatId: string; formId: string; id: string; kind?: "teacher" };

export const residentNumberPattern = /^\d{6}-\d{7}$/;

export function formatResidentNumber(value: string, exampleOnly: boolean) {
  const digits = value.normalize("NFKC").replace(exampleOnly ? /[^0]/g : /\D/g, "").slice(0, 13);
  return digits.length > 6 ? `${digits.slice(0, 6)}-${digits.slice(6)}` : digits;
}

export function readInsuranceCiphertext(value: unknown): InsuranceCiphertext | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const entry = value as Record<string, unknown>;
  if (Object.keys(entry).some(key => !["keyId", "ciphertext", "consent", "consentedAt"].includes(key))
    || entry.consent !== true || typeof entry.keyId !== "string" || !/^[\da-f]{64}$/.test(entry.keyId)
    || typeof entry.ciphertext !== "string" || entry.ciphertext.length < 344 || entry.ciphertext.length > 684
    || !/^[A-Za-z0-9+/]+={0,2}$/.test(entry.ciphertext)) return null;
  return { consent: true, keyId: entry.keyId, ciphertext: entry.ciphertext };
}

export const insuranceRecordLabel = (scope: InsuranceRecordScope) =>
  new TextEncoder().encode(JSON.stringify([
    scope.kind === "teacher" ? "retreat-teacher-insurance-v1" : "retreat-insurance-v1", scope.retreatId, scope.formId, scope.id,
  ]));

const decodeBase64 = (value: string) => Uint8Array.from(atob(value), char => char.charCodeAt(0));
const keyAlgorithm = { name: "RSA-OAEP", hash: "SHA-256" } as const;

export async function encryptInsuranceNumber(number: string, config: InsurancePublicKey, scope: InsuranceRecordScope): Promise<InsuranceCiphertext> {
  if (!residentNumberPattern.test(number)) throw new Error("주민등록번호를 13자리로 입력해 주세요.");
  const key = await crypto.subtle.importKey("spki", decodeBase64(config.spki), keyAlgorithm, false, ["encrypt"]);
  const bytes = new TextEncoder().encode(number);
  try {
    const ciphertext = await crypto.subtle.encrypt({ name: keyAlgorithm.name, label: insuranceRecordLabel(scope) }, key, bytes);
    return { consent: true, keyId: config.keyId, ciphertext: btoa(String.fromCharCode(...new Uint8Array(ciphertext))) };
  } finally {
    bytes.fill(0);
  }
}
