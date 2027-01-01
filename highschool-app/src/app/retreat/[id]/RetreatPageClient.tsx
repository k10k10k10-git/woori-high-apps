"use client";
import { startTransition, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useParams, useSearchParams } from "next/navigation";
import dynamic from "next/dynamic";
import { GearSix } from "@phosphor-icons/react";
import OverlayShell, { OverlayHiddenContext } from "@/components/OverlayShell";
import WorkspaceAccessGate from "@/components/WorkspaceAccessGate";
import LoadFailureNotice from "@/components/LoadFailureNotice";
import { useAuth } from "@/context/AuthContext";
import { saveRetreatResponseSheet, subscribeToApplicationResponseSheetId, subscribeToApplicationResponseSheets, subscribeToRetreat } from "@/lib/db";
import { Retreat } from "@/lib/types";
import { parseSheetUrl, buildSheetUrl } from "@/lib/sheetsParser";
import { useUI } from "@/context/UIContext";
import ParticipantsTab from "./ParticipantsTab";
import RetreatPrepSummary from "./RetreatPrepSummary";
import RetreatHeaderTitle from "./RetreatHeaderTitle";
import RetreatAreaNav from "@/features/portal/RetreatAreaNav";
import { canAccessArea, canEditArea, canSeeSensitiveRetreat } from "@/features/portal/accessPolicy";
import { RetreatEditProvider } from "@/features/portal/RetreatEditContext";
import ReadOnlyBanner from "@/components/ReadOnlyBanner";
import { useRetreatPinGate } from "@/features/portal/useRetreatPinGate";
import RetreatPinGate from "./field/RetreatPinGate";
import { RETREAT_TAB_GROUPS } from "@/features/portal/featureCatalog";
import { tabPreloadHandlers, useIdleTabPreload, type TabLoader } from "@/features/portal/tabPreload";
import WorkspaceSkeleton from "@/components/WorkspaceSkeleton";
import { getRetreatWorkspaceSnapshot, mergeRetreatWorkspaceSnapshot } from "@/lib/retreatWorkspaceCache";
import { resolveRetreatResponseSource, type ApplicationResponseSheet, type RetreatResponseSource } from "@/features/retreatApplication/responses";

// ── 탭 코드 분할 ──────────────────────────────────────────────
// 행정 워크스페이스는 탭이 17개고, 큰 것은 900줄이 넘는다. 전부 정적 import면
// "신청 접수"만 보려는 사람도 의료일지·단체티 코드까지 내려받는다 — 현장에서
// LTE로 여는 화면이라 이 비용이 실제로 보인다.
//
// mountedTabs 키프얼라이브(한 번 연 탭은 display:none으로 남긴다)와 짝을 이룬다:
// 탭을 처음 열 때만 청크를 받고, 그 뒤에는 마운트가 유지되므로 탭 전환에서
// 다시 로딩이 뜨지 않는다. 최근에 여러 번 고친 "탭 전환 재로딩"을 되돌리지 않는
// 것이 이 조합의 핵심이다.
//
// 첫 탭(ParticipantsTab)은 정적으로 둔다 — 기본 진입 화면이라 분할해도 어차피
// 즉시 필요하고, 첫 렌더에 스켈레톤이 한 번 더 끼는 것을 피한다.
// ssr:false는 이 화면이 이미 "use client" 전용이라 동작을 바꾸지 않는다.
const tabFallback = () => <WorkspaceSkeleton label="탭을 불러오는 중입니다." rows={6} variant="page" />;
const GroupsTab = dynamic(() => import("./GroupsTab"), { ssr: false, loading: tabFallback });
const RoomsTab = dynamic(() => import("./RoomsTab"), { ssr: false, loading: tabFallback });
const ClassRosterTab = dynamic(() => import("./ClassRosterTab"), { ssr: false, loading: tabFallback });
const TeachersTab = dynamic(() => import("./TeachersTab"), { ssr: false, loading: tabFallback });
const NotesTab = dynamic(() => import("./NotesTab"), { ssr: false, loading: tabFallback });
const CarpoolTab = dynamic(() => import("./CarpoolTab"), { ssr: false, loading: tabFallback });
const TeacherResponseLink = dynamic(() => import("./TeacherResponseLink"), { ssr: false, loading: tabFallback });
const PartialAttendanceTab = dynamic(() => import("./PartialAttendanceTab"), { ssr: false, loading: tabFallback });
const InsuranceTab = dynamic(() => import("./InsuranceTab"), { ssr: false, loading: tabFallback });
const CancellationTab = dynamic(() => import("./CancellationTab"), { ssr: false, loading: tabFallback });
const SuppliesTab = dynamic(() => import("./SuppliesTab"), { ssr: false, loading: tabFallback });
const OnSiteRegistrationTab = dynamic(() => import("./OnSiteRegistrationTab"), { ssr: false, loading: tabFallback });
const UnmatchedPaymentsTab = dynamic(() => import("./UnmatchedPaymentsTab"), { ssr: false, loading: tabFallback });
const TshirtTab = dynamic(() => import("./TshirtTab"), { ssr: false, loading: tabFallback });
const MedicalLogTab = dynamic(() => import("./MedicalLogTab"), { ssr: false, loading: tabFallback });
const MealCountTab = dynamic(() => import("./MealCountTab"), { ssr: false, loading: tabFallback });
const AdminSuppliesTab = dynamic(() => import("./AdminSuppliesTab"), { ssr: false, loading: tabFallback });
const RetreatApplicationBuilder = dynamic(() => import("./RetreatApplicationBuilder"), { ssr: false, loading: tabFallback });
// ── 탭 인덱스 상수 ────────────────────────────────────────────
const TAB_IDX = {
  PARTICIPANTS: 0,
  GROUPS:       1,
  ROOMS:        2,
  NOTES:        3,
  TEACHERS:     4,
  CARPOOL:      5,
  PARTIAL:      6,
  ROSTER:       7,
  INSURANCE:    8,
  CANCELLATION: 9,
  SUPPLIES:     10,
  ONSITE:       11,
  PAYMENTS:     12,
  TSHIRT:       13,
  MEDICAL:      14,
  MEALCOUNT:    15,
  ADMINSUPPLIES: 16,
} as const;

