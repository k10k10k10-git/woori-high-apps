import "server-only";
import { paths as semesterPaths } from "@/features/semester/paths";
import { assertPraiseId, praisePaths } from "../paths";
import type { PraiseState } from "../types";
import type { PraiseStageIndexEntry } from "./stageIndex";
import { PraiseDomainError } from "./validation";
import { getPraiseAdmin, praiseUnavailable, type AdminTransactionResult } from "./supabaseAdmin";

type JsonRecord = Record<string, unknown>;
function object(value: unknown): JsonRecord {
  if (value === null || typeof value !== "object" || Array.isArray(value)) throw praiseUnavailable("invalid_workspace_data");
  return value as JsonRecord;
}
function list(value: unknown): unknown[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw praiseUnavailable("invalid_workspace_data");
  return value;
}
function map(value: unknown, transform: (item: JsonRecord) => JsonRecord = (item) => item): JsonRecord {
  if (value === undefined || value === null) return {};
  if (typeof value !== "object") throw praiseUnavailable("invalid_workspace_data");
  // 숫자 키만 있는 RTDB map은 val()에서 배열로 올 수 있다. 빈 슬롯은 노드가 아니다.
  return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== null && item !== undefined)
    .map(([key, item]) => [key, transform(object(item))]));
}
function nestedMap(value: unknown, transform: (item: JsonRecord) => JsonRecord = (item) => item): JsonRecord {
  if (value === undefined || value === null) return {};
  if (typeof value !== "object") throw praiseUnavailable("invalid_workspace_data");
  return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== null && item !== undefined)
    .map(([key, entries]) => [key, map(entries, transform)]));
}
function rules(value: unknown) {
  return list(value).map((item) => ({ ...object(item), memberIds: list(object(item).memberIds) }));
}

/** RTDB가 생략하는 빈 목록과 null 상태를 도메인 계약으로 복원한다. 원문 필드는 덮어쓰지 않는다. */
function workspace(value: unknown, id: string): PraiseState | null {
  if (value === null || value === undefined) return null;
  const raw = object(value);
  if (raw.schemaVersion !== 1 || object(raw.meta).id !== id) throw praiseUnavailable("invalid_workspace_data");
  const policy = object(raw.policy);
  return {
    ...raw,
    people: map(raw.people), meetings: map(raw.meetings), access: map(raw.access),
    availability: nestedMap(raw.availability, (entry) => ({ ...entry, present: entry.present ?? null })),
    attendance: nestedMap(raw.attendance, (entry) => ({ ...entry, status: entry.status ?? null })),
    operations: map(raw.operations, (entry) => entry.sharedAttendance ? { ...entry, sharedAttendance: { ...object(entry.sharedAttendance), status: object(entry.sharedAttendance).status ?? null, beforeStatus: object(entry.sharedAttendance).beforeStatus ?? null } } : entry), imports: map(raw.imports, (entry) => ({ ...entry, counts: entry.counts ?? {} })),
    policy: { ...policy, rules: rules(policy.rules) },
    audit: map(raw.audit, (entry) => ({ ...entry, changes: list(entry.changes) })),
    groupVersions: map(raw.groupVersions, (entry) => ({
      ...entry, rules: rules(entry.rules), warnings: list(entry.warnings),
      groups: list(entry.groups).map((group) => ({ ...object(group), studentIds: list(object(group).studentIds), staffIds: list(object(group).staffIds) })),
    })),
    stageVersions: map(raw.stageVersions, (entry) => ({
      ...entry, overrides: list(entry.overrides), candidates: list(entry.candidates), warnings: list(entry.warnings),
      services: list(entry.services).map((service) => ({ ...object(service), assignments: list(object(service).assignments) })),
    })),
    guides: map(raw.guides, (entry) => {
      const content = object(entry.content);
      return { ...entry, content: { ...content,
        preparation: list(content.preparation), interviewGuidelines: list(content.interviewGuidelines), fallbacks: list(content.fallbacks),
        roles: list(content.roles).map((role) => ({ ...object(role), responsibilities: list(object(role).responsibilities) })),
        steps: list(content.steps).map((step) => ({ ...object(step), instructions: list(object(step).instructions) })),
      } };
    }),
  } as unknown as PraiseState;
}

/** 선택 필드의 undefined만 제외한다. 비정상 숫자나 객체를 null로 바꾸어 저장하지 않는다. */
function storageValue(value: unknown): unknown {
  if (value === null || typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (Array.isArray(value)) return value.map(storageValue);
  if (value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(value).filter(([, child]) => child !== undefined).map(([key, child]) => [key, storageValue(child)]));
  }
  throw praiseUnavailable("invalid_workspace_data");
}

