"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useParams, useSearchParams } from "next/navigation";
import dynamic from "next/dynamic";
import {
  DownloadSimple, DotsThreeVertical,
  MagnifyingGlass, WarningCircle, WifiSlash,
} from "@phosphor-icons/react";
import WorkspaceAccessGate from "@/components/WorkspaceAccessGate";
import LoadFailureNotice from "@/components/LoadFailureNotice";
import { useAuth } from "@/context/AuthContext";
import { useRetreatPinGate } from "@/features/portal/useRetreatPinGate";
import { checkAdminCompat } from "@/features/iguard/lib/compat";
import { useRetreatData } from "@/features/iguard/hooks/useRetreatData";
import {
  Group, IguardStaff,
  TeacherAttendance,
} from "@/features/iguard/lib/types";
import CenterSpinner from "@/components/CenterSpinner";
import WorkspaceSkeleton from "@/components/WorkspaceSkeleton";
import { CueCardView, PostBoardView } from "./ExecutionViews";
import RetreatPinGate from "./RetreatPinGate";
import SearchOverlay from "./SearchOverlay";
import type { SearchIndexInput } from "@/features/iguard/lib/personIndex";
import { currentBlockFor, currentRetreatDay } from "@/features/iguard/lib/scheduleTime";
import { IGUARD_VIEW_GROUPS } from "@/features/portal/featureCatalog";
import { tabPreloadHandlers, useIdleTabPreload, type TabLoader } from "@/features/portal/tabPreload";
import RetreatHeaderTitle from "../RetreatHeaderTitle";
import RetreatAreaNav from "@/features/portal/RetreatAreaNav";
import { canAccessArea, iguardScopeOf } from "@/features/portal/accessPolicy";
import { useViewMode } from "@/context/ViewModeContext";

// ── 현장 뷰 코드 분할 ──────────────────────────────────────────
// 현장 화면은 뷰가 22개고 파일 31개 6,854줄이다. 전부 정적 import면 진입 청크가
// 264KB가 되는데, 이건 저장소에서 가장 큰 진입 청크이면서 **수련회장에서 LTE로
// 폰으로 여는 화면**이다.
//
// 여기의 뷰는 행정 탭과 달리 비활성일 때 언마운트된다(activeView === k && <View/>).
// 그래서 키프얼라이브를 맞출 필요가 없고, 청크는 모듈 캐시에 남으므로 한 번 연
// 뷰를 다시 열 때는 추가 로딩이 없다.
//
// 기본 진입 뷰인 큐카드(ExecutionViews의 CueCardView·PostBoardView)만 정적으로
// 남겨 첫 화면에 스켈레톤이 끼지 않게 한다.
const viewFallback = () => <WorkspaceSkeleton label="화면을 불러오는 중입니다." rows={6} variant="page" />;
const ChecklistView = dynamic(() => import("./ChecklistView"), { ssr: false, loading: viewFallback });
const RoomsView = dynamic(() => import("./RoomsView"), { ssr: false, loading: viewFallback });
const LodgingMapView = dynamic(() => import("./LodgingMapView"), { ssr: false, loading: viewFallback });
const MealsView = dynamic(() => import("./MealsView"), { ssr: false, loading: viewFallback });
const StaffView = dynamic(() => import("./StaffView"), { ssr: false, loading: viewFallback });
const PublishedProgramsView = dynamic(() => import("./PublishedProgramsView"), { ssr: false, loading: viewFallback });
const ScheduleView = dynamic(() => import("./ScheduleView"), { ssr: false, loading: viewFallback });
const ScheduleOverviewView = dynamic(() => import("./ScheduleOverviewView"), { ssr: false, loading: viewFallback });
const PostsView = dynamic(() => import("./PostsView"), { ssr: false, loading: viewFallback });
const MovementsView = dynamic(() => import("./MovementsView"), { ssr: false, loading: viewFallback });
const BusesView = dynamic(() => import("./BusesView"), { ssr: false, loading: viewFallback });
const SeatingView = dynamic(() => import("./SeatingView"), { ssr: false, loading: viewFallback });
const LeaderCueManageView = dynamic(() => import("./LeaderCueManageView"), { ssr: false, loading: viewFallback });
const GroupStaffView = dynamic(() => import("./GroupStaffView"), { ssr: false, loading: viewFallback });
const GbsPlacesView = dynamic(() => import("./GbsPlacesView"), { ssr: false, loading: viewFallback });
const BadgeCardsView = dynamic(() => import("./BadgeCardsView"), { ssr: false, loading: viewFallback });
const GuideView = dynamic(() => import("./InfoViews").then(m => m.GuideView), { ssr: false, loading: viewFallback });
const TodosView = dynamic(() => import("./InfoViews").then(m => m.TodosView), { ssr: false, loading: viewFallback });