// 미리 받기 표 — 위 dynamic()과 같은 import라 같은 파일을 가리킨다. 탭을 늘리면 두 곳에 함께 적는다.
// 첫 탭(ParticipantsTab)은 정적이라 없다.
const TAB_LOADERS: Partial<Record<number, TabLoader>> = {
  [TAB_IDX.GROUPS]: () => import("./GroupsTab"),
  [TAB_IDX.ROOMS]: () => import("./RoomsTab"),
  [TAB_IDX.NOTES]: () => import("./NotesTab"),
  [TAB_IDX.TEACHERS]: () => import("./TeachersTab"),
  [TAB_IDX.CARPOOL]: () => import("./CarpoolTab"),
  [TAB_IDX.PARTIAL]: () => import("./PartialAttendanceTab"),
  [TAB_IDX.ROSTER]: () => import("./ClassRosterTab"),
  [TAB_IDX.INSURANCE]: () => import("./InsuranceTab"),
  [TAB_IDX.CANCELLATION]: () => import("./CancellationTab"),
  [TAB_IDX.SUPPLIES]: () => import("./SuppliesTab"),
  [TAB_IDX.ONSITE]: () => import("./OnSiteRegistrationTab"),
  [TAB_IDX.PAYMENTS]: () => import("./UnmatchedPaymentsTab"),
  [TAB_IDX.TSHIRT]: () => import("./TshirtTab"),
  [TAB_IDX.MEDICAL]: () => import("./MedicalLogTab"),
  [TAB_IDX.MEALCOUNT]: () => import("./MealCountTab"),
  [TAB_IDX.ADMINSUPPLIES]: () => import("./AdminSuppliesTab"),
};
const loadApplicationBuilder: TabLoader = () => import("./RetreatApplicationBuilder");

const SENSITIVE_TABS: readonly number[] = [TAB_IDX.CANCELLATION, TAB_IDX.MEDICAL, TAB_IDX.INSURANCE, TAB_IDX.PAYMENTS];
/** 권한이 없어 안내만 뜨는 탭은 코드도 받지 않는다. */
function tabLoader(idx: number, canSeeSensitive: boolean): TabLoader | undefined {
  return !canSeeSensitive && SENSITIVE_TABS.includes(idx) ? undefined : TAB_LOADERS[idx];
}

// ── 탭 그룹 구조 (대그룹 → 소그룹) ─────────────────────────────