export async function listWorkspaceIds(): Promise<string[]> {
  const { database } = getPraiseAdmin();
  try {
    // 키 목록만 쓴다. 서버 키를 응답·로그에 넣지 않는다.
    const value: unknown = await database.shallow(praisePaths.root());
    if (value === null) return [];
    const entries = Object.entries(object(value));
    if (entries.some(([, present]) => present !== true)) throw new Error();
    return entries.map(([id]) => assertPraiseId(id)).sort();
  } catch {
    throw praiseUnavailable("workspace_list_unavailable");
  }
}

export async function readWorkspace(id: string): Promise<PraiseState | null> {
  const path = praisePaths.workspace(id);
  const { database } = getPraiseAdmin();
  let value: unknown;
  try { value = await database.get(path); }
  catch { throw praiseUnavailable("workspace_read_unavailable"); }
  return workspace(value, id);
}

async function readSections<K extends string>(sections: Record<K, string>): Promise<Record<K, unknown>> {
  const { database } = getPraiseAdmin();
  try {
    return Object.fromEntries(await Promise.all(Object.entries<string>(sections).map(async ([name, path]) => [name, await database.get(path)]))) as Record<K, unknown>;
  } catch { throw praiseUnavailable("workspace_read_unavailable"); }
}
/**
 * 첫 화면용 조회. 지난 등단표·감사·작업 영수증까지 든 원장 전체 대신 명단·회차·조·권한·정책만 읽는다.
 * 나머지 항목은 비어 있으므로 화면 조회에만 쓰고, 저장·등단 계산의 기준으로 쓰지 않는다.
 */
export async function readWorkspaceCore(id: string): Promise<PraiseState | null> {
  const path = (name: Parameters<typeof praisePaths.section>[1]) => praisePaths.section(id, name);
  const raw = await readSections({ schemaVersion: path("schemaVersion"), meta: path("meta"), people: path("people"), meetings: path("meetings"), groupVersions: path("groupVersions"), access: path("access"), policy: path("policy") });
  return raw.meta === null || raw.meta === undefined ? null : workspace({ ...raw, policy: raw.policy ?? {} }, id);
}
/** 첫 화면에 보일 한 회차의 출결·참석·안내만 더한다. */
export async function readWorkspaceMeeting(state: PraiseState, meetingId: string): Promise<PraiseState> {
  const id = state.meta.id, path = (name: Parameters<typeof praisePaths.meetingSection>[1]) => praisePaths.meetingSection(id, name, meetingId);
  const raw = await readSections({ attendance: path("attendance"), availability: path("availability"), guides: path("guides") });
  const rows = Object.fromEntries(Object.entries(raw).filter(([, value]) => value !== null && value !== undefined).map(([name, value]) => [name, { [meetingId]: value }]));
  const { attendance, availability, guides } = workspace({ schemaVersion: 1, meta: state.meta, policy: {}, ...rows }, id)!;
  return { ...state, attendance, availability, guides };
}

/** 등단 기록의 번호만 읽는다. */
export async function listStageVersionIds(id: string): Promise<string[]> {
  const value = await getPraiseAdmin().database.shallow(praisePaths.section(id, "stageVersions"));
  return value === null || value === undefined ? [] : Object.keys(object(value));
}
/** 등단 기록 전체만 읽는다. 학생별 과거 이력표를 펼쳤을 때 쓴다. */
export async function readStageVersions(id: string): Promise<PraiseState["stageVersions"]> {
  const { stageVersions } = await readSections({ stageVersions: praisePaths.section(id, "stageVersions") });
  return workspace({ schemaVersion: 1, meta: { id }, policy: {}, stageVersions }, id)!.stageVersions;
}
/** 목차로 이력 기준을 채우고, 본문은 지정한 회차의 등단 기록만 읽는다. 다른 회차의 배정·후보는 비어 있다. */
export async function readMeetingStages(state: PraiseState, index: readonly PraiseStageIndexEntry[], meetingId: string): Promise<PraiseState["stageVersions"]> {
  const id = state.meta.id, own = index.filter((entry) => entry.meetingId === meetingId);
  const raw = await readSections(Object.fromEntries(own.map((entry) => [entry.id, praisePaths.stageVersion(id, entry.id)])));
  if (own.some((entry) => raw[entry.id] === null || raw[entry.id] === undefined)) throw praiseUnavailable("workspace_read_unavailable");
  return workspace({ schemaVersion: 1, meta: state.meta, policy: {}, stageVersions: { ...Object.fromEntries(index.map((entry) => [entry.id, entry])), ...raw } }, id)!.stageVersions;
}