// 미리 받기 표 — 위 dynamic()과 같은 import라 같은 파일을 가리킨다. 뷰를 늘리면 두 곳에 함께 적는다.
// 정적으로 둔 cue·board는 없다.
const VIEW_LOADERS: Partial<Record<string, TabLoader>> = {
  check: () => import("./ChecklistView"),
  rooms: () => import("./RoomsView"),
  lodging: () => import("./LodgingMapView"),
  lodgingmap: () => import("./LodgingMapView"),
  meals: () => import("./MealsView"),
  staff: () => import("./StaffView"),
  programs: () => import("./PublishedProgramsView"),
  schedule: () => import("./ScheduleView"),
  overview: () => import("./ScheduleOverviewView"),
  posts: () => import("./PostsView"),
  movements: () => import("./MovementsView"),
  buses: () => import("./BusesView"),
  seating: () => import("./SeatingView"),
  leadercue: () => import("./LeaderCueManageView"),
  groupstaff: () => import("./GroupStaffView"),
  gbs: () => import("./GbsPlacesView"),
  badge: () => import("./BadgeCardsView"),
  guide: () => import("./InfoViews"),
  todos: () => import("./InfoViews"),
};

/** 실행 역할은 실행 그룹의 뷰만 열 수 있다. */
function canOpenView(key: string, executionOnly: boolean): boolean {
  return !executionOnly || IGUARD_VIEW_GROUPS[0].views.some(v => v.key === key);
}
/** 권한이 없어 안내만 뜨는 뷰는 코드도 받지 않는다. */
function viewLoader(key: string, executionOnly: boolean): TabLoader | undefined {
  return canOpenView(key, executionOnly) ? VIEW_LOADERS[key] : undefined;
}

function parseNames(value?: string): string[] {
  return (value || "")
    .split(/[,\n/]+/)
    .map(v => v.trim())
    .filter(Boolean);
}