export default function RetreatPageClient() {
  const { user, loading, roleError, roles } = useAuth();
  const { id } = useParams();
  return <RetreatPageContent key={`${id}:${user?.uid ?? "guest"}:${loading}:${!!roleError}:${roles.semester}:${roles.retreat}`} />;
}

function RetreatPageContent() {
  const router = useRouter();
  const params = useParams();
  const id = params.id as string;
  const adminHref = `/events/${encodeURIComponent(id)}/administration`;
  const showApplication = useSearchParams().get("section") === "application";
  const { user, loading: authLoading, roleError, roles } = useAuth();
  const adminAllowed = canAccessArea("retreat-admin", roles);
  const canSeeSensitive = canSeeSensitiveRetreat(roles);
  // 스탭팀장·이가드팀은 행정 화면을 조회만 한다.
  const canEditAdmin = canEditArea("retreat-admin", roles);
  const { toast } = useUI();
  // 현장 화면과 같은 잠금 — 어느 쪽에서 PIN을 걸어도 행정·이가드 모두 잠긴다.
  const { lock, unlocked, lockError, markUnlocked, retryLock } = useRetreatPinGate(id, {
    enabled: !authLoading && !roleError && !!user && adminAllowed,
    roles,
  });

  const [initialSnapshot] = useState(() => getRetreatWorkspaceSnapshot(id));
  const [retreat, setRetreat] = useState<Retreat | null>(initialSnapshot?.retreat ?? null);
  const [tab, setTab] = useState(0);
  const [loading, setLoading] = useState(initialSnapshot?.retreat === undefined);
  const [loadError, setLoadError] = useState<"permission" | "failed" | null>(null);
  const [retryKey, setRetryKey] = useState(0);
  const [editingSheet, setEditingSheet] = useState(false);
  const [savingSheet, setSavingSheet] = useState(false);
  const [sheetForm, setSheetForm] = useState<{ name: string; sheetUrl: string; formId?: string }>({ name: "", sheetUrl: "" });
  const [sheetIdSetting, setSheetIdSetting] = useState<string | null>();
  const [applicationSheets, setApplicationSheets] = useState<ApplicationResponseSheet[]>();
  const [sheetLoadError, setSheetLoadError] = useState(false);
  const [sheetRetry, setSheetRetry] = useState(0);

  // 한 번이라도 연 탭은 페이지를 나갈 때까지 유지한다. 돌아올 때 Firebase 구독과
  // 입력 상태를 다시 만들지 않아 반복 로딩·초기화를 막는다.
  const [mountedTabs, setMountedTabs] = useState<Set<number>>(new Set());
  const mountedTabsRef = useRef(mountedTabs);

  useEffect(() => {
    // 신청서 주소로 바로 들어오면 명단을 읽지 않는다 — 행정 탭을 실제로 연 뒤부터 유지한다.
    if (!showApplication && !mountedTabsRef.current.has(tab)) {
      // 급한 갱신으로 열면 미리 받아 둔 탭도 로딩 화면이 한 번 뜨고 React가 그것을 0.3초 붙잡는다.
      // transition이면 코드가 이미 있을 때 로딩 화면 없이 바로 그린다.
      startTransition(() => setMountedTabs(prev => {
        const next = new Set(prev);
        next.add(tab);
        mountedTabsRef.current = next;
        return next;
      }));
    }
  }, [showApplication, tab]);
  // 신청서를 보는 동안에도 열었던 탭은 내리지 않고 숨긴다. 내리면 돌아올 때 전부 처음부터 다시 읽는다.
  const tabsOpened = !showApplication || mountedTabs.size > 0;

  useEffect(() => {
    if (authLoading || roleError || !user) return;
    if (!adminAllowed || !id) return;

    let active = true;
    const unsubscribe = subscribeToRetreat(id,
      (r) => {
        if (!active) return;
        setRetreat(r);
        setLoadError(null);
        mergeRetreatWorkspaceSnapshot(id, { retreat: r });
        setLoading(false);
      },
      (e) => {
        if (!active) return;
        const message = e instanceof Error ? e.message : String(e);
        const code = typeof e === "object" && e !== null && "code" in e ? String(e.code) : "";
        setLoadError(/permission[_-]denied/i.test(`${code} ${message}`) ? "permission" : "failed");
        setRetreat(null);
        setLoading(false);
      },
    );
    return () => { active = false; unsubscribe(); };
  }, [adminAllowed, authLoading, roleError, id, retryKey, router, user]);

  const canLoadSheets = !!user && adminAllowed && canEditAdmin && !authLoading && !roleError
    && !lockError && lock !== undefined && (!lock || unlocked) && tabsOpened;
  useEffect(() => {
    if (!canLoadSheets) return;
    const onError = () => setSheetLoadError(true);
    const unsubs = [
      subscribeToApplicationResponseSheetId(id, setSheetIdSetting, onError),
      subscribeToApplicationResponseSheets(id, setApplicationSheets, onError),
    ];
    return () => unsubs.forEach(unsubscribe => unsubscribe());
  }, [canLoadSheets, id, sheetRetry]);

  const sheetsReady = sheetIdSetting !== undefined && applicationSheets !== undefined && !sheetLoadError;
  const responseSource: RetreatResponseSource = retreat && applicationSheets && sheetsReady
    ? resolveRetreatResponseSource(retreat, sheetIdSetting ?? null, applicationSheets)
    : { kind: "unavailable", message: sheetLoadError ? "응답 시트 설정을 불러오지 못했습니다." : "응답 시트 설정을 불러오는 중입니다." };
  const teacherResponseSettings = canEditAdmin && canSeeSensitive ? {
    sheets: applicationSheets, sheetListError: sheetLoadError && applicationSheets === undefined,
    onRetrySheets: () => { setSheetLoadError(false); setSheetRetry(value => value + 1); },
  } : undefined;
  const parsedSheetUrl = useMemo(() => parseSheetUrl(sheetForm.sheetUrl), [sheetForm.sheetUrl]);
  const formIdInput = sheetForm.formId ?? (responseSource.kind === "application" ? responseSource.sheet.id : sheetIdSetting ?? "");
  const invalidSheet = formIdInput
    ? !applicationSheets?.some(sheet => sheet.id === formIdInput)
    : !!(sheetForm.sheetUrl.trim() && !parsedSheetUrl);

  function openSheetSettings() {
    if (!retreat) return;
    setSheetForm({
      name: retreat.name,
      sheetUrl: buildSheetUrl(retreat.sheetId || "", retreat.sheetGid || ""),
    });
    setEditingSheet(true);
  }

  async function saveSheet() {
    if (!retreat || !canEditAdmin || !sheetsReady || invalidSheet || savingSheet) return;
    const name = sheetForm.name.trim();
    if (!name) {
      toast("수련회 이름을 입력해주세요.", "warning");
      return;
    }
    const formId = formIdInput || null;
    const sheetId = (formId ? retreat.sheetId : parsedSheetUrl?.sheetId) ?? "";
    const sheetGid = (formId ? retreat.sheetGid : parsedSheetUrl?.sheetGid) ?? "";
    setSavingSheet(true);
    try {
      await saveRetreatResponseSheet(id, { name, sheetId, sheetGid }, formId);
      setRetreat(prev => prev ? { ...prev, name, sheetId, sheetGid } : prev);
      setSheetIdSetting(formId);
      setEditingSheet(false);
    } catch (e) {
      toast(e instanceof Error ? e.message : "시트 설정을 저장하지 못했습니다.", "error");
    } finally {
      setSavingSheet(false);
    }
  }

  // 민감 탭(환불계좌·주민번호·의료 기록)은 역할이 허용할 때만 보여준다.
  // retreatsPrivate는 Rules에서도 통합관리자·교역자·행정팀만 허용한다.
  const sensitiveTabs: readonly number[] = canSeeSensitive ? [] : SENSITIVE_TABS;
  const activeGroup = RETREAT_TAB_GROUPS.find(group => group.tabs.some(item => item.idx === tab))
    ?? RETREAT_TAB_GROUPS[0];
  // 주소를 직접 입력해 민감 탭으로 들어오는 경로도 막는다.
  const effectiveTab = tab;

  const tabsShown = !!user && adminAllowed && !authLoading && !roleError && !loading && !loadError && !!retreat
    && !lockError && lock !== undefined && (!lock || unlocked) && !showApplication;
  const idleLoaders = useMemo(
    () => tabsShown ? activeGroup.tabs.map(item => tabLoader(item.idx, canSeeSensitive)) : null,
    [activeGroup, canSeeSensitive, tabsShown],
  );
  useIdleTabPreload(idleLoaders);

  if (authLoading || !user || roleError || !adminAllowed) return <WorkspaceAccessGate allowed={adminAllowed} area="수련회 행정" backHref={`/events?retreat=${encodeURIComponent(id)}`} backLabel="수련회 업무 선택으로">{null}</WorkspaceAccessGate>;
  if (loading) return <div className="team-first-page"><WorkspaceSkeleton label="수련회 행정 화면을 불러오는 중입니다." rows={7} variant="page" /></div>;

  if (loadError) return (
    <div className="min-h-screen flex items-center justify-center px-6">
      <div className="max-w-md text-center" role="alert">
        <h1 className="text-xl font-bold">{loadError === "permission" ? "수련회 조회 권한을 확인해 주세요" : "수련회 정보를 불러오지 못했습니다"}</h1>
        <p className="mt-2 text-sm text-slate-500">{loadError === "permission" ? "현재 계정으로 이 수련회 기록을 읽을 수 없습니다. 담당자에게 권한을 확인해 주세요." : "일시적인 연결 문제일 수 있습니다. 다시 시도해 주세요."}</p>
        <div className="mt-5 flex justify-center gap-2">
          <button onClick={() => { setLoadError(null); setLoading(true); setRetryKey((key) => key + 1); }} className="btn-primary">다시 시도</button>
          <button onClick={() => router.push(`/events?retreat=${encodeURIComponent(id)}`)} className="btn-secondary">행사 목록으로</button>
        </div>
      </div>
    </div>
  );

  // ── PIN 잠금 게이트 (현장 화면과 동일) ───────────────────────
  if (lockError) return <main className="team-first-page"><LoadFailureNotice title="PIN 잠금 상태를 확인하지 못했습니다." onRetry={retryLock} /></main>;
  if (lock === undefined) return (
    <div className="min-h-screen flex items-center justify-center" style={{ background: "var(--color-screen-bg)" }}>
      <div className="text-slate-400 text-sm">잠금 확인 중...</div>
    </div>
  );
  if (lock && !unlocked) return (
    <RetreatPinGate retreatId={id} lock={lock} onUnlocked={markUnlocked} onBack={() => router.push(`/events?retreat=${encodeURIComponent(id)}`)} />
  );

  if (!retreat) return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="text-center">
        <p className="text-slate-500 mb-4">수련회를 찾을 수 없습니다.</p>
        <button onClick={() => router.push("/")} className="btn-secondary">홈으로</button>
      </div>
    </div>
  );

  return (
    <div className="app-page">

      {/* ══════════════════════════════════════════════════════
          Header
      ══════════════════════════════════════════════════════ */}
      <header className="workspace-sticky-header">

        {/* 1단: 다크 배경 — 타이틀 + 대그룹 탭 */}
        <div className="workspace-header">
          <div className="workspace-wrap">

            {/* 타이틀 */}
            <div className="pt-2 sm:pt-3 pb-1.5 sm:pb-2 flex flex-wrap items-center gap-1.5 sm:gap-3 min-w-0 md:flex-nowrap">
              <RetreatHeaderTitle retreat={retreat} onBack={() => router.push(`/events?retreat=${encodeURIComponent(id)}`)} />
              <RetreatAreaNav retreatId={id} current="admin" adminAllowed fieldAllowed={canAccessArea("retreat-field", roles)} />
               {!showApplication && canEditAdmin && <div className="ml-auto shrink-0 whitespace-nowrap flex items-center gap-1.5">
                 <button
                   onClick={openSheetSettings}
                   className="hidden shrink-0 items-center gap-1 rounded-lg px-2 py-1.5 text-xs text-slate-400 transition hover:bg-[var(--role-fill)] hover:text-[var(--color-text-primary)] sm:flex"
                   aria-label="시트 설정 열기"
                 >
                   <GearSix aria-hidden="true" size={16} /> 시트 설정
                 </button>
                 <button
                   onClick={openSheetSettings}
                   className="shrink-0 p-1.5 text-xs text-slate-500 transition-colors sm:hidden"
                   aria-label="시트 설정 열기"
                 >
                   <GearSix aria-hidden="true" size={17} />
                 </button>
               </div>}
            </div>

            {/* 대그룹 탭 */}
            <div className="retreat-group-tabs flex gap-0.5 overflow-x-auto sm:gap-1" role="tablist" aria-label="탭 그룹">
              <button
                id="retreat-application-tab"
                type="button"
                onClick={() => { if (!showApplication) router.push(`${adminHref}?section=application`); }}
                {...tabPreloadHandlers(canEditAdmin ? loadApplicationBuilder : undefined)}
                className="workspace-group-tab shrink-0"
                role="tab"
                aria-selected={showApplication}
                aria-controls="retreat-application-panel"
              >
                신청서{canEditAdmin ? "" : " · 권한 필요"}
              </button>
              {RETREAT_TAB_GROUPS.map((group) => (
                <button
                  key={group.label}
                  onClick={() => {
                    setTab(group.tabs[0].idx);
                    if (showApplication) router.push(adminHref);
                  }}
                  {...tabPreloadHandlers(tabLoader(group.tabs[0].idx, canSeeSensitive))}
                  className="workspace-group-tab shrink-0"
                  role="tab"
                  aria-selected={!showApplication && group === activeGroup}
                  aria-controls="tab-content-panel"
                >
                  {group.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* 2단: 흰 배경 — 소그룹 탭 (가로 스크롤, 모바일 터치 최적화) */}
        {!showApplication && <div className="workspace-tabs relative">
          <div className="workspace-wrap workspace-wrap--tabs">
            <div className="flex gap-0 overflow-x-auto scrollbar-hide tab-scroll-container" role="tablist" aria-label="세부 탭">
              {activeGroup.tabs.map((t) => (
                <button
                  key={t.idx}
                  onClick={() => setTab(t.idx)}
                  {...tabPreloadHandlers(tabLoader(t.idx, canSeeSensitive))}
                  role="tab"
                  aria-selected={tab === t.idx}
                  className="workspace-tab shrink-0"
                >
                  {t.label}{sensitiveTabs.includes(t.idx) ? " · 권한 필요" : ""}
                </button>
              ))}
              {/* 오른쪽 여백 (스크롤 시 마지막 탭이 잘리지 않도록) */}
              <div className="shrink-0 w-4 sm:hidden" aria-hidden="true" />
            </div>
          </div>
          {/* 그라데이션 페이드 힌트 (좌 + 우) */}
          <div aria-hidden="true" className="tab-edge-fade tab-edge-fade--start" />
          <div aria-hidden="true" className="tab-edge-fade tab-edge-fade--end" />
        </div>}

      </header>

      {showApplication && <div id="retreat-application-panel" role="tabpanel" aria-labelledby="retreat-application-tab">
        <WorkspaceAccessGate area="신청서 관리" allowed={canEditAdmin}>
          {canEditAdmin && <RetreatApplicationBuilder retreatId={id} retreatName={retreat.name} />}
        </WorkspaceAccessGate>
      </div>}

      {/* ══════════════════════════════════════════════════════
          시트 설정 모달
      ══════════════════════════════════════════════════════ */}
      {!showApplication && canEditAdmin && editingSheet && (
        <OverlayShell label="신청 응답 시트 설정" onClose={() => setEditingSheet(false)} panelClassName="card p-6 w-full max-w-md max-h-[90vh] overflow-y-auto">
            <h3 className="font-bold text-lg mb-4">신청 응답 시트 설정</h3>
            <div className="space-y-3">
              <div>
                <label htmlFor="sheet-retreat-name" className="text-sm font-medium text-slate-600 block mb-1">수련회 이름</label>
                <input id="sheet-retreat-name" className="input" placeholder="겨울수련회"
                  value={sheetForm.name}
                  onChange={e => setSheetForm(p => ({ ...p, name: e.target.value }))} />
              </div>
              {sheetsReady ? <>
                <div>
                  <label htmlFor="response-sheet-source" className="text-sm font-medium text-slate-600 block mb-1">신청 응답 시트</label>
                  <select id="response-sheet-source" className="input" value={formIdInput}
                    onChange={e => setSheetForm(p => ({ ...p, formId: e.target.value }))}>
                    <option value="">Google 시트 URL</option>
                    {applicationSheets?.map(sheet => <option value={sheet.id} key={sheet.id}>사이트 응답 시트 · {sheet.title}</option>)}
                    {formIdInput && invalidSheet && <option value={formIdInput} disabled>연결한 응답 시트를 찾을 수 없음</option>}
                  </select>
                </div>
                {formIdInput ? <p className="text-sm text-slate-500">이 신청서의 응답으로 명단 동기화를 검토할 수 있습니다.</p> : (
                  <div>
                    <label htmlFor="response-sheet-url" className="text-sm font-medium text-slate-600 block mb-1">신청 응답 시트 URL</label>
                    <input
                      id="response-sheet-url"
                      className={`input ${invalidSheet ? "border-red-400 focus:border-red-500" : ""}`}
                      aria-invalid={invalidSheet}
                      placeholder="https://docs.google.com/spreadsheets/d/..."
                      value={sheetForm.sheetUrl}
                      onChange={e => setSheetForm(p => ({ ...p, sheetUrl: e.target.value }))}
                    />
                    {invalidSheet && <p className="mt-1 text-xs text-red-500">올바른 구글 시트 URL을 입력해주세요.</p>}
                    <p className="mt-1 text-xs text-slate-500">Google 시트에서 파일 → 공유 → 웹에 게시 → CSV를 선택하세요.</p>
                  </div>
                )}
              </> : <div>
                <p role={sheetLoadError ? "alert" : "status"} className="text-sm text-slate-500">
                  {sheetLoadError ? "응답 시트 설정을 불러오지 못했습니다." : "응답 시트 설정을 불러오는 중입니다."}
                </p>
                {sheetLoadError && <button className="btn-secondary mt-2" onClick={() => {
                  setSheetIdSetting(undefined);
                  setApplicationSheets(undefined);
                  setSheetLoadError(false);
                  setSheetRetry(value => value + 1);
                }}>다시 시도</button>}
              </div>}
            </div>
            <div className="flex gap-2 mt-5">
              <button
                onClick={saveSheet}
                disabled={!sheetsReady || invalidSheet || savingSheet}
                className="btn-primary flex-1 justify-center"
              >
                {savingSheet ? "저장 중…" : "저장"}
              </button>
              <button onClick={() => setEditingSheet(false)} className="btn-secondary flex-1 justify-center">
                취소
              </button>
            </div>
        </OverlayShell>
      )}

      {/* ══════════════════════════════════════════════════════
          탭 컨텐츠
          - 방문한 탭: 한 번 마운트되면 CSS display로 토글 (Firebase 재구독 방지)
          - 신청서를 볼 때: 본문째 hidden으로 숨긴다 (초점·화면 읽기에서도 빠진다).
            body로 나가는 OverlayShell 창은 OverlayHiddenContext로 함께 숨긴다.
      ══════════════════════════════════════════════════════ */}
        {tabsOpened && <OverlayHiddenContext value={showApplication}><main className="workspace-wrap workspace-main" role="tabpanel" id="tab-content-panel" hidden={showApplication}>
          {!canEditAdmin && (
            <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
              조회 전용입니다. 명단·편성·이동·물품을 볼 수 있고 저장은 되지 않습니다.
            </div>
          )}
          {/* 탭 구조보다 남은 일을 먼저 읽히게 한다 — 조회 전용 역할에게도 현황은 보여준다. */}
          <RetreatPrepSummary key={id} retreatId={id} retreatYear={retreat.year} onOpenTab={setTab} />
          {/* fieldset disabled — 내부의 button·input·select·textarea를 브라우저가 전부 잠근다.
              display:contents라 레이아웃에는 영향이 없다. 드래그처럼 폼 요소가 아닌 조작은
              각 탭이 useRetreatCanEdit()으로 따로 잠근다. */}
          {!canEditAdmin && <ReadOnlyBanner what="수련회 행정 자료" why="편집은 행정팀·교역자·통합관리자만 가능합니다." />}
          {sensitiveTabs.includes(tab) && <WorkspaceAccessGate allowed={false} area="민감 행정 기록" embedded backHref={`/events?retreat=${encodeURIComponent(id)}`} backLabel="수련회 업무 선택으로">{null}</WorkspaceAccessGate>}
          <fieldset disabled={!canEditAdmin} className="contents">
          <RetreatEditProvider canEdit={canEditAdmin}>
          {/* 방문한 탭은 모두 마운트 후 유지한다. 첫 방문에만 준비하고 재방문은 즉시 복귀한다. */}
          {mountedTabs.has(TAB_IDX.PARTICIPANTS) && (
            <div style={{ display: effectiveTab === TAB_IDX.PARTICIPANTS ? "block" : "none" }}>
              <ParticipantsTab key={retreat.year} retreat={retreat} responseSource={responseSource} />
            </div>
          )}
          {mountedTabs.has(TAB_IDX.GROUPS) && (
            <div style={{ display: effectiveTab === TAB_IDX.GROUPS ? "block" : "none" }}>
              <GroupsTab key={retreat.year} retreat={retreat} />
            </div>
          )}
          {mountedTabs.has(TAB_IDX.ROOMS) && (
            <div style={{ display: effectiveTab === TAB_IDX.ROOMS ? "block" : "none" }}>
              <RoomsTab key={retreat.year} retreat={retreat} />
            </div>
          )}
          {mountedTabs.has(TAB_IDX.ROSTER) && (
            <div style={{ display: effectiveTab === TAB_IDX.ROSTER ? "block" : "none" }}>
              <ClassRosterTab key={retreat.year} retreat={retreat} />
            </div>
          )}
          {mountedTabs.has(TAB_IDX.NOTES) && <div style={{ display: effectiveTab === TAB_IDX.NOTES ? "block" : "none" }}><NotesTab retreat={retreat} /></div>}
          {!showApplication && teacherResponseSettings && effectiveTab === TAB_IDX.CARPOOL && (
            <TeacherResponseLink key={`${id}:${retreat.year}`} retreatId={id} year={retreat.year} carpool {...teacherResponseSettings} />
          )}
          {mountedTabs.has(TAB_IDX.TEACHERS) && <div style={{ display: effectiveTab === TAB_IDX.TEACHERS ? "block" : "none" }}>
            <TeachersTab retreat={retreat} responseLink={teacherResponseSettings && { ...teacherResponseSettings,
              active: !showApplication && effectiveTab === TAB_IDX.TEACHERS }} />
          </div>}
          {mountedTabs.has(TAB_IDX.CARPOOL) && <div style={{ display: effectiveTab === TAB_IDX.CARPOOL ? "block" : "none" }}><CarpoolTab retreat={retreat} /></div>}
          {mountedTabs.has(TAB_IDX.PARTIAL) && <div style={{ display: effectiveTab === TAB_IDX.PARTIAL ? "block" : "none" }}><PartialAttendanceTab key={retreat.year} retreat={retreat} /></div>}
          {canSeeSensitive && mountedTabs.has(TAB_IDX.INSURANCE) && <div style={{ display: effectiveTab === TAB_IDX.INSURANCE ? "block" : "none" }}><InsuranceTab retreat={retreat} responseSource={responseSource} /></div>}
          {canSeeSensitive && mountedTabs.has(TAB_IDX.CANCELLATION) && <div style={{ display: effectiveTab === TAB_IDX.CANCELLATION ? "block" : "none" }}><CancellationTab key={retreat.year} retreat={retreat} /></div>}
          {mountedTabs.has(TAB_IDX.SUPPLIES) && <div style={{ display: effectiveTab === TAB_IDX.SUPPLIES ? "block" : "none" }}><SuppliesTab retreat={retreat} /></div>}
          {mountedTabs.has(TAB_IDX.ONSITE) && <div style={{ display: effectiveTab === TAB_IDX.ONSITE ? "block" : "none" }}><OnSiteRegistrationTab key={retreat.year} retreat={retreat} /></div>}
          {canSeeSensitive && mountedTabs.has(TAB_IDX.PAYMENTS) && <div style={{ display: effectiveTab === TAB_IDX.PAYMENTS ? "block" : "none" }}><UnmatchedPaymentsTab key={retreat.year} retreat={retreat} /></div>}
          {mountedTabs.has(TAB_IDX.TSHIRT) && <div style={{ display: effectiveTab === TAB_IDX.TSHIRT ? "block" : "none" }}><TshirtTab retreat={retreat} responseSource={responseSource} /></div>}
          {mountedTabs.has(TAB_IDX.MEALCOUNT) && <div style={{ display: effectiveTab === TAB_IDX.MEALCOUNT ? "block" : "none" }}><MealCountTab key={retreat.year} retreat={retreat} /></div>}
          {mountedTabs.has(TAB_IDX.ADMINSUPPLIES) && <div style={{ display: effectiveTab === TAB_IDX.ADMINSUPPLIES ? "block" : "none" }}><AdminSuppliesTab retreat={retreat} /></div>}
          {canSeeSensitive && mountedTabs.has(TAB_IDX.MEDICAL) && <div style={{ display: effectiveTab === TAB_IDX.MEDICAL ? "block" : "none" }}><MedicalLogTab retreat={retreat} /></div>}
          </RetreatEditProvider>
          </fieldset>
        </main></OverlayHiddenContext>}
    </div>
  );
}
