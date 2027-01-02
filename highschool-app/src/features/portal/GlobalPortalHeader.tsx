"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { CaretDown, DotsThree, LockKey, SignOut, UserCircle } from "@phosphor-icons/react";
import { useAuth } from "@/context/AuthContext";
import type { MyPageTab } from "./MyPageModal";
import PortalSearch from "./PortalSearch";
import ThemeToggle from "@/components/ThemeToggle";
import ViewModeToggle from "@/components/ViewModeToggle";
import OverlayShell from "@/components/OverlayShell";
import MinistryIcon, { type MinistryIconName } from "@/components/MinistryIcon";
import { useViewMode } from "@/context/ViewModeContext";
import { canAccessArea, canAccessSundayTeam, canEditArea, canManageRolesOf } from "./accessPolicy";
import { SUNDAY_MINISTRY_TEAMS } from "./featureCatalog";
import { accessibleTeamKeys, canViewSemesterOperations } from "@/features/teams/teamModel";
import styles from "./GlobalPortalHeader.module.css";

const MyPageModal = dynamic(() => import("./MyPageModal"), { ssr: false });

type GlobalArea = "home" | "teams" | "training" | "events" | "meetings" | "operations" | "library" | "help";
type MyPageSession = { pathname: string; uid: string; initialTab: MyPageTab };

type NavItem = { href: string; label: string; hint: string; allowed: boolean };

function PermissionLabel() {
  return <small className={styles.permissionLabel}>권한 필요</small>;
}

/**
 * 상단 메뉴의 클릭 드롭다운. 팀 목록을 키보드·바깥클릭으로 일관되게 다룬다.
 * 열림 상태는 부모가 들고 있어 한쪽을 열면 다른 쪽이 닫힌다.
 */