function staffKey(name: string): string {
  return name.toLowerCase().replace(/sf/gi, "").replace(/스탭/g, "").replace(/[\s_~\-·()[\]{}.,!?:/\\|'"“”‘’]+/g, "");
}

/** 행정 teachers가 스탭 단일 원천. (이가드 staffMeta 오버레이는 폐기됨 — 모든 속성은 행정 teachers 값만 사용.)
 *  조스탭 역할: 이가드 조스탭 배정(groupStaff, id 기준)을 우선 사용. 행정 group.staff(이름, 레거시)는 보조. */
function teachersToStaff(adminTeachers: TeacherAttendance[], groups: Group[], groupStaff: Record<string, string[]>): IguardStaff[] {
  const groupStaffIds = new Set(Object.values(groupStaff).flat());
  const groupStaffKeys = new Set(groups.flatMap(g => parseNames(g.staff)).map(staffKey));
  return adminTeachers
    .filter(t => t.bu === "스탭" && t.status !== "불참" && t.name?.trim())
    .map((t, index): IguardStaff => {
      const inferredRole = (groupStaffIds.has(t.id) || groupStaffKeys.has(staffKey(t.name))) ? "조스탭" : undefined;
      return {
        id: t.id,
        name: t.name.trim(),
        age: t.age ?? undefined,
        role: t.role ?? inferredRole,
        order: index,
        corps: t.corps,
        lateArrival: t.lateArrival ?? undefined,
        programTeam: t.programTeam ?? undefined,
        worship: t.worship,
        source: "admin",
        adminStatus: t.status,
      };
    });
}

export default function IguardClient() {
  const router = useRouter();
  const id = (useParams().id as string);
  const { user, loading: authLoading, roleError, roles } = useAuth();
  const fieldAllowed = canAccessArea("retreat-field", roles);
  // 잠금 판정은 행정 화면과 같은 훅을 쓴다 — 어느 쪽에서 잠가도 양쪽이 같은 결론을 낸다.
  const { lock, unlocked, lockError, markUnlocked, retryLock } = useRetreatPinGate(id, {
    enabled: !authLoading && !roleError && !!user && fieldAllowed,
    roles,
  });

  if (authLoading || !user || roleError || !fieldAllowed) return <WorkspaceAccessGate allowed={fieldAllowed} area="수련회 현장" backHref={`/events?retreat=${encodeURIComponent(id)}`} backLabel="수련회 업무 선택으로">{null}</WorkspaceAccessGate>;
  if (lockError) return <main className="team-first-page"><LoadFailureNotice title="PIN 잠금 상태를 확인하지 못했습니다." onRetry={retryLock} /></main>;
  if (lock === undefined) return <CenterSpinner />;
  if (lock && !unlocked) return (
    <RetreatPinGate retreatId={id} lock={lock} onUnlocked={markUnlocked} onBack={() => router.push(`/events?retreat=${encodeURIComponent(id)}`)} />
  );
  // 같은 현장 탭에서는 상태를 유지하고, 다른 수련회에서는 해당 ID의 캐시·구독으로 시작한다.
  return <IguardWorkspace key={`${id}:${user.uid}:${roles.semester}:${roles.retreat}`} id={id} />;
}

function IguardWorkspace({ id }: { id: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, roles, memberName } = useAuth();
  const { isMobileView } = useViewMode();
  const executionOnly = iguardScopeOf(roles) === "execution";

  useEffect(() => {
    document.body.classList.add("iguard-route-active");
    return () => document.body.classList.remove("iguard-route-active");
  }, []);
  const fieldAllowed = canAccessArea("retreat-field", roles);

  const requestedView = searchParams.get("view");
  const view = requestedView === "validate" ? "movements" : requestedView ?? "cue";
  const [searchOpen, setSearchOpen] = useState(false);
  const [sheetSettingsOpen, setSheetSettingsOpen] = useState(false);
  const [fieldToolsOpen, setFieldToolsOpen] = useState(false);
  const [compatDismissed, setCompatDismissed] = useState(false);
  const headerRef = useRef<HTMLElement | null>(null);
  const fieldToolsRef = useRef<HTMLDivElement | null>(null);
  const selectView = useCallback((nextView: string) => {
    const nextParams = new URLSearchParams(searchParams.toString());
    nextParams.set("view", nextView);
    // 같은 현장 작업 화면의 탭 상태다. 서버 라우트를 다시 탐색하지 않고
    // 공유 가능한 URL만 갱신해 인증·실시간 구독·현재 화면을 유지한다.
    window.history.replaceState(null, "", `/events/${encodeURIComponent(id)}/field?${nextParams.toString()}`);
  }, [id, searchParams]);

  // 데이터 허브 — 모든 구독을 커스텀 훅에서 관리
  const {
    retreat, retreatLoading, dataLoading, loadError, retryData,
    groups, rooms, students, participants, adminTeachers,
    meals, schedule, segments, posts, movements, movementRecords, buses, seating,
    todos, guide, periods, attendanceKeys, attendanceInfo, partial, cellColors, groupStaff, gbs, lodgingMaps, programs,
    connected,
  } = useRetreatData(id);

  const staffForViews = useMemo(
    () => teachersToStaff(adminTeachers, groups, groupStaff),
    [adminTeachers, groups, groupStaff]
  );
  const preferredStaffNames = useMemo(
    () => [memberName, user?.displayName].filter((name): name is string => !!name?.trim()),
    [memberName, user?.displayName],
  );
  // 전역 검색 입력 — 새 구독 없이 이미 구독 중인 데이터의 파생이다(새 DB 경로·쓰기 없음).
  // 현재 블록은 여는 시점 기준으로 한 번 계산한다. 시계 tick에 의존하면 패턴 17(선택 리셋) 위험이 있어
  // 여기서는 tick을 걸지 않고, 시간 판정은 scheduleTime의 헬퍼에만 맡긴다.
  const searchData = useMemo<SearchIndexInput>(() => ({
    groups, rooms, students, participants, adminTeachers,
    staff: staffForViews, groupStaff, buses, movements, posts,
    partial, cellColors,
    currentBlockId: currentBlockFor(schedule, currentRetreatDay(periods, retreat ?? undefined))?.id ?? null,
  }), [
    groups, rooms, students, participants, adminTeachers, staffForViews, groupStaff,
    buses, movements, posts, partial, cellColors, schedule, periods, retreat,
  ]);
  const absentStaffNames = useMemo(
    () => adminTeachers.filter(t => t.bu === "스탭" && t.status === "불참" && t.name?.trim()).map(t => t.name.trim()),
    [adminTeachers]
  );

  // 모든 업무 이름은 표시하되 기존 실행 역할의 범위 밖 내용은 마운트하지 않는다.
  const visibleGroups = IGUARD_VIEW_GROUPS;
  const activeView = visibleGroups.some(g => g.views.some(v => v.key === view)) ? view : "cue";
  const viewAllowed = canOpenView(activeView, executionOnly);

  const activeGroup = useMemo(
    () => visibleGroups.find(g => g.views.some(v => v.key === activeView)) ?? visibleGroups[0],
    [activeView, visibleGroups]
  );
  const firstViewShown = !!retreat && !dataLoading;
  const idleLoaders = useMemo(
    () => firstViewShown ? activeGroup.views.map(v => viewLoader(v.key, executionOnly)) : null,
    [activeGroup, executionOnly, firstViewShown],
  );
  useIdleTabPreload(idleLoaders);
  // 행정 데이터 형태 계약 점검 (스탭에겐 숨김 — 기획/운영자용 경고)
  const compatWarnings = useMemo(
    () => (executionOnly ? [] : checkAdminCompat(students, groups)),
    [executionOnly, students, groups]
  );
  // 헤더 실제 높이를 CSS 변수로 노출 — sticky 요소(스탭 명단 바)가 모바일/데스크톱·줄바꿈에서 헤더에 안 가리도록
  useEffect(() => {
    const el = headerRef.current;
    if (!el) return;
    const apply = () => document.documentElement.style.setProperty("--ig-header-h", `${el.offsetHeight}px`);
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    window.addEventListener("resize", apply);
    return () => { ro.disconnect(); window.removeEventListener("resize", apply); };
  }, [retreat, activeView]);

  useEffect(() => {
    if (!fieldToolsOpen) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setFieldToolsOpen(false);
    }
    function onPointerDown(event: MouseEvent | TouchEvent) {
      if (!fieldToolsRef.current?.contains(event.target as Node)) setFieldToolsOpen(false);
    }
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
    };
  }, [fieldToolsOpen]);

  if (retreatLoading) return <CenterSpinner />;
  if (!user || !fieldAllowed) return null;
  if (!retreat && loadError) return <main className="team-first-page"><LoadFailureNotice title="수련회 정보를 불러오지 못했습니다." onRetry={retryData} /></main>;
  if (!retreat) return (
    <div className="min-h-screen flex flex-col items-center justify-center text-center px-6">
      <p className="text-slate-500 mb-4" role={loadError ? "alert" : undefined}>{loadError ?? "수련회를 찾을 수 없습니다."}</p>
      <button onClick={() => router.push("/")} className="btn-secondary">홈으로</button>
    </div>
  );

  const mobileInfoKeys = ["rooms", "lodging", "buses", "seating", "meals", "programs"] as const;
  const mobileInfoActive = mobileInfoKeys.some((key) => key === activeView);
  const mobileExecutionTabs = [
    { key: "cue", label: "큐카드" },
    { key: "board", label: "포스트" },
    { key: "check", label: "인원체크" },
    { key: "rooms", label: "정보" },
  ] as const;
  // 기획 탭은 큐싯 5열 편집처럼 가로가 필요한 PC 화면이라 컨테이너를 넓힌다.
  // 실행 탭은 현장·모바일 기준이므로 기존 폭을 유지한다(밀도 튜닝이 이 폭 기준).
  const shellWidth = activeGroup.label === "기획" ? "workspace-wrap workspace-wrap--wide" : "workspace-wrap";

  return (
    <div className="iguard-scope min-h-screen overflow-x-clip pb-8 sm:pb-12">
      <header ref={headerRef} className="workspace-sticky-header workspace-header iguard-workspace-header">
        <div className={`${shellWidth}`}>
          <div className="field-title-row pt-2.5 pb-2 flex flex-wrap md:flex-nowrap items-center gap-2 sm:gap-3">
            <RetreatHeaderTitle retreat={retreat} onBack={() => router.push(`/events?retreat=${encodeURIComponent(id)}`)} />
            <RetreatAreaNav retreatId={id} current="field" adminAllowed={canAccessArea("retreat-admin", roles)} fieldAllowed onNavigate={(href) => router.push(href)} />
            <button
              onClick={() => setSearchOpen(true)}
              disabled={dataLoading}
              className="ml-auto hidden min-h-10 min-w-10 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg px-2 text-xs text-slate-300 transition-colors hover:bg-[var(--role-fill)] hover:text-[var(--color-text-primary)] disabled:opacity-40 sm:flex"
              aria-label="이름·조·호실·호차 검색"
            >
              <MagnifyingGlass aria-hidden="true" size={17} weight="regular" /><span>검색</span>
            </button>
            {!executionOnly && (
              <button
                onClick={() => {
                  selectView("schedule");
                  setSheetSettingsOpen(true);
                }}
                className="hidden min-h-10 min-w-10 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg px-2 text-xs text-slate-300 transition-colors hover:bg-[var(--role-fill)] hover:text-[var(--color-text-primary)] sm:flex"
                aria-label="큐싯 가져오기 열기"
              >
                <DownloadSimple aria-hidden="true" size={17} weight="regular" /><span>큐싯 가져오기</span>
              </button>
            )}
            <div ref={fieldToolsRef} className="relative ml-auto shrink-0 sm:hidden sm:ml-0">
              <button
                type="button"
                className="field-header-more"
                onClick={() => setFieldToolsOpen(value => !value)}
                aria-label="수련회 도구 열기"
                aria-haspopup="menu"
                aria-expanded={fieldToolsOpen}
              >
                <DotsThreeVertical aria-hidden="true" size={20} weight="bold" />
              </button>
              {fieldToolsOpen && (
                <div className="field-tools-menu" role="menu">
                  <p>{retreat.year}년 수련회</p>
                  <button type="button" role="menuitem" disabled={dataLoading} onClick={() => { setFieldToolsOpen(false); setSearchOpen(true); }}>
                    <MagnifyingGlass aria-hidden="true" size={18} /> 이름·조·숙소 검색
                  </button>
                  {!executionOnly && (
                    <button type="button" role="menuitem" onClick={() => { setFieldToolsOpen(false); selectView("schedule"); setSheetSettingsOpen(true); }}>
                      <DownloadSimple aria-hidden="true" size={18} /> 큐싯 가져오기
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
          {isMobileView && activeGroup.label === "실행" && <nav className="field-group-tabs flex gap-1 overflow-x-auto" aria-label="현장 전체 업무">{visibleGroups.map(g => <button key={g.label} className="workspace-group-tab" onClick={() => selectView(g.views[0].key)} {...tabPreloadHandlers(viewLoader(g.views[0].key, executionOnly))}>{g.label}{executionOnly && g.label !== "실행" ? " · 권한 필요" : ""}</button>)}</nav>}
          {isMobileView && activeGroup.label === "실행" ? (
            <div className="iguard-mobile-tabs" role="tablist" aria-label="수련회 현장 주요 업무">
              {mobileExecutionTabs.map((item) => {
                const selected = item.key === "rooms" ? mobileInfoActive : activeView === item.key;
                return <button key={item.key} role="tab" aria-selected={selected} onClick={() => selectView(item.key)} {...tabPreloadHandlers(viewLoader(item.key, executionOnly))}>{item.label}</button>;
              })}
            </div>
          ) : (
            <div className="field-group-tabs flex gap-1 overflow-x-auto" role="tablist" aria-label="뷰 그룹">
              {visibleGroups.map(g => {
                const active = g.label === activeGroup.label;
                return (
                  <button key={g.label} onClick={() => selectView(g.views[0].key)}
                    {...tabPreloadHandlers(viewLoader(g.views[0].key, executionOnly))}
                    role="tab"
                    aria-selected={active}
                    className="workspace-group-tab">
                    {g.label}{executionOnly && g.label !== "실행" ? " · 권한 필요" : ""}
                  </button>
                );
              })}
            </div>
          )}
        </div>
        {/* 소그룹 */}
        {(!isMobileView || activeGroup.label !== "실행") && <div className="workspace-tabs">
          <div className={`${shellWidth} workspace-wrap--tabs flex gap-0 overflow-x-auto`} role="tablist" aria-label={`${activeGroup.label} 하위 탭`}>
            {activeGroup.views.map(v => (
              <button key={v.key} onClick={() => selectView(v.key)}
                {...tabPreloadHandlers(viewLoader(v.key, executionOnly))}
                role="tab"
                aria-selected={activeView === v.key}
                className="workspace-tab shrink-0"
              >
                {v.label}{!viewAllowed ? " · 권한 필요" : ""}
              </button>
            ))}
          </div>
        </div>}
      </header>

      <main className={`${shellWidth} workspace-main ${activeGroup.label === "실행" ? "field-execution-main" : ""}`}>
        {isMobileView && mobileInfoActive && (
          <div className="mobile-subtabs iguard-info-tabs" role="tablist" aria-label="수련회 현장 정보">
            {([
              ["rooms", "조별 정보"], ["lodging", "숙소 안내"], ["buses", "버스"], ["seating", "자리"], ["meals", "식사"], ["programs", "프로그램"],
            ] as const).map(([key, label]) => <button key={key} role="tab" aria-selected={activeView === key} onClick={() => selectView(key)} {...tabPreloadHandlers(viewLoader(key, executionOnly))}>{label}{!canOpenView(key, executionOnly) ? " · 권한 필요" : ""}</button>)}
          </div>
        )}
        {!viewAllowed && <WorkspaceAccessGate allowed={false} area={`${activeGroup.label} 업무`} embedded backHref={`/events/${encodeURIComponent(id)}/field?view=cue`} backLabel="실행 업무로">{null}</WorkspaceAccessGate>}
        {!connected && (
          <div className="mb-4 bg-red-50 border border-red-300 rounded-lg p-3 text-sm text-red-700 flex items-center gap-2" role="alert">
            <WifiSlash aria-hidden="true" className="shrink-0" size={18} />
            <span><strong>네트워크 연결이 끊겼습니다.</strong> 인원체크·동선 변경이 서버에 저장되지 않을 수 있어요. 와이파이를 확인한 뒤, 연결이 돌아오면 방금 한 작업이 반영됐는지 다시 확인해주세요.</span>
          </div>
        )}
        {loadError && <LoadFailureNotice title="일부 현장 정보를 불러오지 못했습니다." onRetry={retryData} />}

        {!dataLoading && !compatDismissed && compatWarnings.length > 0 && (
          <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-1.5 font-semibold"><WarningCircle aria-hidden="true" size={17} />행정 데이터 호환성 경고</div>
              <button onClick={() => setCompatDismissed(true)} className="min-h-10 shrink-0 rounded px-2 text-xs text-amber-600 hover:bg-amber-100 hover:text-amber-800">닫기</button>
            </div>
            <ul className="mt-1.5 space-y-1">
              {compatWarnings.map((w, i) => (
                <li key={i} className="text-xs leading-relaxed">
                  • <strong>{w.text}</strong>{w.hint ? <span className="text-amber-600"> - {w.hint}</span> : null}
                </li>
              ))}
            </ul>
            <div className="mt-1.5 text-xs text-amber-600">행정 사이트의 명단·조편성 형식이 바뀌었을 수 있습니다. 행정팀과 확인해주세요.</div>
          </div>
        )}

        {dataLoading && (
          <WorkspaceSkeleton label="수련회 현장 데이터를 불러오는 중입니다." rows={6} />
        )}

        {viewAllowed && !dataLoading && activeView === "check" && <ChecklistView retreatId={id} groups={groups} students={students} participants={participants} teachers={adminTeachers} buses={buses} retreatName={retreat.name} year={retreat.year} checkedKeys={attendanceKeys} attendanceInfo={attendanceInfo} partial={partial} cellColors={cellColors} schedule={schedule} />}
        {viewAllowed && !dataLoading && activeView === "rooms" && <RoomsView groups={groups} rooms={rooms} buses={buses} meals={meals} staff={staffForViews} groupStaff={groupStaff} gbs={gbs} students={students} partial={partial} cellColors={cellColors} retreatName={retreat.name} year={retreat.year} />}
        {viewAllowed && !dataLoading && activeView === "lodging" && <LodgingMapView retreatId={id} rooms={rooms} groups={groups} students={students} partial={partial} cellColors={cellColors} maps={lodgingMaps} mode="view" />}
        {viewAllowed && !dataLoading && activeView === "lodgingmap" && <LodgingMapView retreatId={id} rooms={rooms} groups={groups} students={students} partial={partial} cellColors={cellColors} maps={lodgingMaps} mode="manage" />}
        {viewAllowed && !dataLoading && activeView === "cue" && <CueCardView retreatId={id} staff={staffForViews} schedule={schedule} posts={posts} movements={movements} retreat={retreat} periods={periods} preferredStaffNames={preferredStaffNames} groups={groups} groupStaff={groupStaff} gbs={gbs} />}
        {viewAllowed && !dataLoading && activeView === "leadercue" && <LeaderCueManageView key={id} retreatId={id} retreatName={retreat.name} schedule={schedule} />}
        {viewAllowed && !dataLoading && activeView === "board" && <PostBoardView staff={staffForViews} schedule={schedule} posts={posts} movements={movements} retreat={retreat} periods={periods} />}
        {viewAllowed && !dataLoading && activeView === "overview" && <ScheduleOverviewView schedule={schedule} />}
        {viewAllowed && !dataLoading && activeView === "schedule" && <ScheduleView retreatId={id} retreatName={retreat.name} schedule={schedule} staff={staffForViews} posts={posts} segments={segments} movements={movements} movementRecords={movementRecords} buses={buses} groups={groups} absentStaffNames={absentStaffNames} sheetSettingsOpen={sheetSettingsOpen} onSheetSettingsClose={() => setSheetSettingsOpen(false)} />}
        {viewAllowed && !dataLoading && activeView === "posts" && <PostsView retreatId={id} posts={posts} />}
        {viewAllowed && !dataLoading && activeView === "staff" && <StaffView retreatId={id} staff={staffForViews} />}
        {viewAllowed && !dataLoading && activeView === "movements" && <MovementsView staff={staffForViews} schedule={schedule} posts={posts} movements={movements} />}
        {viewAllowed && !dataLoading && activeView === "groupstaff" && <GroupStaffView retreatId={id} groups={groups} staff={staffForViews} students={students} adminTeachers={adminTeachers} partial={partial} cellColors={cellColors} groupStaff={groupStaff} />}
        {viewAllowed && !dataLoading && activeView === "gbs" && <GbsPlacesView retreatId={id} groups={groups} gbs={gbs} />}
        {viewAllowed && !dataLoading && activeView === "badge" && (
          <BadgeCardsView
            retreatId={id}
            retreatName={retreat.name}
            year={retreat.year}
            staff={staffForViews}
            groups={groups}
            groupStaff={groupStaff}
            gbs={gbs}
            buses={buses}
            meals={meals}
            seating={seating}
            schedule={schedule}
            posts={posts}
            movements={movementRecords}
            rooms={rooms}
            students={students}
            partial={partial}
            cellColors={cellColors}
          />
        )}
        {viewAllowed && !dataLoading && activeView === "meals" && <MealsView retreatId={id} meals={meals} groups={groups} seatings={seating} />}
        {viewAllowed && !dataLoading && activeView === "buses" && <BusesView retreatId={id} buses={buses} groups={groups} students={students} participants={participants} teachers={adminTeachers} partial={partial} cellColors={cellColors} schedule={schedule} />}
        {viewAllowed && !dataLoading && activeView === "seating" && <SeatingView retreatId={id} seating={seating} groups={groups} meals={meals} />}
        {viewAllowed && !dataLoading && activeView === "guide" && <GuideView retreatId={id} guide={guide} />}
        {viewAllowed && !dataLoading && activeView === "todos" && <TodosView todos={todos} />}
        {viewAllowed && !dataLoading && activeView === "programs" && <PublishedProgramsView programs={programs} groups={groups} />}
      </main>

      {searchOpen && (
        <SearchOverlay
          data={searchData}
          onClose={() => setSearchOpen(false)}
          onJump={nextView => { selectView(nextView); setSearchOpen(false); }}
        />
      )}

    </div>
  );
}