/** 업무·감사·operationId를 한 workspace 트랜잭션으로 저장한다. updater는 재시도 가능 순수 함수다. */
export async function transactWorkspace(id: string, updater: (current: PraiseState | null) => PraiseState | undefined): Promise<PraiseState | null> {
  const path = praisePaths.workspace(id);
  const { database } = getPraiseAdmin();
  let callbackFailed = false;
  let callbackError: unknown;
  let result: AdminTransactionResult;
  try {
    // 서버 transaction 은 항상 실제 저장값(hash)에서 시작한다(Firebase 의 미조회 캐시 null 이 없다).
    result = await database.transaction(path, (current: unknown) => {
      try {
        const next = updater(workspace(current, id));
        if (next === undefined) return undefined;
        // 호출자가 실수로 삭제·다른 workspace 저장을 요청하는 경우도 커밋 전에 차단한다.
        if (workspace(next, id) === null) throw praiseUnavailable("invalid_workspace_data");
        return storageValue(next);
      } catch (error) {
        callbackFailed = true;
        callbackError = error;
        return undefined;
      }
    });
  } catch {
    if (callbackFailed) throw callbackError;
    throw praiseUnavailable("workspace_write_unavailable");
  }
  if (callbackFailed) throw callbackError;
  return workspace(result.value, id);
}

export type PraiseSemesterReference = {
  id: string;
  meta: { title?: string; startDate?: string; endDate?: string };
  teams: Record<string, { id: string; name?: string; order?: number }>;
  sessions: Record<string, { id: string; date?: string; endDate?: string; type?: string; label?: string }>;
  applications: Record<string, { id: string; name?: string; studentId?: string; personId?: string; bu?: string; grade?: number; class?: number; status?: string; teamId?: string }>;
};
function pick(source: JsonRecord, fields: string[]) {
  return Object.fromEntries(fields.filter((key) => typeof source[key] === "string" || typeof source[key] === "number").map((key) => [key, source[key]]));
}
function referenceMap(value: unknown, fields: string[]) {
  if (value === null || value === undefined) return {};
  if (typeof value !== "object") throw praiseUnavailable("invalid_semester_data");
  return Object.fromEntries(Object.entries(value).filter(([, row]) => row !== null && row !== undefined)
    .map(([id, row]) => [id, { id, ...pick(object(row), fields) }]));
}

/** 기존 학기는 참조만 읽는다. 비공개 원장·연락처·메모·출석 데이터는 조회하지 않는다. */
export async function readSemesterReference(sid: string): Promise<PraiseSemesterReference | null> {
  assertPraiseId(sid);
  const { database } = getPraiseAdmin();
  let values: unknown[];
  try {
    values = await Promise.all([semesterPaths.semesterMeta(sid), semesterPaths.teams(sid), semesterPaths.sessions(sid), semesterPaths.applications(sid)]
      .map((path) => database.get(path)));
  } catch { throw praiseUnavailable("semester_reference_unavailable"); }
  const [meta, teams, sessions, applications] = values;
  if (meta === null || meta === undefined) return null;
  return {
    id: sid, meta: pick(object(meta), ["title", "startDate", "endDate"]),
    teams: referenceMap(teams, ["name", "order"]),
    sessions: referenceMap(sessions, ["date", "endDate", "type", "label"]),
    applications: referenceMap(applications, ["name", "studentId", "personId", "bu", "grade", "class", "status", "teamId"]),
  } as PraiseSemesterReference;
}

/**
 * 등단 전용 CAS: 외부 공통 출석을 저장 직전에 await 검증하며 workspace 충돌 때도 다시 검증한다.
 * transaction callback 은 동기라 비동기 외부 검증을 넣을 수 없어 hash 조건부 저장(rtdb_admin_cas)을 쓴다.
 * 두 원장 사이의 분산 transaction은 아니므로 마지막 검증 이후의 새 출석 변경은 다음 조회에서 다시 반영된다.
 */
export async function transactWorkspaceChecked(
  id: string,
  updater: (current: PraiseState | null) => PraiseState | undefined,
  verifyBeforeCommit: (current: PraiseState | null) => Promise<void>,
): Promise<PraiseState | null> {
  const path = praisePaths.workspace(id), { database } = getPraiseAdmin();
  const unavailable = () => praiseUnavailable("workspace_write_unavailable");
  let snapshot = await database.readHashed(path).catch(() => { throw unavailable(); });
  for (let attempt = 0; attempt < 4; attempt++) {
    let current: PraiseState | null;
    try { current = workspace(snapshot.value, id); } catch { throw praiseUnavailable("invalid_workspace_data"); }
    const next = updater(current);
    if (next === undefined || next === current) return current;
    if (workspace(next, id) === null) throw praiseUnavailable("invalid_workspace_data");
    const value = storageValue(next);
    await verifyBeforeCommit(current);
    const committed = await database.compareAndSet(path, snapshot.hash, value).catch(() => { throw unavailable(); });
    if (!committed.committed) { snapshot = committed; continue; }
    try { return workspace(committed.value, id); } catch { throw unavailable(); }
  }
  throw new PraiseDomainError(409, "다른 기록이 계속 변경되고 있습니다. 최신 화면에서 다시 시도해 주세요.", "revision_conflict");
}