function NavDropdown({ label, items, active, open, onOpen, onClose }: {
  label: string;
  items: NavItem[];
  active: boolean;
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  // 드롭다운 닫기는 이벤트에서만 한다(effect에서 setState하면 cascading render).
  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      // 사라질 메뉴 링크의 포커스를 버튼으로 돌리되 다른 대화상자의 포커스는 유지한다.
      if (ref.current?.contains(document.activeElement)) {
        event.preventDefault();
        triggerRef.current?.focus();
      }
      onClose();
    }
    function onPointerDown(event: MouseEvent | TouchEvent) {
      if (!ref.current?.contains(event.target as Node)) onClose();
    }
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
    };
  }, [open, onClose]);

  return (
    <div
      ref={ref}
      className="portal-nav-dropdown relative"
    >
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        onClick={open ? onClose : onOpen}
        className="portal-nav-link"
        data-active={active ? "true" : undefined}
      >
        <MinistryIcon name="teams" size={20} />{label}
        <CaretDown aria-hidden="true" size={12} weight="bold" />
      </button>
      {open && (
        <div className="portal-dropdown-panel absolute left-0 top-full z-[70] w-56 pt-1.5">
          <div className="portal-menu">
            {items.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                prefetch={item.allowed ? undefined : false}
                onClick={onClose}
                className={styles.menuItem}
              >
                {item.label}
                {!item.allowed && <PermissionLabel />}
                <span className={styles.menuHint}>{item.hint}</span>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function activeArea(pathname: string): GlobalArea {
  if (pathname === "/") return "home";
  if (pathname.startsWith("/teams") || pathname.startsWith("/sunday-ministry")) return "teams";
  if (pathname.startsWith("/meetings")) return "meetings";
  if (pathname.startsWith("/training")) return "training";
  if (pathname.startsWith("/operations") || pathname.startsWith("/semester")) return "operations";
  if (pathname.startsWith("/library/help")) return "help";
  if (pathname.startsWith("/library") || pathname.startsWith("/ministry-guide")) return "library";
  if (pathname.startsWith("/help") || pathname.startsWith("/suggestions")) return "help";
  return "events";
}

const AREA_LABEL: Record<GlobalArea, string> = {
  home: "통합 홈",
  teams: "사역팀",
  training: "신앙훈련",
  events: "수련회",
  meetings: "수련회 회의록",
  operations: "운영센터",
  library: "자료",
  help: "도움말",
};

export default function GlobalPortalHeader() {
  const pathname = usePathname();
  const { user, loading, roles, teamMemberships, signOut } = useAuth();
  const { mode, isViewportMobile } = useViewMode();
  const [myPage, setMyPage] = useState<MyPageSession | null>(null);
  const [openMenu, setOpenMenu] = useState<"teams" | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const currentArea = activeArea(pathname);
  // 다른 업무로 이동하면 이전 모달을 폐기한다. 뒤로가기로 돌아와도 다시 열리지 않는다.
  if (myPage && (myPage.pathname !== pathname || myPage.uid !== user?.uid)) {
    setMyPage(null);
  }
  const openMyPage = useCallback((tab: MyPageTab = "dashboard") => {
    if (!user) return;
    setMyPage({ pathname, uid: user.uid, initialTab: tab });
  }, [pathname, user]);
  const openTeam = useCallback(() => {
    if (!canManageRolesOf(roles)) return;
    openMyPage("team");
  }, [openMyPage, roles]);
  const closeMenu = useCallback(() => setOpenMenu(null), []);
  const openTeams = useCallback(() => setOpenMenu("teams"), []);

  useEffect(() => {
    window.addEventListener("portal:open-team", openTeam);
    return () => window.removeEventListener("portal:open-team", openTeam);
  }, [openTeam]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setMobileMenuOpen(false);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [mobileMenuOpen]);

  if (loading || !user) return null;

  const isMobilePreview = !isViewportMobile && mode === "mobile";

  const operationsAllowed = canViewSemesterOperations(roles, teamMemberships) || canManageRolesOf(roles);
  const trainingAllowed = canAccessArea("semester", roles);
  const eventsAllowed = canAccessArea("retreat-admin", roles) || canAccessArea("retreat-field", roles);
  const teamKeys = teamMemberships
    ? accessibleTeamKeys(roles, teamMemberships)
    : SUNDAY_MINISTRY_TEAMS.filter((team) => canAccessSundayTeam(team.key, roles)).map((team) => team.key);
  const teamItems: NavItem[] = SUNDAY_MINISTRY_TEAMS
    .map((team) => ({
      href: `/teams/${team.key}`,
      label: team.label,
      hint: team.hint,
      allowed: teamKeys.includes(team.key),
    }));

  const areaItems: { area: GlobalArea; href: string; label: string; shortLabel?: string; icon: MinistryIconName; allowed: boolean }[] = [
    { area: "teams", href: "/teams", label: "사역팀", icon: "teams", allowed: true },
    { area: "training", href: "/training", label: "신앙훈련", icon: "training", allowed: trainingAllowed },
    { area: "events", href: "/events", label: "수련회", icon: "retreats", allowed: eventsAllowed },
    { area: "meetings", href: "/meetings", label: "수련회 회의록", shortLabel: "회의록", icon: "meetings", allowed: canEditArea("retreat-admin", roles) },
    { area: "operations", href: "/operations", label: "운영센터", icon: "operations", allowed: operationsAllowed },
    { area: "library", href: "/library", label: "자료", icon: "library", allowed: true },
  ];

  // PC에서 모바일버전을 볼 때 이 헤더는 사이트 내비게이션이 아니라 미리보기
  // 제어 막대만 담당한다. 실제 모바일 헤더와 메뉴는 430px 프레임 안의 앱이 렌더한다.
  if (isMobilePreview) {
    return (
      <>
        <header className="portal-preview-toolbar" aria-label="모바일 미리보기 제어">
          <div className="portal-preview-toolbar__inner">
            <Link href="/" className="portal-preview-toolbar__brand" aria-label="분당우리교회 서현고등부 홈으로">
              <span className="portal-brand-mark" aria-hidden="true" />
              <span>모바일 화면 미리보기</span>
            </Link>
            <div className="portal-preview-toolbar__controls">
              <ViewModeToggle />
              <ThemeToggle showLabel />
              <button onClick={() => openMyPage()} className="portal-compact-action portal-compact-action--account">
                <UserCircle aria-hidden="true" size={16} />
                <span>마이페이지</span>
              </button>
              <span className="portal-account-name">{user.displayName || user.email}</span>
              <button onClick={() => void signOut()} className="portal-compact-action portal-compact-action--quiet" aria-label="로그아웃">
                <span>로그아웃</span>
              </button>
            </div>
          </div>
        </header>
        {myPage && <MyPageModal initialTab={myPage.initialTab} onClose={() => setMyPage(null)} />}
      </>
    );
  }

  return (
    <>
      <header className="global-portal-header">
        <div className="global-portal-inner">
          <Link href="/" className="portal-brand group" aria-label="분당우리교회 서현고등부 홈으로">
            <span className="portal-brand-mark" aria-hidden="true" />
            <span className="portal-brand-name hidden sm:inline">서현고등부<span className={styles.brandSubtitle}>우리의 사역을 한곳에서</span></span>
          </Link>

          <button
            type="button"
            className="portal-mobile-area"
            onClick={() => setMobileMenuOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={mobileMenuOpen}
          >
            <span>{AREA_LABEL[currentArea]}</span>
            <CaretDown aria-hidden="true" size={13} weight="bold" />
          </button>

          <nav className={`portal-nav ${openMenu ? "portal-nav-menu-open" : ""}`} aria-label="통합 사역 메뉴">
            <NavDropdown label="사역팀" items={[{ href: "/teams", label: "전체 사역팀", hint: "팀을 선택해 학기와 주일 업무를 확인", allowed: true }, ...teamItems]} active={currentArea === "teams"} open={openMenu === "teams"} onOpen={openTeams} onClose={closeMenu} />
            {areaItems.slice(1).map((item) => <Link key={item.area} href={item.href} prefetch={item.allowed ? undefined : false} className={`portal-nav-link ${styles.areaLink}`} aria-current={currentArea === item.area ? "page" : undefined}>
              <MinistryIcon name={item.icon} size={20} /><span>{item.label}</span>{!item.allowed && <PermissionLabel />}
            </Link>)}
          </nav>

          <div className="portal-header-tools">
            <div className="portal-account-row portal-account-row--desktop">
              <ViewModeToggle />
              <ThemeToggle />
              <button onClick={() => openMyPage()} className="portal-compact-action portal-compact-action--account">
                <UserCircle aria-hidden="true" size={18} />
                <span className="portal-account-name">{user.displayName || user.email}</span>{" "}
                <span className="portal-account-hint">마이페이지</span>
              </button>
              <button onClick={() => void signOut()} className="portal-compact-action portal-compact-action--quiet" aria-label="로그아웃">
                <SignOut aria-hidden="true" className="sm:hidden" size={16} /><span className="hidden sm:inline">로그아웃</span>
              </button>
            </div>
            <PortalSearch />
            <button
              type="button"
              className="portal-mobile-more"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="사이트 메뉴 열기"
              aria-haspopup="dialog"
              aria-expanded={mobileMenuOpen}
            >
              <DotsThree aria-hidden="true" size={22} weight="bold" />
            </button>
          </div>
        </div>
      </header>
      <nav className="portal-mobile-bottom-nav" aria-label="주요 메뉴">
        {areaItems.map((item) => <Link key={item.area} href={item.href} prefetch={item.allowed ? undefined : false} aria-current={currentArea === item.area ? "page" : undefined}>
          <span className={styles.mobileNavIcon}><MinistryIcon name={item.icon} size={22} />{!item.allowed && <LockKey className={styles.mobileLock} size={13} weight="bold" aria-hidden="true" data-permission-indicator />}</span><span>{item.shortLabel ? <><span className="sr-only">{item.label}</span><span aria-hidden="true">{item.shortLabel}</span></> : item.label}</span>{!item.allowed && <span className="sr-only">권한 필요</span>}
        </Link>)}
      </nav>
      {mobileMenuOpen && (
        <OverlayShell
          label="사이트 메뉴"
          onClose={() => setMobileMenuOpen(false)}
          variant="bottom-sheet"
          panelClassName="portal-mobile-sheet"
        >
            <div className="portal-mobile-sheet-handle" aria-hidden="true" />
            <p className="portal-mobile-sheet-title">내 계정</p>
            <div className="portal-mobile-account">
              <button onClick={() => {
                setMobileMenuOpen(false);
                openMyPage();
              }}>
                <UserCircle aria-hidden="true" size={18} />
                <span>마이페이지</span>
              </button>
              <ThemeToggle showLabel />
              <button onClick={() => void signOut()}>
                <SignOut aria-hidden="true" size={18} />
                <span>로그아웃</span>
              </button>
            </div>
            <p className="portal-mobile-sheet-title">사역 메뉴</p>
            <nav className="portal-mobile-links" aria-label="모바일 통합 사역 메뉴">
              <Link href="/" aria-current={currentArea === "home" ? "page" : undefined} onClick={() => setMobileMenuOpen(false)}>홈</Link>
              {areaItems.map((item) => <Link key={item.area} href={item.href} prefetch={item.allowed ? undefined : false} aria-current={currentArea === item.area ? "page" : undefined} onClick={() => setMobileMenuOpen(false)}><MinistryIcon name={item.icon} size={22} />{item.label}{!item.allowed && <PermissionLabel />}</Link>)}
              <Link href="/library/help" aria-current={pathname.startsWith("/library/help") ? "page" : undefined} onClick={() => setMobileMenuOpen(false)}>사이트 사용법</Link>
              <Link href="/help/feedback" aria-current={pathname.startsWith("/help") || pathname.startsWith("/suggestions") ? "page" : undefined} onClick={() => setMobileMenuOpen(false)}>문제 제보</Link>
            </nav>
            <p className="portal-mobile-sheet-title">팀 바로가기</p>
            <nav className="portal-mobile-links" aria-label="모바일 팀 메뉴">
              {teamItems.map((item) => <Link key={item.href} href={item.href} prefetch={item.allowed ? undefined : false} onClick={() => setMobileMenuOpen(false)}>{item.label}{!item.allowed && <PermissionLabel />}</Link>)}
            </nav>

        </OverlayShell>
      )}
      {myPage && <MyPageModal initialTab={myPage.initialTab} onClose={() => setMyPage(null)} />}
    </>
  );
}
