# 고등부 통합 웹페이지 운영 지침

## 2026-10-23 통합 화면 리모델링 계약

- 상단/모바일 주요 메뉴는 `사역팀 · 신앙훈련 · 수련회 · 수련회 회의록 · 운영센터 · 자료`다. 기존 URL·역할·데이터 경로는 유지하며 제한된 메뉴도 보이되 prefetch 없이 기존 접근 게이트로 안내한다. 공통 시각 기준은 `DESIGN.md`, Lucian 아이콘의 MIT 고지는 `public/notices/lucian-icons.txt`에 있다.
- 수련회 첫 방문에는 자동 선택하지 않는다. 명시 선택 → 행정·프로그램 준비·현장 업무 순서이며 상세 복귀 URL은 `/events?retreat={id}`다. 카드 hover로 선택/일정 저장 대상을 바꾸지 않는다. 공유 일정은 여러 수련회의 공통 자료임을 구분한다.
- 프로그램 기본 화면은 프로그램 목록이다. 프로그램 선택 후 네 준비 단계를 사용하고 전체 도구는 별도 선택 메뉴로 연다. 미저장 초안은 목록·프로그램 전환 전에 확인하며 현장 최초 공유·재공유·공유 해제 전에 저장해야 한다. 실패한 신규 항목 입력은 남긴다.
- `/meetings`는 기존 수련회 프로그램 회의록 조회 허브다. 선택한 수련회의 PIN과 `canEditArea("retreat-admin")`를 통과해야 private 회의를 구독한다. 편집은 `/events/{id}/programs?workspace=programs&program={programId}&section=overview&meeting=1&meetingId={meetingId}`로 같은 원장을 연다. 새로운 회의 저장 경로나 공개 사본을 만들지 않는다.
- 학기/수련회 기본 권한과 `teamMemberships` 담당 연결은 다르다. 역할 이름만 보고 팀 접근을 추론하지 않는다. 팀 연결 수정은 기존 허용 학기 등 필드를 보존한다. 계정 전환 시 검색 결과·초안·조회 구독을 격리한다.
- 합성 신규 스탭 E2E는 계정·검색, 수련회 선택, 회의록, 프로그램 연결도 포함한다. 로컬 공유 서버용 `playwright.remodel.config.ts`와 CI 기본 config는 같은 시나리오를 사용하며 운영 DB/SDK 접속을 차단한다.


루트 `../CLAUDE.md`가 최우선 규칙입니다. 이 문서는 통합 앱에만 해당하는 보충 지침입니다.

## 목적

### 학생 이동 후 과거 신청과 현재 원장 연결 (2026-09-12)
- **접근법**: `applicationForRosterPerson`으로 기존 신청을 찾는다 → 접수 저장·삭제·비공개 정보는 기존 신청 키를 유지한다 → `rosterContact`와 찬양 `officialRosterReader`에서 personId로 현재 학생을 확인한다.
- **판단 질문**: 과거 신청 키를 교체하면 학기 출석·비공개 자료·찬양 연결이 끊긴다. 학생 앱에서 다른 앱 경로를 역방향 수정하지 않는다. 찬양 정상 후보는 단건 조회를 유지하고 이동 후보가 있을 때만 연도 명단의 유일한 영구 ID를 확인한다. 이름만 같은 학생은 연결하지 않는다.
- **재사용 규칙**: `rosterIdentity.test.ts`, `movedRoster.test.ts`, `rosterRead.test.ts`의 이동·동명이인·키 충돌 계약을 유지하고 새친구 삭제의 결정적 ID 보호를 완화하지 않는다.

학기 운영, 팀·주일 운영, 수련회 행정, 이가드 현장 기능을 `highschool-app` 한 코드베이스와 배포 단위로 운영합니다. 독립 `retreat-app`·`iguard-app`은 2026-08-05 제거했지만 운영 DB 경로와 데이터 형태는 그대로 유지합니다.

## 라우트

- `/`: 통합 홈
- `/ministry-guide`: 위키에서 추린 월별 사역 흐름·부서 운영 가이드 라인(권한 있는 담당자 편집 가능)
- `/teams`, `/teams/[team]`: 팀 중심 운영의 기본 진입점. 각 팀 안에서 상시 업무와 연결된 학기(`terms/[semesterId]`)를 함께 관리합니다. `/teams/[team]`은 `SUNDAY_MINISTRY_TEAMS`로 빌드 때 만드는 정적 화면이므로 서버에서 `searchParams`·쿠키·개인 자료를 읽지 않고, 권한은 `TeamWorkspace`가 판정합니다.
- `/training`, `/training/terms/[semesterId]/[section]`: 기존 `semesters/*` 학기 원장을 그대로 읽는 훈련 중심 진입점. 훈련반·명단·훈련 출석·커리큘럼을 모으며 별도 DB를 만들지 않습니다. 연락처는 Rules와 같은 중앙 역할만 `semestersPrivate/*`에서 신청 ID로 결합합니다.
- `/operations`, `/operations/semesters/[semesterId]`: 통합관리자·교역자·행정팀의 학기 개설·신청·배치·공용 자료·계정·로그 운영센터입니다. `/semesters`, `/semester/[id]`는 기존 주소 호환용으로 유지합니다.
- `/sunday-ministry`, `/sunday-ministry/[team]`: 기존 주일 업무 주소. 팀은 `행정팀`(`admin`)·`바나바팀`(`barnabas`)·`예배팀`(`worship`)·`찬양팀`(`praise`)·`미디어팀`(`media`)·`기획디자인팀`(`design`) 여섯이며 팀 중심 주소와 같은 원장을 사용합니다.
- `/events`, `/events/[id]`: 수련회 선택 및 행정. `/retreats`, `/retreat/[id]`는 기존 주소 호환입니다.
- `/meetings`: 선택한 수련회의 기존 프로그램 회의록 조회 및 원본 편집기 연결
- `/programs`, `/retreat/[id]/programs`: 수련회 프로그램 준비. 수련회당 기본 2개 초안을 선택 생성하고 필요하면 3개 이상으로 늘립니다.
- `/retreat/[id]/field`: 이가드 현장 운영

서비스 이름은 **분당우리교회 서현고등부**이고, 운영 주소는 `https://woorihigh-app.vercel.app` 입니다(구 `highschool-app-flame.vercel.app`은 2027-01-02에 삭제했습니다).

2026-09-27 사용자 결정: 이 사이트는 **우리 고등부 내부 운영 플랫폼**이다. 로그인 전후 안내는 교역자·행정팀·팀장·교사·스탭이 이번 주 맡은 일을 찾고 같은 기록을 확인하는 데 집중한다. 타부서·타교회 도입이나 구매를 권하는 문구를 다시 넣지 않는다.

**배포는 2026-08-29부터 자동입니다.** Vercel 프로젝트가 `k10k10k10-git/woori-high-apps`에 연결돼 있고 Root Directory는 `highschool-app`입니다 — `main`에 푸시하면 배포가 시작됩니다. 수동 배포가 필요하면 **저장소 루트에서** `npx vercel --prod`를 실행하세요(`.vercel/` 링크가 루트에 있고 Root Directory가 앱 폴더라, 앱 폴더 안에서 실행하면 경로가 어긋나 깨집니다). Ignored Build Step `scripts/ignore-build.mjs`가 걸려 있어 이 폴더 밖만 바뀐 푸시와 요금 한도를 넘긴 뒤의 푸시는 빌드를 건너뜁니다 — 그때 새 배포가 안 잡히는 건 정상이고, 한도를 푸는 방법은 `OPERATIONS.md`에 있습니다.

## 화면 셸 규칙

- 사이트 제목·계정·로그아웃·상단 메뉴는 `GlobalPortalHeader` 하나만 담당합니다. 하위 화면에 "수련회 행정시스템" 같은 제목 줄을 다시 만들지 않습니다(제목 2줄 중복 금지).
- PC 헤더의 계정 제어 순서는 **`PC버전/모바일버전` → `라이트/다크 모드` → `마이페이지`**입니다. 저장된 선택이 없는 첫 접속만 실제 900px 이하 뷰포트를 모바일 기본값으로 사용하며, 사용자가 고른 화면 모드는 이후 창 너비보다 우선합니다. `PC버전`은 처음부터 같은 출처의 최소 960px(2027-01-02, 이전 1280px) iframe 하나에서 실행해 창을 줄이거나 늘려도 React 트리와 문서를 교체하지 않으며, 960px까지는 창 폭에 맞추고 그보다 좁은 창만 가로 스크롤로 PC 화면을 유지합니다. `모바일버전`은 PC용 미리보기 제어 막대 아래 같은 출처의 430px iframe으로 실행합니다. 내부 프레임 표식 `__portalFrame=desktop`은 바깥 주소에 노출하지 않고, iframe의 경로만 바깥 URL과 동기화합니다. 두 iframe 모두 첫 `src`를 고정하며(`PinnedPortalFrame`), 안쪽 이동에 맞춰 `src`를 바꾸면 메뉴를 누를 때마다 문서가 통째로 다시 로드됩니다. 데스크톱 DOM을 CSS로 억지 축소하거나 반응형 분기를 수동 덮어쓰지 않습니다.
- 모바일 학기 화면은 `출석 / 신청·배치 / 커리큘럼 / 운영`, 팀·주일 화면은 팀 선택 후 해당 팀 탭, 방학 현장은 `큐카드 / 포스트 / 인원체크 / 정보`를 1차 업무축으로 씁니다. 유효한 `?tab=`이 있으면 화면 폭보다 먼저 적용하고, 쿼리가 없는 모바일 학기 진입에만 출석을 기본으로 둡니다. PC의 기존 상세 탭과 URL은 제거하지 않습니다.
- 상단과 모바일 주요 메뉴는 **사역팀 / 신앙훈련 / 수련회 / 수련회 회의록 / 운영센터 / 자료** 순서입니다. 사역팀은 공용 `NavDropdown`의 클릭 메뉴로 전체 사역팀과 여섯 팀을 엽니다. 키보드 Tab·Escape 및 바깥 클릭을 지원하고 hover로 메뉴나 선택 대상을 바꾸지 않습니다. 홈은 브랜드 링크로, 도움말·건의사항은 보조 메뉴로 접근합니다. 접근 제한 메뉴도 표시하되 권한 안내와 기존 게이트를 유지합니다.
- **팀·주일 운영의 팀·탭 배치는 `featureCatalog.ts`의 `SUNDAY_MINISTRY_TEAMS`가 단일 원천**입니다. 화면이나 헤더에서 팀 목록을 다시 적지 않습니다. 팀별 `tabs`의 합집합은 반드시 `SUNDAY_MINISTRY_TABS`와 같아야 하며(중복 배치도 금지) `featureCatalog.test.ts`가 이 계약을 지킵니다 — 팀을 늘리거나 탭을 옮길 때 탭이 조용히 사라지는 것을 막습니다. 찬양팀은 `PRAISE_TABS`의 다섯 탭을 사용합니다. 미디어·기획디자인팀은 기능 확정 전까지 `tabs`가 비어 있고, 탭 바 없이 준비 중 화면만 렌더합니다.
- **팀 권한은 `teamMemberships/{teamKey}`의 `role`·`active`·선택적 `semesters`가 원천**입니다. 두 계정 버킷에 나뉜 연결은 병합해 읽고, `viewer`는 조회만 하며, 학기 범위가 있으면 그 학기의 목표·커리큘럼·출석만 수정합니다. 스탭팀장은 모든 팀의 공개 운영 기록을 조회하지만 현재 Rules에 맞춰 연결된 팀만 수정합니다. 팀 학기 명단의 연락처는 팀 조회 범위 안에서 `classes/*`·`teacherStaff/*` 공식 원장값만 보여주며, 일반 팀원에게 `semestersPrivate/*` 신청서 값을 열지 않습니다. 공용 자료 수정은 운영센터에서만 허용합니다. UI와 Firebase Rules 중 한쪽만 넓히지 마세요.
- **예배팀 자리 배치**(`features/sundayWorship`)는 Rules를 바꾸지 않으려고 **사역 가이드와 같은 공유 노드**(`prepMilestones`)에 `sourceSite=sunday-worship-seating` 조각으로 저장합니다. `note`가 500자 제한이라 **분단 하나 = 레코드 하나**로 쪼개고, id는 `ws_{YYYYMMDD}_{부}_{분단}`으로 결정적입니다. 분단을 줄이면 남은 레코드를 같은 update에서 `null`로 지워 화면에 없는 분단이 DB에만 남지 않게 합니다. **일정 구독 두 곳**(`lib/db/shared.ts`·`features/iguard/lib/db.ts`)이 `isWorshipMilestone`으로 이 조각을 걸러냅니다 — 새 조각을 추가하면 두 곳 모두 갱신하세요.
- 화면은 **줄 × 분단 표**입니다. 왼쪽에 줄 번호를 세우고 분단을 열로 놓아 실제 좌석표와 같은 모양으로 읽습니다. **줄 높이는 `gridTemplateRows`로 고정값(`3.75rem`)을 줍니다** — `auto`로 두면 내용이 있는 줄만 커져 분단끼리 줄이 어긋나고, 좌석표에서 줄 정렬은 장식이 아니라 기능입니다. 칸 안 숫자는 `.input`을 쓰지 않고 직접 그려(`CELL_NUMBER`) 글자처럼 납작하게 둡니다.
- 칸 안 숫자는 **`2줄`처럼 단위를 붙여** 보여줍니다. `type="number"`는 웹킷 스피너가 좁은 폭을 다 먹어 숫자가 사라지므로 **`type="text" + inputMode="numeric"`**을 쓰고 입력값에서 숫자만 걸러 받습니다. 입력칸 폭을 글자 수에 맞춰야 단위와 붙어 보이는데, 그러면 클릭 영역이 좁아지므로 `label`로 감싸 "줄" 글자를 눌러도 포커스가 잡히게 합니다.
- 칸 색은 **고정석(에메랄드) / 자동 계산값과 다른 칸(앰버) / 그대로(기본)** 세 가지이고, "고친 칸"은 저장하지 않고 `block.rows !== rowsForAverage(...)`로 파생합니다. 하단 범례가 이 세 가지를 설명합니다.
- 격자는 **분단 × 분단별 줄**이고 **한 반이 여러 줄을 차지**합니다. 배치도의 `1-5(2)`는 인원이 아니라 그 반이 쓰는 **줄 수**입니다. 인접은 같은 분단의 위아래(앞뒤)와 인접 분단의 같은 줄(좌우)이며, 블록이 **위에서 두 줄과 겹치면 앞자리**입니다(`isFrontBlock`).
- **줄 수 = 올림((지난 3주 출석 평균 + 담임 1명) / 한 줄 의자 6개)** 입니다(`rowsForAverage`). 전체 명단으로 계산하면 허수가 많아 출석 평균을 씁니다. 출석은 `O`를 세며 이전 저장값 `T`도 `O`로 호환 처리합니다. 셀 키는 학생 출석부의 `evKey`와 같은 `{월 인덱스}-{그 달 몇 번째 주일}` 규칙입니다(`sundayCellKey`) — 이 규칙이 어긋나면 출석을 못 읽습니다. 해가 바뀌는 주는 다른 연도 노드라 계산에서 뺍니다.
- 화면의 반 라벨은 `학년-반`이고 **예배 부는 classKey(`part-grade-class`)의 앞자리**로 매칭합니다(`classKeysForService`).
- **디자인은 우리틴즈 디자인 시스템을 따릅니다**(2026-12-27). 색 토큰은 `globals.css`, Tailwind 색 이름의 대응은 `src/app/palette.css`, 화면 폭은 `.workspace-wrap`(1360px)입니다. 메뉴는 위쪽에 두며 규칙은 `DESIGN.md`의 "우리틴즈 디자인 시스템"을 보세요.
- **글자 크기·굵기·모서리는 역할로 고릅니다** — 원천은 `src/app/type-roles.css`이고 Tailwind도 같은 값을 씁니다(`text-xs`=13, `text-sm`=14, `text-base`=16, `text-lg`=18, `text-xl`=22, `text-2xl`=28px). 새 CSS는 숫자 대신 `var(--role-body)`처럼 씁니다. 역할표는 `DESIGN.md`의 "화면 위계 기준"을 보세요.
- ⚠ 이 화면의 숫자 입력칸은 **폭을 감싼 div로, 글꼴·좌우 여백을 인라인 style로** 줍니다(`NUMBER_INPUT`). `.input`이 `@layer` 밖이라 `w-*`·`text-xs`를 모두 이기고, 기본 좌우 패딩 14px씩이면 콘텐츠 폭이 14px만 남아 숫자가 잘립니다(실제로 반 이름 폭이 0이 된 적 있음). **`min-h-*`도 마찬가지로 먹히지 않습니다** — 예배 자료의 본문 textarea는 `BODY_TEXTAREA` 인라인 style로 높이를 줍니다(유틸리티만 쓰면 320px가 65px로 찌그러집니다).
- **예배 담당표**(`sourceSite=sunday-worship-duty`)는 역할 한 줄 = 레코드 하나이고, **학생 명단을 구독하지 않습니다** — 이름은 직접 입력합니다. 명단을 끌어오면 이 화면 하나 때문에 개인정보 공개 범위를 새로 정해야 하므로, 편의를 위해 명단 연동을 추가하지 마세요.
- **예배 자료**(`sourceSite=sunday-worship-doc`)는 본문이 500자를 넘으므로 320자 조각으로 나눠 저장하고 읽을 때 합칩니다. **조각이 하나라도 비면 그 문서는 기본값을 씁니다** — 반쪽 문서를 만들지 않기 위한 계약이고 `worshipContent.test.ts`가 지킵니다. 기본 문서는 `DEFAULT_WORSHIP_DOCS`이고 저장된 수정본이 그 위를 덮습니다.
- 팀 라우트를 오갈 때 클라이언트가 재사용될 수 있으므로 **선택 탭은 렌더 중 파생으로 보정**합니다(`tabs.find(...) ?? tabs[0]`). effect에서 setState로 맞추면 실수 13(시계·자동 선택이 사용자 선택을 덮음)과 같은 부류의 회귀가 납니다.
- 우측 계정 메뉴의 **마이페이지**는 모든 로그인 사용자에게 열고 `대시보드`·`내 사역`·`내 요청`을 공통 제공한다. 관리 3탭(`팀원 관리`·`요청사항`·`활동 로그`)도 모든 계정에 표시하되 접근 capability가 없으면 안내만 보여준다. 허용된 관리 탭은 각각 `/operations/accounts`·`/operations/requests`·`/operations/activity`로 연결하며 중복 관리 편집기를 마이페이지에 마운트하지 않는다. 링크는 prefetch를 끄고, 일반 내부 클릭은 같은 경로여도 모달을 닫으며 수정키 클릭은 유지한다. 역할별 대시보드는 `accessPolicy.ts`의 capability로 일정과 바로가기를 필터링하며 역할 문자열을 컴포넌트에서 직접 비교하지 않는다. 학기 신청과 현장 스탭 연결은 현재 계정 이름 후보가 유일할 때만 표시하고 동명이면 미연결 상태를 유지한다. 별도 집계 노드를 만들지 않고 기존 `semesters`·`retreats`·`prepMilestones`·`iguard`·본인 `siteRequests`를 활성 탭에서 실시간 구독한다. 사이트 건의사항은 공유가 아니라 `iguardPending/{uid}/siteRequests/{requestId}`로 전송한다. 이 경로는 기존 Rules의 사용자 자기 읽기·쓰기와 통합관리자 전체 읽기·쓰기를 재사용하며, 접근 승인 필드(`email`·`name`·`requestedAt`)와 반드시 분리해 정규화한다. 승인·거절 시 사용자 노드 전체를 지우지 말고 접근 필드만 지워 요청을 보존한다. 첨부는 JPEG로 재인코딩·축소한 뒤 파일 저장소(`@/lib/supabaseStorage`, 버킷 `highschool`)의 `site-requests/{uid}/{requestId}/attachment.jpg`에 두고, RTDB 요청에는 이름·크기·Storage 경로·다운로드 주소만 저장한다. 분리 전 `dataUrl` 첨부는 읽기 호환만 유지한다. 요청 삭제 시 Storage 파일을 먼저 지우고 요청 레코드를 지운다. 해결 시 `resolvedAt`을 기록하고 작성자는 다음 로그인 때 한 번 알림을 받은 뒤 `notifiedAt`을 남긴다.
- **방학 중 사역 홈은 화면 하나**입니다. 세 경로 모두 `features/portal/VacationHome.tsx`를 렌더하고, `mode`("admin"/"program"/"field")로 **수련회에 들어갔을 때의 목적지만** 달라집니다(행정 화면 / 프로그램 준비 / 현장 화면). 목록·수련회 기간·준비 일정 캘린더는 완전히 같은 컴포넌트를 씁니다. 각 라우트는 로그인·권한 게이트와 도메인 전용 요소(행정: 폼 가이드·삭제·브레인스토밍 / 프로그램: 프로그램별 편집 / 현장: PIN 배지·현장 관리자)만 슬롯으로 넘깁니다.
- **프로그램 준비의 공개 원본은 `retreats/{id}/programs/{programId}`**입니다. 한 수련회 안에 프로그램을 여러 개 두고, 각 프로그램의 `posts`에는 게임·묵상·영상·브리핑·이동·세팅·예배·정리처럼 서로 다른 `activityType`을 섞습니다. 기존 게임 데이터는 `activityType`이 없어도 그대로 게임으로 읽습니다. `tasks`는 `todo / doing / blocked / done` 실행 상태를 쓰되 구버전 `done` boolean도 계속 읽습니다. 준비회의 원문과 결정은 현장 역할에 노출하지 않고 **`retreatsPrivate/{id}/programMeetings/{programId}/{meetingId}/decisions/{decisionId}`**에 둡니다. private 구독은 편집 권한자에게만 열고 공개 프로그램 캐시에 넣지 않으며, 결정→할 일 전환은 결정적 작업 ID와 최신값 사전 확인 후 public 작업·private 링크를 root multi-location update 한 번으로 반영해 재시도에도 기존 작업을 덮지 않습니다. `competitionTeams`는 프로그램 안에서만 여러 기본 조를 묶는 연합팀이며, **행정 `groups`를 절대 수정하지 않고 groupIds로 참조만** 합니다. 화면 방문만으로 초안·회의·팀을 만들지 않고 사용자가 만들기·추가·적용을 눌렀을 때만 씁니다. **현장의 구독은 `features/iguard/lib/db.ts`의 읽기 전용 영역을 거칩니다** — 훅이 `@/lib/db` 배럴을 직접 쓰면 삭제·수정 함수까지 사정권에 들어옵니다. 편집기는 작성 중 들어온 원격 갱신으로 초안을 덮지 않으며, 상태·종류·활동 라벨은 메타 함수로 읽어 모르는 과거 값에도 화면이 죽지 않게 합니다.
- **수련회 프로그램 준비는 프로그램 목록으로 시작**하며, 수련회 전체 도구 선택 메뉴에 기존 6개 업무를 유지합니다 — `한눈에 보기 / 프로그램 준비 / 시간·장소 / 준비물·비용 / 담당자·할 일 / 현장 공유`. 단일 원천은 `PROGRAM_WORKSPACE_SECTIONS`이고 현재 화면은 URL 쿼리 `?workspace=`에 둡니다. 프로그램 선택·형식별 생성·검색·순서 변경은 `ProgramCatalog` 한 곳에서 제공하고, 한눈에 보기는 막힌 준비·기한·다가오는 할 일을 집계합니다. 목록 이동은 초안 취소 보호를 거쳐 이전 프로그램·섹션 선택을 지우며, 검색 중에도 전체 목록의 순번과 이동 경계를 사용합니다. 작업 완료와 현장 점검 진행률은 모바일에서도 둘 다 보여줍니다. 여러 프로그램을 가로지르는 일정·물품·업무 화면은 집계와 빠른 상태 변경을 제공하되, 이름·규칙·진행안 같은 상세 수정은 프로그램 원본으로 연결합니다. 프로그램 상세 안의 4개 섹션은 처음 온 스탭도 순서를 알 수 있게 `1 기획 시작 / 2 진행 순서 / 3 준비물·담당 / 4 확인·현장 공유`이며 `PROGRAM_SECTIONS`와 `?section=`을 씁니다. 목록 행과 섹션을 지정하지 않은 프로그램 열기는 같은 `catalogNextAction`으로 다음 입력을 안내합니다. 명시한 섹션과 공유 URL은 유지하며 생성 직후는 기본 정보에서 시작합니다. 상세 준비 단계는 방향키·Home·End 이동을 지원하고, 전체 도구는 native select의 키보드 조작을 사용합니다. 본문 fieldset은 수동 초안 저장, 활동·역할·물품·할 일·회의는 하위 경로에 즉시 저장합니다. 진행 블록 일괄 붙여넣기는 TSV 미리보기를 거쳐 한 번의 root multi-location update로 추가하고, 행 순서는 `posts/{postId}/order`만 바꿉니다. ⚠ **본문 저장 payload에서 `tasks`·`meetings`·`posts`·`items`·`roles`·`competitionTeams`·`releases`·`activeReleaseId`를 반드시 제거**하세요 — 하나라도 남으면 다른 사람이 추가한 하위 항목이나 현장 배포본을 덮을 수 있습니다.
- **현장 공유는 변경 불가 배포본을 만듭니다.** 10개 현장 준비 기준과 실행 할 일이 모두 완료된 현재 원본을 `releases/{releaseId}/snapshot`에 저장하고 `activeReleaseId`·`status=published`와 함께 프로그램 노드 트랜잭션 한 번으로 확정합니다. 트랜잭션 안에서 `updatedAt`이 예상 버전과 같은지 다시 확인해 공유 직전 동시 편집도 과거 미리보기로 배포하지 않습니다. 이가드는 활성 배포본만 읽으며, 편집 원본을 이후 수정해도 다시 공유하기 전까지 현장 화면은 바뀌지 않습니다. 배포본 도입 전 `published` 데이터는 활성 배포본이 없을 때만 기존 방식으로 읽습니다. 미리보기와 실제 이가드 현장은 공용 `PublishedProgramCard`를 사용합니다.
- **준비 작업의 기본 단위는 활동 블록입니다.** 물품·역할은 `postId`로 게임·묵상·영상 등 해당 활동에 묶고 **입력은 활동 카드 안에서** 합니다. 수련회 전체의 `물품·비용`은 이 원본을 모아 주문·수령·포장·현장 도착, 담당·보관 위치, 예상·실제 지출, 정산을 보여줍니다. `postId`가 없거나 삭제된 활동을 가리키는 항목은 공통 묶음으로 거둬 데이터가 사라지지 않게 합니다. 준비율은 이름뿐 아니라 담당·수량·사전 점검·막힘의 실제 내용을 봅니다.
- **같은 사실을 두 번 받지 않습니다.** 준비물·스탭 역할의 단일 원천은 활동 카드의 `items`·`roles` 표입니다. 과거 자유 입력 값은 `PostLegacyText`가 읽기 전용으로 보여 이동할 때까지 감추지 않습니다. 행 단위 입력은 `ProgramAutosaveField`를 사용해 구독값과 사용자 입력의 충돌을 감지하고 저장 실패를 알립니다.
- **행 단위 입력은 `ProgramAutosaveField`만 씁니다.** uncontrolled `defaultValue`로 되돌리면 구독으로 바뀐 값이 화면에 반영되지 않고, 그 상태로 저장할 때 다른 사람이 방금 넣은 값을 과거 값으로 덮어씁니다. 편집 중 원격 변경이 오면 저장을 막고 최신 값을 알립니다. 행 삭제는 확인창 대신 되돌리기(`useProgramUndo` + `restoreRetreatProgram*`)로 같은 id 경로에 복구합니다. 이 세 계약은 `programInteractionContract.test.ts`가 지킵니다.
- 방학 중 사역 홈의 `새 수련회`는 항상 **수련회 목록 제목 옆**에 두고, PIN 잠금·현장 관리자처럼 목록 전체에 작용하는 도구는 `VacationHome.headerActions`를 통해 **화면 우측 상단**에 둡니다. 행정·현장 라우트가 이 위치를 따로 렌더링하지 않습니다. 반복 사용법을 보여주는 폼 가이드 팝업은 제거했습니다.
- 준비 일정 캘린더는 `RetreatCalendarPanel` 하나로 통일했습니다(구 `PrepCalendar` 삭제). 수련회 기간 편집은 Rules상 행정 권한이 필요하므로 `canEditPeriods`로 잠급니다 — `prepMilestones`는 이가드팀도 공유 편집합니다.
- **반별 명단의 담임**은 `/api/retreat-students`가 반마다 주는 `teachers`(공동 담임이 있는 반만, 2027년부터)를 먼저 쓰고 없으면 `teacher` 한 명을 씁니다. 공동 담임의 원본은 우리틴즈이고 서버 전용 `api.hs_retreat_homeroom_names`로 읽습니다. `teacher`에 이름을 이어 붙이지 마세요 — 교사 명단 가져오기가 그 값을 한 사람의 이름으로 씁니다. 교사 명단 불러오기(`loadTeachersFromDB`)도 같은 `teachers`를 쓰며, 담임이 둘 이상인 반의 `originKey`는 `class:{반}:{이름}`입니다. 대표 담임이 가나다순이라 바뀔 수 있어 반만으로 짝을 맞추면 다른 선생님의 참석·배정 기록을 덮습니다.
- **새 색상 계열이나 강도(`*-200` 등)를 쓰기 전에 `globals.css`의 다크 재매핑 목록에 있는지 확인하세요.** 다크모드는 토큰이 아니라 `[data-theme="dark"] :where(.bg-*-50, …)` 규칙으로 Tailwind 팔레트를 눌러 바꿉니다. 목록에 없는 계열·투명도·강도를 쓰면 **그 자리만 밝게 남습니다**. 2026-08-16에 `fuchsia`·`rose`·`cyan`, 2026-08-21에 휴강용 `amber-50/60`과 반별 명단용 `blue/orange/red-200`이 실제로 이 문제를 일으켰습니다. 새 상태색은 배경과 글자를 한 쌍으로 추가하고 양 테마에서 대비를 실측하세요. 어두운 헤더의 작은 배지는 배경색 토큰 `--color-primary-light`가 아니라 `--color-badge-text`를 씁니다.
- 통합 브랜드 색: 학기·수련회 행정·이가드는 `globals.css`의 딥블루 강조색(`#146C94`, 2027-01-01 로고 팔레트)·흰 업무 표면·밝은 공통 헤더를 공유합니다. 탭은 글자 아래 2px 밑줄로, 메뉴·목록의 현재 항목은 `--color-selected-bg`·`--color-selected-text`로 표시하고, 입력과 보조 버튼은 일반 구분선보다 또렷한 `--color-control-border`를 사용합니다. 마이페이지의 `--mp-*`도 공통 토큰을 참조합니다. 밝은 화면의 레거시 회색 글자는 읽기용 토큰으로 연결하고, 현장 강조 영역·달력 상세처럼 어두운 개별 표면의 밝은 글자는 별도로 유지합니다. `.semester-scope`·`.iguard-scope`에서 토큰을 재정의하지 않으며, 상태색과 글자색은 두 테마에서 한 쌍으로 검증합니다.
- **수련회 PIN 잠금은 `useRetreatPinGate` 하나로만 판정합니다**(`src/features/portal/useRetreatPinGate.ts`). 잠금은 `retreats/{id}/iguard/accessLock` 한 노드에만 있으므로 **행정·이가드 어느 쪽에서 잠가도 양쪽이 잠깁니다**. 화면마다 구독을 새로 짜면 한쪽만 잠기는 사고가 납니다. 설정 UI는 공용 `AdminModal`(현장·행정 홈이 함께 씀), PIN 우회는 통합관리자만.
- **수련회 행정·현장 탭은 누르기 전에 코드만 먼저 받습니다**(`src/features/portal/tabPreload.ts`). 탭 단추를 가리키거나 초점·손가락이 닿을 때, 그리고 첫 탭이 뜬 뒤 한가할 때 지금 그룹만 하나씩 받습니다. 탭을 늘리면 `dynamic()` 줄과 `TAB_LOADERS`(행정)·`VIEW_LOADERS`(현장)에 함께 적습니다. 열 권한이 없는 탭은 받지 않고(`tabLoader`·`viewLoader`), 데이터 절약 모드에서는 한가할 때 받기를 건너뜁니다. 받는 것은 코드뿐이며 자료 구독은 탭을 열 때 시작합니다.
- **신청서를 보는 동안에도 열었던 행정 탭은 내리지 않고 본문째 `hidden`으로 숨깁니다**(`RetreatPageClient`의 `tabsOpened`). 내리면 돌아올 때 열었던 탭이 전부 처음부터 다시 읽습니다. 신청서 주소로 바로 들어오면 행정 탭을 실제로 열 때까지 만들지 않고, 잠금·권한이 바뀌면 지금처럼 바로 내립니다. 화면을 이렇게 숨길 때는 `OverlayHiddenContext`(`OverlayShell`)로 함께 감쌉니다 — 창은 `document.body`로 나가 있어 부모의 `hidden`이 닿지 않습니다.
- **모달은 `aria-modal="true"`가 있어야 배경 스크롤이 잠깁니다.** `ModalScrollManager`(`providers.tsx`)가 OverlayShell이 아니라 **`[aria-modal="true"]` 존재 여부**를 MutationObserver로 보고 `body`를 고정합니다. 새 모달을 만들 때는 공용 `OverlayShell`을 쓰고(ESC·포커스 트랩·백드롭까지 함께 옵니다), 기존 모달을 손댈 수 없으면 최소한 `role="dialog" aria-modal="true" aria-label`을 붙이세요. 2026-08-16에 수련회 행정·이가드 모달 14곳에 이 속성이 없어 모바일에서 배경이 밀리던 것을 일괄 보강했습니다.
- **로드 실패 배너는 `useLoadErrors(scope)` 하나만 씁니다**(`src/lib/useLoadErrors.ts`). 실패를 경로별로 모아 **전부** 나열하고, `scope`(학기 id·계정 uid)가 바뀌면 렌더 중 파생으로 초기화합니다. 단일 `loadError` 문자열로 되돌리지 마세요 — 5개 구독이 동시에 거부돼도 마지막 하나만 보여 2026-08-08에 권한 공백의 원인을 두 번 잘못 짚었습니다. 저장·삭제 실패는 `actionError`로 분리합니다. ⚠ Firebase RTDB는 **한 번 거부된 리스너를 규칙이 바뀌어도 재시도하지 않습니다** — 권한을 열어도 그 탭은 새로고침(재구독) 전까지 실패 상태로 남습니다.

## 로그인·파일 (2026-11-12 Supabase 이관)

- 로그인은 `@/lib/supabaseAuth`가 Firebase `firebase/auth` 자리를 맡는다. `auth.currentUser.uid`는 **`api.rtdb_whoami()`가 돌려준 규칙 uid**(옛 Firebase UID 또는 Supabase id)이고 Supabase 계정 id 는 `supabaseId`에 따로 둔다. 세션 복원과 whoami 가 끝나기 전에는 관찰자에게 알리지 않으며(로그인 화면 깜빡임 방지), whoami 가 계속 실패하면 오류 관찰자에 확인 대기 계정을 넘겨 "권한 확인 실패 + 다시 시도"를 보인다. 확인 대기 계정은 토큰을 내주지 않는다.
- 로그인 화면은 `LoginButton` → `LoginDialog`(이메일 6자리 코드, 비밀번호, `NEXT_PUBLIC_SUPABASE_GOOGLE=1`일 때만 Google). 메일함이 없는 `@woorihigh.com` 계정은 렌더 중 파생으로 비밀번호 단계만 보인다. 실패는 코드별 쉬운 안내로 바꾸고 원문을 보이지 않는다.
- 통합관리자는 마이페이지 `팀원 관리`의 `AccountPasswordTool`로 `@woorihigh.com` 계정 비밀번호를 정한다(없으면 이메일 확인된 계정으로 만든다). 서버 `/api/accounts/password`가 토큰·`admins/{uid}`를 다시 확인한다. Supabase 프로젝트를 주일학교 플랫폼과 함께 쓰므로 다른 도메인 계정은 다루지 않는다.
- 파일은 `@/lib/supabaseStorage`(버킷 `highschool`, 경로 그대로)가 `firebase/storage` 자리를 맡는다. 한글 파일 이름 때문에 객체 키는 `storageObjectKey`로 적고, 다운로드 주소는 10년 서명 주소다. 버킷·정책 원문은 `../docs/SUPABASE_STORAGE_POLICY.sql`.

### Supabase Storage 는 한글 객체 키를 받지 않는다 (2026-11-12)
- **접근법**: 숙소 배치도·학기 자료 경로의 파일 이름은 `safeFileName`/`safeArchiveFileName`이 한글을 남긴다 → Supabase Storage 키는 ASCII 일부(`\w`, `/`, `!-.*'()`, 공백 등)만 받는다 → 앱 경로(`fullPath`, DB 저장값)는 그대로 두고 저장소에 보낼 때만 `storageUrl.ts`의 `storageObjectKey`로 `[A-Za-z0-9/_.-]` 밖 글자를 UTF-8 바이트별 `!XX`로 적는다(`!`도 `!21`) → 서명 주소 검증(`isTrustedFileUrl`)도 같은 키로 비교한다.
- **판단 질문**: 파일 이름 정리 규칙을 ASCII 로 바꾸면 기존 DB 의 `filePath`와 새 파일 이름이 달라지고 사용자에게 보이는 이름도 깨져서 하지 않았다. `encodeURIComponent`는 `%`가 허용 글자가 아니라 쓰지 않았다. 공개 버킷 + 공개 주소는 Firebase 토큰 주소와 달리 경로만 알면 열려서 쓰지 않았다.
- **재사용 규칙**: 저장소 키가 필요한 곳(업로드·삭제·서명·Firebase 파일 이관)은 직접 경로를 쓰지 말고 `storageObjectKey(path)`만 거친다. `supabaseStorage.test.ts`가 한글·`!` 키를 지킨다.

## 권한 — 두 축 역할 (단일 원천: `src/features/portal/accessPolicy.ts`)

역할은 **두 축**입니다. 한 사람이 학기 역할과 방학 역할을 동시에 갖고, **화면이 자기 영역에 맞는 축을 골라 씁니다** — "지금이 학기인가"를 따지지 않습니다(수련회 준비는 학기 중에 시작하고, 개학 후에도 정산이 남습니다).

| 화면 | 적용 축 |
|---|---|
| 학기 사역(`/semesters`, `/semester/[id]`) · 주일 사역(`/sunday-ministry`) | **학기 역할** |
| 수련회 행정(`/retreats`, `/retreat/[id]`) · 프로그램(`/programs`, `/retreat/[id]/programs`) · 현장(`/field`, `/retreat/[id]/field`) | **방학 역할** |
| 홈 · 공유 일정 · 통합검색 · 사역 가이드 · 건의사항 | 두 축 중 열려 있는 쪽 |

**학기 역할 (10종)** — 학기 화면 / 주일 화면

| 역할 | 학기 | 주일 | 학기 설정 | 학기 삭제 | 출석부 반영 |
|---|---|---|---|---|---|
| 통합관리자 | 수정 | 수정 | ✅ | ✅ | ✅ |
| 교역자 | 수정 | 수정 | ✅ | ✅ | ✕ |
| 스탭팀장 | 수정 | 수정 | ✅ | ✕ | ✕ |
| 행정팀 | 수정 | 행정팀 수정·다른 팀 조회 | ✅ | ✕ | ✅ |
| 바나바팀 | 조회 | **바나바팀만 수정** | ✕ | ✕ | ✕ |
| 예배·찬양·미디어·기획디자인팀 | 조회 | **자기 팀만 수정** | ✕ | ✕ | ✕ |
| 사역팀(미지정) | 조회 | 접근 없음 | ✕ | ✕ | ✕ |

**방학 역할 (6종)** — 수련회 행정 / 현장

| 역할 | 행정 | 민감정보 🔒 | 현장 | 생성·PIN | 삭제·복구 |
|---|---|---|---|---|---|
| 통합관리자 | 수정 | ✅ | 전체 | ✅ | ✅ |
| 교역자 | 수정 | ✅ | 전체 | ✅ | ✅ |
| 스탭팀장 | **조회** | ✕ | 전체 | ✕ | ✕ |
| 행정팀 | 수정 | ✅ | 실행탭만 | ✅ | ✕ |
| 이가드팀 | **조회** | ✕ | 전체 | PIN만 | ✕ |
| 현장 스탭 | ✕ | ✕ | 실행탭만 | ✕ | ✕ |

🔒 민감정보 = 취소·환불 계좌, 의료 일지, 교사 주민번호, 입금 미대조(`retreatsPrivate` 계열). 해당 탭은 `canSeeSensitiveRetreat`가 거짓이면 **탭 목록에서 빠지고, 주소를 직접 입력해도 첫 탭으로 되돌립니다**.

**DB 저장** (역할 버킷은 두 축의 **합집합**으로 결정하되 민감 경로는 역할을 한 번 더 검사)

| 버킷 | 들어가는 역할 | 저장 |
|---|---|---|
| `admins/{uid} = true` | 어느 축이든 통합관리자 | 이름을 담을 곳이 없어 아래 두 기록 중 하나를 함께 남긴다 |
| `retreatAdmins/{uid}` | 교역자·스탭팀장·행정팀·바나바팀(학기 쓰기 필요) | `{ role, semesterRole, retreatRole }` |
| `iguardMembers/{uid}` + `iguardRoles/{uid}` | 이가드팀(`team`)·현장 스탭·사역팀(`staff`) | `{ semesterRole, retreatRole }` |

**2026-12-30부터 이 앱은 출석부에 쓰지 않습니다.** 표의 `출석부 반영`은 Rules가 허용하는 범위이고, `canWriteStudentRoster(roles)`는 행정팀에게 바나바팀 지난 기록을 여는 판정으로만 남았습니다. Rules가 허용하는 학기 역할은 `superAdmin`·`adminTeam`입니다. 행정팀은 2026-08-12 Rules 보강으로 열렸고, `classes/{year}/{ck}/students/{sid}`·`attendance/{year}/{ck}/{sid}`·`trash/{year}/students/{backupKey}` **학생 1명 경로**만 씁니다. 반 노드 전체(`students` 통째·`teacher`)와 `trash` 노드 전체는 통합관리자·담임 그대로입니다. `semesterRole`은 `retreatAdmins` 쓰기가 통합관리자 전용이라 자가 승급이 불가능합니다. 계약은 `accessPolicy.test.ts`와 `attendance-app/__tests__/rulesContract.test.ts`가 지킵니다.

※ **화면 차단 ≠ 실제 차단.** `retreatsPrivate/*`는 Rules에서도 통합관리자·교역자·행정팀만 읽고 쓰도록 제한합니다. 역할 필드가 생기기 전 승인된 운영 계정은 기존 `role`을 하위호환으로 판정하며, `leader`와 이가드 계정은 차단합니다. 공개 `retreats/*` 등 나머지 경로는 아직 역할 버킷 단위 규칙이 있으므로 아래 화면 제한을 서버 권한으로 오해하지 않습니다.
- 행정 화면의 **조회 전용 모드**는 `RetreatEditProvider`(`features/portal/RetreatEditContext.tsx`) + `RetreatPageClient`의 `<fieldset disabled className="contents">` 두 겹입니다. fieldset이 내부 `button`·`input`·`select`·`textarea`를 브라우저 수준에서 잠그고(클릭 이벤트도 발생하지 않음), `display:contents`라 레이아웃에는 영향이 없습니다. 드래그처럼 폼 요소가 아닌 조작은 각 컴포넌트가 `useRetreatCanEdit()`으로 따로 잠급니다(`GroupComponents`·`RoomsTab`의 `draggable`). 새 행정 탭을 만들 때 드래그·div 클릭 편집이 있으면 이 훅을 반드시 쓰세요.
- 이가드팀·스탭팀장의 행정 **조회**는 민감 탭을 감춰야 성립합니다. `ParticipantsTab`의 `getSyncDuplicates`는 `retreatsPrivate`라 실패해도 명단이 보이도록 `.catch(() => [])`로 삼킵니다 — 이 방어를 지우면 조회 전용 역할에게 첫 탭이 통째로 에러가 됩니다.
- 사역팀의 "내 팀만 편집", 공개 수련회 쓰기 역할 세분화, 스탭의 `classes` 전체 읽기 차단은 후속 Rules 작업입니다.

**원칙: 화면에서 막는 것은 언제나 안전하지만, 화면에서 여는 것은 Rules가 허용할 때만 합니다.** (Rules가 막는 걸 화면에서 열면 "눌렀는데 실패"가 됩니다.)

- 화면 게이트는 `canAccessArea` / `canEditArea` / `iguardScopeOf` / `canManageRolesOf`와 목적별 함수(`canDestroySemester`·`canCreateRetreat`·`canSeeSensitiveRetreat` 등)만 사용합니다. 컴포넌트에서 역할 문자열을 직접 비교하지 않습니다.
- 인증과 역할 조회는 루트 `src/context/AuthContext.tsx`에서 한 번만 수행하고 역할 판정은 `resolveMinistryRoles`(순수) 하나로 처리합니다. 삭제된 `src/features/iguard/context/AuthContext.tsx` 어댑터를 다시 만들거나 별도 인증·역할 구독을 추가하지 않습니다.
- 역할 배정 쓰기는 `roleAssign.planRoleAssignment`(순수·테스트) → `applyRole.applyRoleSteps`(실행) 경로만 사용합니다. 부여를 먼저, 해제를 나중에 실행합니다. 통합관리자로 올릴 때 `retreatAdmins`·`iguardMembers` 기록을 지우지 않습니다 — 이름·이메일이 거기에만 있습니다. 한 축을 바꾸는 화면은 `rolesAfterChange`를 거칩니다(통합관리자는 두 축이 함께 오르내림).
- 학기 화면의 기본 편집 범위는 `features/semester/EditContext`의 `useSemesterCanEdit()`으로 판단합니다.
- 팀 학기 출석은 담당 팀 편집 권한이 있는 사람에게 종강한 최신 정규 학기의 출석 입력·삭제를 다음 정규 학기 개설까지 열어 둡니다. 학기 목록을 읽지 못하면 보정 입력을 잠그고, 입력 직전에는 최신 학기 ID를 다시 조회합니다. 수료 확인과 커리큘럼의 편집 기간은 기존 학기 계약을 따릅니다.
- 연결된 팀장은 운영센터의 허용 학기에서 사역팀 전체 명단·출석·수료를 조회합니다. 중앙 편집과 비공개 조회는 기존 권한을 따릅니다. 2026년 2학기 고3 사역팀 수료는 별도 저장 없이 정규 회차의 출석·지각 3회 이상으로 판정하며 훈련 수료에는 기존 조건을 사용합니다.
- 스탭의 학기 **조회**는 2026-08-08 Rules 보강으로 열렸습니다 — `semesters` `.read`에 `iguardMembers`가 추가됐습니다. `.write`는 계속 `admins`/`retreatAdmins`만이고, 연락처가 있는 `semestersPrivate`는 **행정 전용 그대로**입니다. 즉 스탭은 `semesters/*`(명단·팀·훈련 반·회차·출석·커리큘럼)를 읽지만 저장은 못 합니다. Rules는 학생 앱에서만 배포합니다.
- 행정 권한과 이가드 권한의 **쓰기 경계**는 계속 분리합니다. 이가드팀은 수련회 행정 명단을 조회할 수 있지만 저장은 현장 모듈의 허용 범위에서만 합니다.

## 인물 통합검색 계약

- 이름만으로는 동일인을 결합하지 않습니다. 학생은 정규화 이름·생년월일·부서·정상 진급선을 함께 사용합니다.
- 학생·교사·스탭 유형과 `person_student_*`·`person_teacher_*`·`person_staff_*` namespace를 보존합니다. 유형이 다르면 같은 실명·생년·연락처여도 별도 인물입니다.
- 학생은 같은 연도에 원본 ID가 다르면 항상 분리합니다. 다른 연도에서는 이름·생년월일·같은 부서가 일치하고 `학년 차이 === 연도 차이`인 진급 후보가 각 연도에 한 명뿐일 때 연결합니다. 본인 연락처의 변경·누락은 허용하고 보호자 연락처 하나만으로는 연결하지 않습니다.
- 영구 `personId`를 우선하되, 위 진급선이 유일하게 확인된 학생의 과거 분리 ID는 하나로 재연결합니다. 기존 연도별 학생·교사·스탭 ID와 출석·수련회·학기 참조키는 교체하지 않습니다.
- 학기 신청의 `personId`는 같은 연도 `studentId`가 가리키는 공식 학생·스탭 원장의 값을 복사합니다. 이름만 같은 신청에는 부여하지 않습니다.
- 수련회 단체티처럼 식별자가 없는 보조 기록만 같은 행사·같은 유형의 유일한 기준 레코드에 제한적으로 연결합니다.
- 대표 이름은 최신 연도 출석부 학생 이름을 우선합니다. 수련회 명단에서 유입된 `134 이예원` 같은 앞자리 순번은 검색 별칭에서 제거해 표시하고, 수련회 원본·백업 데이터는 수정하지 않습니다.
- 인물 상세는 카테고리 탭 대신 최신 연도부터 연도 탭으로 묶습니다. 학적·출석, 학기 사역, 새친구, 수련회 정보는 해당 연도 안에서 함께 보이되 `현장 등록` 보조 기록은 통합검색에 표시하지 않습니다.
- 연결되지 않은 같은 이름의 기록은 `동일인 확인 필요`로 표시합니다. 분리 결과를 실제 동명이인 확정으로 설명하지 않습니다. `scripts/studentIdentityAudit.ts`는 기존 검색 판정으로 전체 연도 학생 기록을 읽기 전용 비교하며, 연락처·생년 원문 없이 확인 후보만 반환합니다. 같은 연도 복수 후보는 강한 후보에서 제외하고, 연락처 일치만으로 자동 보정하지 않습니다.

### 인물 검색의 학생 원장 우선 조회 (2026-11-20)
- **접근법**: 운영 브라우저에서 첫 검색과 RPC 응답 시간을 확인한다 → `peopleSearchDb.ts`에서 `classes` 첫 응답을 먼저 보내고 나머지 루트를 구독한다 → `PortalSearch.tsx`에서 학적 결과를 먼저 표시하고, 전체 기록을 기다리는 동안 미확정 건수는 표시하지 않는다.
- **판단 질문**: Supabase RTDB 호환 계층은 동시에 구독한 루트의 초기값을 한 RPC로 묶는다. 화면의 대기 조건만 바꿔서는 먼저 받을 수 없다. 검색의 현재 연도 첫 결과는 `readCurrentStudentRoster`의 단건 조회를 사용한다. 같은 계정에서 창을 다시 열면 상세 항목을 제거한 미리보기를 최대 60초 동안 재사용한다.
- **재사용 규칙**: 첫 화면에 필요한 원장과 나머지 자료의 조회를 분리한다. 전체 연결 후 인물 키가 바뀔 수 있으므로 원본 기록 ID로 선택을 이어가고 권한별 구독·계정 격리를 검증한다.

### 생년 누락 과거 기록의 수동 동일인 연결 (2026-10-20)
- **접근법**: 연도별 학생의 인물번호와 이름·진급·연락처 일치 여부를 대조한다 → 사용자에게 동일인임이 확인된 건의 구 인물번호 참조를 학기 신청·새친구·찬양 `rosterLink`·수련회에서 읽어 확인한다 → 변경할 `personId` leaf만 사전 백업·ETag 조건으로 보정한다 → 원본 학생 정보·출석 해시·검색 기록 ID의 보존을 검증한다.
- **판단 질문**: 생년이 없는 과거 기록을 이름이나 연락처만으로 일괄 연결하지 않는다. 새 alias 원장과 학생·신청·참가자 키 교체도 필요하지 않다. 찬양 내부 인물키와 공식 `rosterLink.personId`는 다른 식별자다.
- **재사용 규칙**: 전체 점검의 후보와 사용자가 확인한 동일인 보정을 구분한다. 원본을 저장하지 않는 메모리 대조와 변경 leaf의 최소 백업을 사용하고, 검증 뒤 임시 백업을 삭제한다.

## 실시간 읽기 계약 (2026-08-13)

- 화면에 계속 표시되는 Firebase 목록·상세 데이터는 `onValue` 또는 `onChild*` 구독을 사용하고, 컴포넌트가 닫히거나 대상 ID가 바뀔 때 반드시 unsubscribe합니다. 출석부 원장 `classes/{year}`·`attendance/{year}`, 학기 `semesters/*`, 수련회 `retreats/*`와 관련 명단·배정·운영 탭이 이 계약에 포함됩니다.
- 이가드 `IguardClient`의 workspace는 `key={id}`로 수련회 ID가 바뀔 때 상태를 새로 시작합니다. `useRetreatData`는 metadata의 `id`가 현재 ID와 일치할 때만 해당 `year`로 데이터 구독을 시작하고, 해제된 metadata·연결·데이터 구독의 성공·오류 콜백이 상태나 workspace 캐시를 갱신하지 못하게 합니다. 같은 수련회의 이름·날짜나 현장 뷰 변경을 workspace key에 넣어 구독을 다시 열지 않습니다. metadata 조회 실패는 실제 수련회 없음과 구분해 화면에 오류로 표시합니다.
- 이가드 `StaffView`의 스탭 필터는 기존 `staffForViews` 명단의 역할·본대 여부·프로그램팀·찬양팀·참석을 화면에서 조합합니다. 명단에 포함되는 대상과 행정 원장 구독은 `IguardClient`가 관리합니다.
- `PortalHome`과 `useMyPageData`의 전체 기간 구독은 수련회 객체 배열 대신 **순서를 보존한 ID 목록**에 의존합니다. 이름만 갱신되어도 제목은 새로 표시하되 기간 구독은 유지하고, ID 추가·삭제·순서 변경에는 다시 구독합니다. 같은 날짜의 기간 선택은 기존 목록 순서를 사용하므로 ID를 정렬해서는 안 됩니다. 마이페이지의 현장 데이터 구독도 수련회 객체 대신 현재 `id`에 의존합니다.
- 학기 운영 화면의 신청·배치가 함께 쓰는 `classes/{년}`·`teacherStaff/{년}`·신청 상세는 탭이 아니라 `useApplicantSources` 한 곳에서 구독합니다. 두 탭 중 하나를 처음 열 때 시작해 학기 화면을 떠날 때까지 유지하고, 열지 않은 사람은 읽지 않으며 신청 상세는 편집 권한이 있을 때만 읽습니다. 신청 상세가 도착하기 전에는 접수 창을 열지 않습니다 — 빈 연락처·지원 동기가 기존 값을 덮어씁니다.
- 학기 탭은 기본 5종이 온 뒤에만 그리되, 출석 표·자료 보관의 읽기는 `useTabPreload`가 기본 자료와 같은 요청으로 먼저 시작합니다(값은 쓰지 않고 구독만 잡아 둡니다). 탭이 읽는 경로를 바꾸면 이 훅도 함께 바꿉니다. 커리큘럼(팀)과 주차별 체크(주차)는 기본 자료가 있어야 경로가 정해져 미리 읽지 않습니다.
- 출석 표는 사역팀·훈련 출석과 수료를 한 번에 읽으므로 사역팀↔훈련 전환에 다시 읽지 않습니다. 주차 보기는 구분·주차마다 읽기 키가 달라 새 응답이 올 때까지 저장을 잠급니다. 두 보기의 키를 하나로 합치지 않습니다.
- 인물 통합검색은 검색창이 열린 동안에만 권한이 허용한 루트를 구독합니다. 각 루트는 최상위 child 추가·변경·삭제분을 병합해 한 경로 변경 때문에 전체 루트를 다시 받지 않도록 하고, 검색창을 닫으면 전부 해제합니다.
- **수련회 학생 명단은 `src/lib/db/retreatRoster.ts`의 공유 저장소 하나로 받습니다.** 계정·수련회·연도가 같은 화면은 요청·노드 구독·1분 타이머를 함께 쓰고, 새로 붙는 화면은 마지막 값을 바로 받습니다. 받은 객체는 여러 화면이 함께 쓰므로 고치지 말고 복사해 씁니다. 보낸 요청은 취소하지 않고 그 사이 변경은 끝난 뒤 한 번 더 읽으며, 숨은 탭은 돌아올 때 따라잡습니다. 마지막 화면이 닫히면 30초 뒤, 로그아웃·계정 교체면 즉시 버리고, 401·403이나 연도 없는 응답(수련회 역할이 없어진 계정)이면 가진 명단을 지웁니다.
- 저장·재매칭의 바탕이 되는 명단은 `getRetreatRoster`(기본값)로 **새로 읽습니다.** `getRetreatStudentsByYear(…, { shared: true })`는 구독이 가진 값을 써 1분쯤 늦을 수 있으니 화면에 보이기만 할 때 씁니다. 전체 명단 역할의 응답은 `students=classes`를 붙이면 `classes`만 오고 `students`는 `rosterStudentsFromClasses`로 만듭니다. 붙이지 않은 옛 화면에는 둘 다 보냅니다.
- 인증·권한 판정, 저장/삭제 직전 최신값 확인, 백업·복구, 멱등성 검증, 버튼으로 실행하는 외부 시트 가져오기는 일회성 `get`을 유지합니다. 이 조회는 화면 캐시가 아니라 거래 안전과 명시적 명령의 일부입니다.
- 구독 화면에서 저장 성공 뒤 배열에 같은 항목을 수동 append하지 않습니다. Firebase echo가 같은 항목을 다시 전달해 중복 표시될 수 있으므로 표시 상태는 구독 콜백을 단일 원천으로 둡니다. 입력 중 초안·드래그 배정처럼 로컬 편집 보호가 필요한 화면은 기존 dirty/ref 충돌 방지를 유지합니다.
- 이 전환은 읽기 방식만 바꾸며 DB 경로·데이터 구조·Rules를 바꾸지 않습니다. 출석부 앱이 `classes`를 저장하면 RTDB 값이 먼저 바뀌고, 열린 통합사이트 구독 콜백이 그 변경값으로 화면 파생 결과를 다시 계산합니다.

### 수련회에 새로 불러오는 담임과 과거 참가 기록의 분리 (2026-10-13)
- `src/lib/db/students.ts`의 `loadTeachersFromDB()`는 담임 이름을 `classes/{year}/{classKey}/teacher`에서만 읽습니다. `teacherExtra`의 예전 이름은 사용하지 않고, 현재 담임이 비어 있으면 제외합니다. 부가정보의 직책·기존 `originKey`·특별 교사·공식 스탭 처리는 유지합니다.
- 기존 `retreats/{id}/teachers`는 해당 수련회의 참가 기록입니다. 원장 불러오기나 배포로 자동 갱신하지 않으며, 이미 등록된 출처는 기존 불러오기 화면에서 기본 미선택합니다. 사용자가 명시적으로 선택해 저장하는 기존 편집 흐름은 유지합니다.
- 이름 변경·미배정·직책·스탭 계약과 불러오기 중 쓰기 없음은 `src/lib/db/students.teachers.test.ts`로 검증합니다. 과거 기록을 현재 담임 이름으로 일괄 이관하지 않습니다.

## 학기 사역 계약 (2026-08-06)

### 자동 저장의 서버 확정과 대상 전환 보호 (2026-10-16)
- **접근법**: `CurriculumTab`의 학기·구분·그룹 키로 초안을 분리한다 → 구독은 현재 키의 원격값만 갱신하고 해제된 콜백을 무시한다 → 저장 Promise 성공 후 제출한 값과 같은 초안만 지운다 → 실패·그룹 이동·재구독은 초안을 유지한다. 출석 재조회는 `subscriptionReadiness`로 필수 원장의 첫 응답까지 입력을 잠근다.
- **판단 질문**: Firebase 구독의 낙관적 echo를 저장 완료로 보고 초안을 지우지 않는다. 서버 거절 뒤 rollback될 수 있다. 저장 중 같은 입력은 잠가 blur 자동 저장이 조용히 누락되지 않게 한다. 추가 입력 보관용 localStorage나 매번 표시되는 전환 확인창은 만들지 않는다.
- **재사용 규칙**: 실제 저장 성공, 현재 대상의 첫 읽기 성공, UI에 잠시 보인 값을 구분한다. 자료 삭제는 기존 `archiveLinks` 레코드에 `deletionPending`을 먼저 기록해 새로고침 뒤에도 파일 정리·레코드 삭제를 이어가고, 열기 링크와 자료 검색에서는 삭제 중 파일을 노출하지 않는다.

- **접수 원칙**: 훈련(`trainingClassId`)을 신청해야 사역팀(`choice1`)에 지원할 수 있다. 예외는 **고3 2학기와 스탭**. 판정은 `features/semester/intakeRule.ts`(순수)만 사용하고 화면에서 조건을 재구현하지 않는다.
- `trainingOnly`는 계속 저장하되 `deriveTrainingOnly`로 파생한다 — 출석·수료 명단(`roster.ts`)이 쓰는 기존 계약이라 직접 세팅하지 않는다.
- **훈련 명단**은 훈련 반 배정자 전원이다(사역팀을 겸하는 사람 포함). 레거시 `trainingOnly=true`도 훈련 신청으로 흡수한다.
- **회차 유형**은 `sessionKind.ts`로만 변환한다. 선택지는 `개강`·`종강`·`휴강`·`직접 입력`이고 신규 기본값은 `직접 입력`이다. 개강·종강·휴강은 `훈련&사역팀 …` 표준 문구로 표시하며 레거시 짧은 라벨도 화면에서 정규화한다. 저장 스키마(`type`/`label`)는 그대로이고, **출석 집계(만점)에서 빠지는 것은 `휴강`뿐**이다(`completion.regularSessions`).
- **1박 2일 이상의 회차**는 기존 `date`를 시작일로 유지하고 같은 회차에 선택 필드 `endDate`를 붙인다. 출석·커리큘럼 키는 계속 회차 `id` 하나를 사용해 날짜 수만큼 중복 집계하지 않는다. 날짜 검증·표시는 `sessionDate.ts`, 저장 시 종료일 삭제는 `updateSessionDates`가 담당한다.
- 훈련 반 삭제는 `trainingClass.ts`의 루트 다중 경로 update로 신청자 참조까지 함께 정리한다(팀 삭제와 같은 패턴).
- **학기 삭제**(`removeSemester`)는 `semesters/{sid}`와 `semestersPrivate/{sid}`를 한 번의 루트 update로 지운다. 되돌릴 수 없으므로 화면에서 **학기 ID를 직접 입력받아** 확인한 뒤에만 호출한다.
- **수련회 생성**은 행정·이가드 공용 컴포넌트 `features/portal/NewRetreatButton.tsx` 하나만 쓴다. `retreats/{id}`가 공유 노드라 어느 화면에서 만들어도 양쪽 목록에 나타난다. 쓰기는 행정 db(`@/lib/db`)가 담당하고 버튼은 `canEditPortalArea("retreat-admin")`로 게이트한다.
- **화면에서 교사·스탭은 학생과 섞지 않는다.** 스탭은 훈련·지망·보호자 연락처가 모두 없어 읽는 항목 자체가 다르고, 팀마다 고정으로 붙어 있어 같이 나열하면 학생 현황이 묻힌다. 신청 탭 접수 명단은 스탭을 **접힌 그룹**으로 따로 두고(기본 접힘), 배치 탭 팀 카드는 명단에 학생만 두고 스탭은 **카드 헤더 우측 토글**로 펼친다(한 번에 하나만). 구분은 `splitStudentsAndStaff`/`isStaffApplication` 하나만 쓴다. 명단 상세 모달도 스탭 칸을 접어서 연다(학생 칸은 항상 펼침). 단 **학생이 없는 팀은 스탭을 펼친 채로 연다** — 접어 두면 모달이 빈 채로 열려 고장으로 보인다. 같은 이유로 "학생 이름을 누르면…" 안내는 학생이 있을 때만 띄운다.
- **교사·스탭 접수**는 학생과 다른 경로다: 훈련·지망 없이 사역팀에 바로 배정한다(`intakeRule.isStaffApplicant`). 저장 시 `teamId`를 직접 채우고 `choice1/2`·`trainingClassId`는 비운다.
- **배치·커리큘럼은 두 축**이다: 사역팀(`teams`)과 훈련 반(`trainingClasses`). 커리큘럼은 `curriculum/{id}` 한 맵을 공유한다(두 축의 id가 겹치지 않는다). 훈련 반에는 `goal`이 없으므로 학기 목표 박스는 사역팀에서만 보인다.
- **홈 공유 캘린더**의 "공유 일정"은 `prepMilestones`다. 추가·수정·삭제는 Rules와 같게 스탭을 제외하고 열어 둔다(`canEditPortalArea("retreat-admin") || iguardScope === "all"`).
- **사역 가이드**의 기본값은 `features/ministryGuide/ministryGuideContent.ts`의 정적 운영 원칙이다. 권한 있는 담당자의 월별 흐름·부서 운영 가이드 수정본은 기존 공유 경로 `prepMilestones/*`에 `sourceSite=ministry-guide*`인 결정적 레코드로 나눠 저장하고, 일반 일정 구독은 이를 반드시 필터링한다. 연간 계획은 `가안`으로 표시하며 학생 실명·연락처·주소·가정·건강 특이사항과 미결 아이디어는 넣지 않는다.
- **주일 사역의 새친구 탭은 지난 기록 보기만 한다 (2026-12-30 사용자 결정).** 새친구 접수·1·2주차·메모·등록·반 배정은 우리틴즈 출석부의 새친구 메뉴에서만 한다. 바나바팀 화면에는 그 안내(`NewFriendMovedNotice`)와 모든 `semesters/*/newFriends`의 지난 기록(`NewFriendsTab`·`RegistrationStatusTab`)만 남는다. 기록은 옮기거나 지우지 않고 같은 경로에 그대로 둔다(인물 통합검색과 학생 앱 목양 리포트가 계속 읽는다). **이 앱에 `newFriends`·`newFriendsPrivate`를 쓰거나 새친구를 `classes`·`attendance`에 넣는 함수를 다시 만들지 않는다** — 여기 적은 새친구는 우리틴즈로 넘어가지 않아 잃어버린다. 우리틴즈 주소는 `sundayMinistry/model.ts`의 `WOORITEENS_ATTENDANCE_URL`(새친구 화면은 `WOORITEENS_NEWCOMERS_URL`)만 쓴다. 지난 기록은 아직 못 받았으면(`friends === null`) 0명이 아니라 불러오는 중으로 보인다. 접수일(`registeredDate`)이 없는 기록은 화면에서 `createdAt`의 한국 날짜를 쓴다.
- **행정 변동 사항 탭**은 학생 앱 소유 `classes/{year}/{classKey}/adminChanges`를 읽기만 한다. 학생 앱이 학생 명단 수정과 같은 원자 update로 만든 감사기록이며, 통합 앱에서는 생성·수정·삭제하지 않는다. 기존 `변경 이력`은 제거하고 `학생 변동`은 `등록 현황`으로 표시한다.
- **지난 기록의 완료 기준은 출석부 반영(`rosterSync`)**이고, `rosterSync` 없이 과거 `giftDate`만 있는 레코드도 완료로 읽는다. 목록은 완료된 사람만 `출석부 반영`으로 표시하고 멈춘 단계(1주차·반배정 등)를 집계하거나 할 일처럼 보이지 않는다. 마이페이지의 새친구 숫자를 없앤 것도 같은 까닭이다.
- **교적에 접수하던 다리(2026-11-12, `registryBridge.ts`)는 2026-12-30에 뺐다.** `classes/{연도}`·`attendance/{연도}`는 2027년부터 우리틴즈가 채우는 **읽기 사본**이고, 사본이 멈췄는지는 `sundayMinistry/bridgeHealth.ts`가 행정팀 출석부 화면에 알린다.
- **새친구 목록 검색**은 이름·학교·바나바 담당·부서/학년·등록 결정·배정 반·날짜를 여러 단어로 함께 찾는다. 본인/보호자 연락처는 연락처를 볼 수 있는 역할(`useSemesterCanEdit`)일 때만 검색하며 비공개 메모·주소는 검색하지 않는다. `storageSid:id` 키를 유지해 다른 학기의 같은 ID를 다른 사람으로 다룬다.
- 큐싯 **구글 시트 연동은 2026-08-07 제거**했다(표 붙여넣기만 사용). `iguard/cueSheet` 노드와 db 함수는 남아 있지만 화면에서 쓰지 않는다 — 되살릴 때만 참고한다.
- **인원체크 키에 배열 인덱스를 넣지 않는다** — `checklistKeys.ts`의 `stableMemberId`(`{kind}:{ownerId}:{name}`)만 쓴다. 인덱스를 넣으면 행사 중 한 명이 불참 처리될 때 뒤 사람들의 체크가 통째로 어긋난다. 운영 DB에는 구형 인덱스 키가 남아 있으므로 판정·해제는 반드시 `memberCheckKeys`/`isMemberChecked`를 거친다(신형·구형 동시 인식, 쓰기는 신형만).
- **삭제는 짝이 되는 노드를 반드시 함께 지운다** — 수련회는 `buildRetreatRemovalUpdates`(`retreats` + `retreatsPrivate`), 팀·훈련 반은 `curriculum`까지. 한쪽만 지우면 화면에서 접근 불가능한 고아가 남는다(민감정보면 더 심각).
- **전체 덮어쓰기는 사전 백업 성공을 확인한 뒤에만** — 상시 저장과 복구 모두 `backupNodeBeforeOverwrite`의 반환값을 검사한다(`if (!backedUp) throw`). 최근 백업이 있으면 헬퍼가 성공으로 처리한다.
- **출석 표**(`AttendanceGrid`)의 셀은 토글이 아니다. 셀을 누르면 출석·지각·결석·지우기를 명시적으로 고른다(멱등 기록 — 실수 규칙 11). 상태 메뉴 좌표는 클릭한 셀에서 즉시 계산하고 닫을 때 좌표도 비워 이전 셀의 흰 메뉴가 한 프레임 튀지 않게 한다.
- `.input`은 `@layer` 밖 규칙이라 `width:100%`가 유틸리티 `w-*`를 이긴다. 폭은 감싼 div로 주고, 높이는 `h-*`로 고정하지 않는다(모바일 16px 글꼴에서 글자가 잘린다).

## Firebase 안전

- 기존 앱의 경로·스키마·민감정보 분리를 그대로 유지합니다. 이 앱은 `classes`·`attendance`·`trash`에 쓰지 않습니다(새친구 단건 등록 예외는 2026-12-30에 없앰).
- 수련회 참가자의 본인·보호자 연락처는 `retreatsPrivate/{id}/participantContacts/{participantKey}`가 쓰기 원천입니다. `retreats/{id}/participants`에는 명단·배정용 공개 필드만 두고, 행정 화면만 필요할 때 비공개 연락처를 구독합니다. 이가드 구독에는 합치지 않습니다. 기존 공개 연락처는 마이그레이션 완료 전 읽기 하위호환만 허용합니다.
- 새 경로는 반드시 해당 도메인의 `paths.ts`에 먼저 추가합니다.
- `retreatsPrivate/*`, `semestersPrivate/*` 데이터가 현장 화면이나 일반 사용자에게 노출되지 않게 합니다.
- Firebase Rules는 이 앱에서 배포하지 않습니다.

## RTDB 데이터 계층 `@/lib/rtdb` — 2026-11-12 Supabase 이관

- 앱 코드는 `firebase/database` 대신 **`@/lib/rtdb`**를 import 합니다(함수·타입 이름과 인자는 같음). 계약은 `../docs/SUPABASE_PLATFORM_CONTRACT.md`, Supabase 클라이언트는 `src/lib/supabase.ts`의 `getSupabase()` 하나뿐입니다. `activityLogWriteContract.test.ts`는 두 모듈명 모두에서 직접 쓰기를 막습니다.
- 구독은 경로 값을 `api.rtdb_get(_many)`로 읽고, Realtime `rtdb.changes` 알림(또는 같은 내용의 비공개 Broadcast `rtdb:changes`)이 오면 겹치는 위치만(뿌리 아래면 바뀐 경로만) 다시 읽습니다. 두 길로 같은 변경 번호가 오면 한 번만 처리합니다. 쓰기는 즉시 화면에 보이고 서버 확인 때 Promise가 끝나며, 끊기면 메모리 대기열에서 순서대로 다시 보냅니다(트랜잭션도 같은 줄에 섭니다).
- **떠난 구독의 값은 5분·60개까지 메모리에 남깁니다**(`repo.ts`의 `held`, 2027-01-01). 탭으로 돌아오면 먼저 보여 주고 뒤에서 늘 한 번 확인합니다. 그래서 **구독 콜백은 옛 값 → 새 값으로 두 번 올 수 있으니, 입력 화면은 구독 값으로 입력을 덮지 않습니다**(예: `mealCountDraft.ts`). `get()`·트랜잭션·`onlyOnce`는 남긴 값을 쓰지 않습니다. 로그아웃·계정 교체·권한 명단 변경·알림 길 끊김이면 전부 비웁니다.
- 남겨도 되는 경로는 **`holdPolicy.ts`의 허용 목록**(retreats·semesters·prepMilestones·events)뿐이고, 그 아래라도 비공개·사본·연락처·생년월일 칸은 뺍니다. 조편성·방배정처럼 **화면 값 전체를 통째로 저장하는 자리**도 뺍니다. 개인정보를 담거나 통째로 저장하는 새 하위 노드를 만들면 `NEVER_HELD`에 적습니다.
- 읽기는 두 줄입니다: 아직 값이 없는 위치의 처음 읽기(동시에 3개까지)는 다시 읽기를 기다리지 않습니다. 겹치는 경로는 함께 읽지 않고, 내 쓰기는 그 경로의 읽기가 모두 끝나야 걷힙니다(`settleOverlays`).
- ⚠ **query는 서버 색인이 아니라 클라이언트 거르기**입니다. `limitToLast(1)`이어도 그 위치 전체를 받습니다(활동 로그 등 커지는 노드 주의). 구독 콜백은 등록 직후가 아니라 한 박자(microtask) 뒤에 처음 불립니다.
- 시험은 업무 모듈이면 `vi.mock("@/lib/rtdb")`, 모듈 자체는 `src/lib/rtdb/testing/fakeSupabase.ts`(가짜 RPC·Realtime)를 씁니다.

### Firebase 동작을 다시 구현할 때 실제 SDK를 오프라인 기준값으로 대조하기 (2026-11-12)
- **접근법**: 임시 vitest 파일에서 실제 `firebase/database`를 `initializeApp({ databaseURL: "https://demo-x.firebaseio.com" })` → `goOffline(db)`로 연다 → 같은 무작위 자료를 양쪽에 로컬 `set`·`update`·`remove` 한다(오프라인 SDK도 로컬 쓰기로 구독 이벤트를 낸다) → `forEach` 순서·`val()`·이벤트 순서와 인자를 비교한다. 이관 때 query 480건·이벤트 2,784건이 일치했고, value 콜백의 둘째 인자가 `null`인 차이를 이것으로 찾았다.
- **판단 질문**: 문서만 보고 순서 규칙을 짐작하지 않았다(정수 키·배열 변환·`endBefore(값, 키)` 경계는 틀리기 쉽다). 대조 파일은 저장소에 남기지 않았다 — Firebase SDK는 이관 뒤 지울 의존성이다.
- **재사용 규칙**: SDK 시각을 흉내 낼 때 `Date.now`만 바꾸면 안 된다 — Firebase 푸시 ID는 `new Date().getTime()`을 쓰므로 `Date.prototype.getTime`도 바꿔야 같은 시각 접두어(1700000000000ms → `-NjEtLV-`)가 나온다.

## 소셜 로그인은 바깥 창에서 — 2026-11-12 Google 403 사고

- 데스크톱 화면은 사이트 전체를 같은 출처 틀(`?__portalFrame=desktop`, `PortalViewportShell`) 안에 띄운다. 틀 자체를 Google 로그인 주소로 보내면 Google 이 **403(페이지에 액세스할 수 없음)** 으로 막는다. 좁은 화면·자동화 브라우저는 틀이 없어 재현되지 않았다(Firebase 는 팝업이라 문제 없었음).
- 규칙: OAuth 는 `signInWithOAuth({ skipBrowserRedirect: true })` 로 주소만 받고 `oauthTargetWindow(window)`(같은 출처면 `window.top`)로 연다. 돌아올 주소는 `oauthReturnUrl` — 틀 표시를 뺀 바깥 주소. `src/lib/oauthWindow.test.ts`·`supabaseAuth.test.ts` 가 지킨다.
- 돌아온 `?code=` 는 바깥 창만 교환한다: 틀 주소를 만들 때 `stripAuthCallbackSearch` 로 콜백 값을 뺀다(`viewMode.test.ts`).
- 확인은 1400px 이상 화면에서 틀 안 단추를 눌러 **탭 전체가** accounts.google.com 으로 가는지 본다.

## 운영 원칙

### 반복 안내 없이 실제 업무와 상태를 먼저 보여주기 (2026-10-13)
- **접근법**: 홈·팀의 자동 첫 방문 안내와 각 탭의 고정 사용법·프로그램 시작 단계 카드를 제거합니다. 화면 제목, 업무 버튼과 목록을 바로 보여주고 선택적 사이트 사용법은 `/library/help`에서 확인합니다. `FirstVisitGuide`와 안내 완료 localStorage 훅을 다시 추가하지 않습니다.
- **판단 질문**: UI 조작법과 실제 사역 자료를 구분합니다. 월별 사역 가이드·찬양 모임 진행 자료·현장 조스탭 자료, 필수 입력 라벨·저장 상태·권한/오류·데이터 삭제/동기화 확인은 유지합니다. 안내 정리를 이유로 데이터 접근 범위나 저장·구독을 변경하지 않습니다.
- **재사용 규칙**: 팀 현황은 단일 운영 학기에서 공개 신청·회차와 `semesterRoster`를 재사용합니다. 권한 조회 오류는 `retryRoles`, 원장 오류는 실제 재구독으로 복구하고 오류를 인원 0으로 바꾸지 않습니다. 학기 선택은 목록 갱신 때 유지하고 계정·권한·팀 전환 또는 연결 제거 때 폐기합니다. 같은 선택으로 현황과 네 학기 업무를 연결하며, 출결 지우기 확인과 revision 계약을 유지합니다.

### 품질 관문과 대형 화면 경계 (2026-08-27)

- Firebase 실시간 화면의 첫 응답 준비 상태는 `src/lib/subscriptionReadiness.ts`로 합칩니다. 성공과 오류 모두 해당 구독을 ready 처리해 스켈레톤이 무한히 남지 않게 하고, 구독 해제 계약은 그대로 유지합니다.
- 학기 화면(`TrainingTermWorkspace`·`TeamTermWorkspace`)의 본문은 `REQUIRED_WORKSPACE_SOURCES` 5종만 오면 엽니다. 신청 개인정보·연도 원장·`/api/team-contacts`는 **명단 구역의 `*RosterWithContacts`만** 읽고, 이 컴포넌트는 본문이 열린 뒤 마운트합니다 — 같은 순간에 연 구독은 한 요청(`rtdb_get_many`)으로 묶여 함께 늦어지므로 기다리는 조건만 풀면 빨라지지 않습니다. 연락처 칸은 `rosterContactView`의 세 상태(불러오는 중·없음·확인 못 함)로만 표시하고, 명단 전용 자료를 상위 화면의 구독으로 되돌리지 않습니다.
- 주소가 변하는 화면(훈련·사역팀 학기, 팀 `ongoing`, 운영센터 학기)은 같은 폴더의 `loading.tsx`가 누른 즉시 보입니다. 학기 두 화면은 `TrainingTermFrame`·`TeamTermFrame`을 실제 화면과 함께 쓰고, `ongoing`·운영센터는 `SundayMinistryClient`·`SemesterClient`의 머리글·탭을 따로 옮겨 둔 것이라 **그 머리글이나 탭을 바꾸면 `loading.tsx`도 같이 고칩니다**(`loading.render.test.tsx`가 대조). 로딩 화면에서 본문 Client 파일을 import하지 않습니다 — 본문 코드를 다 받을 때까지 로딩 화면도 늦어집니다.
- 수련회 모바일 참가자 명단은 한 페이지 40명만 DOM에 만들고 `content-visibility:auto`를 함께 사용합니다. 검색·필터·정렬이 바뀌면 `ParticipantsTab`의 key로 1페이지로 돌아갑니다.
- XLSX 런타임은 `loadXlsx()` 동적 import만 사용합니다. 화면 컴포넌트에 정적 XLSX import를 다시 추가하지 않습니다.
- 대형 화면의 현재 분리 경계는 `AutoAssignNamePickers`, `classRosterModel`, `RoomComponents`, `GroupComponents`입니다. `componentBoundaries.test.ts`가 오케스트레이터 1,000줄 미만과 경계 import를 고정합니다.
- CSS는 `globals.css`(토큰·기반), `panels.css`(흰 면·목록 줄·요약 숫자 공통 부품), `landing.css`(로그인 전 소개), `ministry-guide.css`(사역 가이드), `operations-tables.css`(운영 표), `portal-surfaces.css`(화면별 표면 — 포털 셸·홈·워크스페이스 내비), `theme-compat.css`(Tailwind 다크 호환), `interaction-controls.css`(터치·키보드·가상화)로 나눕니다. `!important`는 호환 경계에만 둡니다. `globals.css`는 2,350줄 미만을 유지하며(`cssArchitecture.test.ts`가 지킵니다), 특정 화면에서만 쓰는 표면 규칙은 `portal-surfaces.css`에 둡니다. **이 가드가 깨지면 한계값을 올리지 말고 분리하세요** — 한계값을 올리면 globals가 다시 화면별 규칙의 쓰레기통이 됩니다(2026-08-29: polish가 추가한 표면 CSS 58줄을 `portal-surfaces.css`로 옮겨 2,394→2,328줄로 되돌렸습니다).
- CI는 `.github/workflows/highschool-quality.yml`에서 lint → typecheck → coverage → build → Lighthouse → 로그인 smoke/axe 순서로 실행합니다. 인증 E2E는 GitHub Secret `E2E_STORAGE_STATE_B64`를 `.auth/user.json`으로 복원하며, 비밀값이 없으면 건너뛰지 않고 실패합니다.
- 커버리지 하한은 줄·함수·구문 55%, 분기 45%입니다. Lighthouse 관문은 FCP 1.8초, Speed Index 3초, 접근성 0.90, Best Practices 0.85입니다.
- 운영 의존성은 패치 범위만 우선 갱신합니다. 2026-08-27 기준 React/React DOM은 19.2.8이고, Firebase 12.15.0과 Tailwind 4.2.1은 다음 패치가 없어 minor 업데이트를 보류했습니다.

1. 기존 기능 동등성과 DB 호환 계약을 회귀 테스트로 유지합니다.
2. PC·375px과 권한별 계정으로 저장·인쇄·실시간 갱신을 검증합니다.
3. 수련회 행정·현장 모듈의 쓰기 경계와 권한 판정을 계속 분리합니다.
4. 레거시 코드 복구가 필요하면 `pre-legacy-app-removal-2026-08-05` 태그를 사용합니다.

상세 계획은 `../docs/UNIFIED_HIGHSCHOOL_MIGRATION.md`를 참고합니다.

## 활동 로그 저장 경계 — 2026-09-06

- 업무 DB 쓰기는 `features/activityLog/write.ts`의 set/update/remove/transaction 도우미를 재사용한다. 일반 쓰기는 기존 원장 patch와 추가 전용 로그 한 건을 루트 update로 묶으며, 직접 Firebase 쓰기를 새로 추가하지 않는다. `activityLogWriteContract.test.ts`가 이 경계를 검사한다.
- `canViewActivityLogs`는 마이페이지 링크와 운영센터 활동 로그의 UI 가드다. 실제 조회는 `admins/{uid}` 플래그와 로그 Rules가 보호한다. 읽기 오류·계정 전환·늦은 응답은 이전 기록을 폐기한다.
- 로그의 인증 UID와 서버 시각을 사람의 직접 조작 증거로 설명하지 않는다. 이전 값·과거 변경을 추측해 생성하지 않으며, 구버전/직접 DB 변경과 트랜잭션 후 별도 로그의 누락 한계를 표시한다.
- 관리자 화면의 사람용 표현은 `features/activityLog/presentation.ts`에서 만든다. UID·DB 경로·해시 식별자는 화면과 검색에 노출하지 않고, 내부 학기 키와 저장 필드만 한국어로 바꾼다. `redacted` 기록에 없던 전후값을 원장 조회로 보충하거나 추측하지 않는다.
- 2026-09-06 사용자가 로그 Rules 추가와 운영 배포를 명시 승인했다. 원천 규칙을 검증·배포하고 라이브와 대조한 뒤 앱을 활성화한다. [운영·복구 계획](../docs/ACTIVITY_LOG_2026-09-06.md)을 따른다.


## 찬양팀 서버 업무 경계 — 2026-09-06

`/sunday-ministry/praise`는 `src/features/praise`의 다섯 업무 탭을 사용한다. `src/app/api/praise`의 Node 서버가 Supabase 접근 토큰을 인증 서버에서 확인(만료·로그아웃·삭제 거절)하고 whoami 의 규칙 uid 로 현재 두 축 역할을 확인하고, 조 담당 권한·revision·작업 ID를 검사한 뒤 `praiseOps/{workspaceId}`를 갱신한다. 새 별도 Firebase 로그인 구독을 만들지 않는다. 운영 기간·탭·회차는 `workspace`·`tab`·`meeting` 쿼리로 보존한다.

- `server/supabaseAdmin.ts`는 서버 전용 `SUPABASE_SERVICE_ROLE_KEY`(같은 프로젝트의 service_role 또는 `sb_secret_`)와 `https://<ref>.supabase.co` 주소만 받는다. 일반 읽기는 `api.rtdb_admin_get`, 키 목록은 `api.rtdb_admin_shallow`, 트랜잭션의 첫 버전 읽기는 `api.rtdb_admin_get_hashed`, 실제 변경은 `api.rtdb_admin_cas`를 사용한다. 공개 환경변수·브라우저 번들·원본 export 도구에 키를 넣지 않는다. 서버 자격정보가 없으면 503으로 닫으며 권한 우회 fallback을 만들지 않는다.
- 찬양 운영 개설은 공통 학기·사역팀 선택을 기본으로 하고 학기에 속하지 않는 별도 기간만 명시 예외로 둔다. 새 운영 공간의 토요 모임은 날짜가 정확히 같고 유일한 학기 회차만 자동 연결한다. 사람은 `rosterLink.applicationKey`를 명시 선택해야 하며 이름·날짜 유사도로 기존 이관본을 자동 연결하지 않는다. 찬양 인물의 기존 `id`·`sourceId`·`kind`는 과거 출결·조·등단 참조이므로 유지한다.
- `rosterLink`는 배치된 학기 신청과 공식 `classes/{year}` 또는 `teacherStaff/{year}`의 같은 `personId`가 확인된 경우만 저장한다. 이 대조에서 `semesters/{sid}/applications`·`classes`·`teacherStaff`는 읽기 전용이며, 찬양 화면이 명단을 맞추기 위해 해당 원장을 생성·수정하지 않는다. 기존 연결은 해제·교체하지 않고 누락된 동일인 필드만 보완한다.
- 차단 항목이 남은 `shadow`에서는 관리자의 기존 팀원 `person.reconcile`만 허용한다. 출결·등단·조편성·가져오기·새 팀원 등록과 차단 항목/모드 변경은 계속 잠그며, 일반 `person.save`로 우회하지 못하게 서버가 기존 인물·shadow 상태를 재검증한다. 여러 확정 연결은 한 workspace transaction으로 인물 revision·작업 영수증·한국어 감사를 함께 저장한다.
- 출결은 PRESENT/ABSENT이며 미입력은 null이다. 연결된 회차와 신청자는 `semesters/{sid}/attendance/team/{sessionId}/{applicationKey}`를 공통 원장으로 조회·수정하고 찬양 출결 화면과 등단 계산이 같은 값을 사용한다. `지각` 레거시는 PRESENT로 읽되 새 저장은 `출석` 또는 `결석`만 쓴다. 연결되지 않은 기존 이관 기록은 `praiseOps`의 조회용 fallback으로 보존한다.
- 공통 출결 저장은 workspace에 작업을 먼저 예약하고 `semesters/{sid}` transaction 안에서 최신 학기·팀·회차·신청 배치를 다시 검증한 뒤 출석 셀과 `praiseOperationReceipts/{receiptHash}`의 `applied` 표식을 함께 저장한다. 표식에는 phase·요청 지문·처리 시각만 두고 UID·이름·회차/신청키·경로를 넣지 않으며 덮어쓰기·자동 삭제하지 않는다. 서로 다른 workspace와 학기 원장을 단일 원자 커밋으로 설명하지 않는다.
- 저장 응답이 불확실한 요청은 일반 재시도로 출석을 다시 적용하지 않는다. 관리자 검토도 외부 표식보다 먼저 private workspace에 최신 권한·원본 요청·작업 번호를 `prepared`로 예약한다. 영구 `applied` 표식이 확인될 때만 원래 감사를 완료하고, 표식이 없고 현재 출석 revision을 직접 확인한 경우에만 원장 변경 없이 `closed`로 종료한다. 외부 증거 뒤에는 예약을 `verified`로 바꾸고 감사 완료까지 재시도하며 다른 관리자가 먼저 완료한 예약은 `superseded`로 닫는다. 늦게 도착한 저장은 두 표식 모두에서 중단한다.
- 일반 담당자는 원본 출결을 담당 조 범위에서만 읽고 쓴다. `import-unresolved` 등 과거 조가 검증되지 않은 기록은 운영자만 확인한다. 학기 신청키·Firebase 경로·다른 조의 출결은 API 응답에 노출하지 않는다.
- 확정 조·등단은 새로운 불변 버전이다. 초안의 수정은 새 버전으로 저장하며, 같은 주일의 최신 확정본만 이후 등단 빈도 계산에 사용한다. 회차 날짜가 바뀌어도 과거 버전의 `worshipDate`를 다시 계산하지 않는다.
- 공통 출석을 쓰는 회차의 등단 생성·저장·확정은 workspace ETag를 읽어 계산하고, 저장 직전에 같은 회차의 출석·연결 근거를 다시 읽은 뒤 `If-Match`로 저장한다. 412 충돌은 최신 workspace로 계산과 외부 검증을 모두 반복한다. 마지막 외부 검증과 workspace PUT 사이의 학기 원장 변경까지 묶는 분산 원자성은 없으므로 다음 조회에서 최신값을 다시 반영한다.
- `server/roster.ts`는 기존 학기 배치·훈련 예외 계약을 재사용하고 신청키로 인물을 명시 연결한다. 신청과 공식 학생·스탭 레코드의 이름·유형·`personId`를 함께 검증하고 원장 연락처·메모를 API에 복제하지 않는다. 공통 학기 사역팀 출석 셀 외의 기존 학생·스탭 원장에는 쓰지 않는다. 동일인 근거가 부족하거나 학기 배치가 없는 인물은 자동 연결하지 않고 관리자 확인 대상으로 남긴다.
- `node scripts/run-praise-contracts.mjs`는 저장소 루트에서 실행한다. 실제 운영 자격정보를 사용하지 않는 demo-praise RTDB 에뮬레이터 계약 검사이며 Java 21이 필요하다.
- 실제 원본 이관과 기존 shadow 운영본의 회차·인물 연결 및 live 전환은 [전달 절차](../docs/PRAISE_DATA_HANDOFF.md)에 따른다. 어댑터의 합성 테스트 통과를 실제 기록의 대조 완료로 표시하지 않는다.

- 제공된 운영 CSV는 `praise-import.mjs --snapshot-csv`로 엄격히 읽고 새 shadow 원장에만 넣는다. 동결·Storage·과거 조가 미확인이면 차단 항목을 유지한다. `meta.save`는 차단 항목이 남은 shadow의 setup/live 변경을 모두 거부한다. 스키마 SQL과 계정 메타는 실행·권한 부여 입력이 아니다.

### 인덱스 없는 학기 배치 조회와 찬양팀 운영 전환 (2026-09-08)
- **접근법**: `server/roster.ts`의 운영 조회 재현 → `teamId` 인덱스 부재 확인 → 학기 공개 신청에서 팀·배치·훈련·공식 인물키 필터링 → 같은 조회를 사용하던 `sharedAttendance.ts` 회귀 검사.
- **판단 질문**: 명단 오류를 인증 실패로 간주하거나 Rules 변경으로 우회하지 않는다. 조회 실패와 후보 검증 실패는 다른 경계다.
- **재사용 규칙**: 별도 승인된 배치 보완 후 공식 인물키·부·학년·회차·출결 충돌을 대조한다. 과거 자료 미확인은 `readOnlyBefore`로 보관하고 `historyReview`에 사유를 남긴다.

### 찬양팀 출결의 목록·단건 저장 조회 (2026-11-21)

- **접근법**: 운영 브라우저에서 운영 기간 목록과 상세 응답 시간을 각각 잰다 → 서버가 기간 키와 메타만 받도록 한다 → 저장 전 검증은 선택한 회차와 학생의 원본 셀로 한정한다.
- **판단 질문**: 단건 응답에서도 전체 찬양팀 원장의 회차·신청 중복 검증과 저장 직전 공통 원장 검증이 남는지 확인한다. 느린 조회는 다음 폴링이 취소하면 화면에 도착할 수 없다.
- **재사용 규칙**: 읽기 중인 동일 요청은 폴링과 포커스 갱신에서 합치고 화면 이탈과 저장 시작 시 취소한다. 이번 주·모임별 출결은 선택한 회차의 원장과 저장 결과만 읽는다. 학기 전체 표·등단·설정은 권한 검증을 거친 전체 결과를 읽으며 회차 전환 중 이전 응답으로 입력할 수 없다.
- **운영 측정**: 응답 크기를 줄인 뒤에도 목록·회차 조회가 느리면 API 응답 헤더에서 함수 실행 지역을 확인한다. `vercel.json`에서 모든 API에 DB와 같은 서울 실행 지역을 지정하며, 운영 응답 헤더와 동일 화면의 열기 시간을 다시 잰다. 2027-01-01부터 서버 함수는 모두 서울(`icn1`)에서 돈다 — 찬양만 지정돼 있던 동안 `/api/semester-ids`는 미국(`iad1`)에서 DB를 여러 번 왕복해 응답에 1.6~2.4초가 걸렸다.

### 찬양팀 학생 출결의 일괄 입력 (2026-11-21)

- **접근법**: 모임별 학생 출결은 여러 명 체크로 시작하며 첫 클릭부터 임시 선택과 처음 읽은 revision을 유지한다 → 저장할 때 한 명령에서 모두 확인한다 → 공통 회차는 개별 영수증을 같은 학기 트랜잭션으로 저장한다.
- **판단 질문**: 현재 목록의 미입력 표시가 기존 출결이나 권한 범위 밖 학생을 포함하는지 확인한다. 일부 학생에서 충돌하면 같은 요청의 나머지 학생도 커밋하지 않는다.
- **재사용 규칙**: 일괄 입력의 작업 번호와 학생별 영수증을 함께 보존한다. 응답 유실 시 같은 작업은 이미 커밋된 영수증으로만 복구하고, 공용 활동 로그 투영에는 저장된 개인별 감사를 사용한다.

수동 조 담당은 원본과 동일하게 활동 중인 스탭 전체를 허용한다. `groupStaffCapable`은 원본 참고 정보이며 로그인 권한이 아니다. 조·등단 보드의 드래그와 키보드/터치 선택은 같은 함수를 사용하며 위치 이동·제거 후 줄별 순번을 다시 매긴다.

### 일반 편집과 연결 정보의 쓰기 소유권 (2026-09-08)
- **접근법**: 새친구 편집을 열 때 기준을 고정한다 → 최신 공개·비공개 값을 확인한다 → 일반 편집에서 `rosterSync`와 생성·선물 메타데이터를 제외한다 → 변경 필드와 비공개 필드·활동 로그를 기존 원자 update로 저장한다. 구간 이름은 leaf 경로로, 팀 배정은 각 팀 groupIds 최종값으로 보낸다.
- **판단 질문**: 공개 트랜잭션 뒤 비공개 update를 실행하면 감사 로그나 두 번째 저장 실패 때 반쪽 저장이 생기므로 채택하지 않았다. 사전 조회는 저장까지의 경쟁을 완전히 막지 못하며, 연결 필드 미쓰기와 변경분 저장이 보존하는 범위만 설명한다.
- **재사용 규칙**: 루트 multi-location update의 객체 값은 해당 객체를 교체한다. 부분 편집은 leaf를 사용하고 부모·자식 경로를 같은 payload에 넣지 않는다.

### 새친구 삭제본의 작업별 키와 검증 (2026-09-08)
- **접근법**: 되돌리기 실행마다 작업 ID를 한 번 만든다 → `semesterPaths.trashStudent(year, classKey, studentId, operationId)`로 사본 경로를 계산한다 → 제거 계획과 저장 후 검증에서 동일 경로를 사용한다. 학생 사본 본문의 ID는 바꾸지 않는다.
- **판단 질문**: 학생 ID만 저장 키로 쓰면 같은 학생의 재배정·재삭제가 이전 사본을 덮는다. 학생 앱과 계약을 함께 바꾸되 과거 사본을 이동하거나 Rules 권한을 확장하지 않는다.
- **재사용 규칙**: 휴지통 키와 원장 학생 ID는 별개다. 새친구 순수 계획 테스트로 서로 다른 작업의 사본은 다르고 학생 제거 대상은 같음을 확인한다.

### 편성 초안의 전환 보호와 검색 범위 (2026-09-08)
- **접근법**: 조·등단 편집기의 dirty/busy를 `usePraiseDraftGuard`에 등록한다 → 운영 기간·모임·기록 전환 전에 관련 초안을 확인한다 → 저장 실패는 기존 편집기를 유지한다 → 검색·보기 전환은 배치 배열을 바꾸지 않는 표시 상태로 둔다.
- **판단 질문**: 팀원 명단을 localStorage에 임시 저장하지 않는다. 모바일 조 선택 중에도 전체 조 검색을 제공하되 함께 이동은 명시 선택한 활동 학생만 기존 onMove로 처리한다. 미등단 검색으로 이미 배치한 무대 인원을 숨기지 않는다.
- **재사용 규칙**: 편성 기록 교체는 명시 확인 후 key를 갱신한다. 현재 가드는 명시 선택 메뉴·같은 문서 링크·beforeunload를 보호하며 브라우저 history 및 바깥 iframe의 SPA 이동 전체를 보장하지 않는다. 새 이동 경로는 초안 폐기 여부를 별도로 검사한다.

### 찬양팀의 업무 추천과 학기 왕복 맥락 (2026-09-08)
- **접근법**: `features/praise/domain/workflow.ts`에서 휴강·권한별 조회 누락·무효 연결을 분리한다 → `PraiseWeek`에서 현재 할 수 있는 다음 행동을 추천한다 → `navigation.ts`로 학기 명단(`/teams/praise/terms/{sid}/roster`)과 복귀 workspace/meeting을 구성한다 → 명단의 출결 링크는 `ongoing?semester={sid}&tab=attendance`로 연결하고, `selectPraiseWorkspace`로 지정 학기만 선택한다 → 연결이 없으면 다른 기간을 대신 열지 않고 안내한다. (2026-10-05 보강)
- **판단 질문**: 응답에 없는 담당 학생의 출석을 미입력으로 간주하지 않았다. 과거 조 미확인·권한 제한 때문에 누락될 수 있기 때문이다. 원본 사이트로 재입력을 유도하는 서버 연결 실패 안내도 제거해 운영 전환 후 중복 입력을 막는다.
- **재사용 규칙**: 업무 추천은 권한·취소·보관·조회 완전성을 먼저 판정하고, 도메인 간 바로가기는 이름 추정 없이 기존 ID와 유효한 내부 경로로 왕복한다.
- 운영 책임자 전용 `accounts` API는 승인 계정의 이름·등록 이메일·역할 설명만 추가 제공한다. 계정·권한 원장에 쓰지 않으며 실제 `access.save`는 기존 명시 선택·권한 검증을 유지한다. 구체 계정 권한 적용은 배포와 별도 승인이다.

### 실제 인증 토큰과 역할 회수 계약을 운영 자격 없이 검사하기 (2026-09-09)
- **접근법**: `scripts/run-praise-contracts.mjs`에서 demo-praise의 Auth(19098)·DB(19016) 에뮬레이터를 함께 실행한다 → 테스트에서만 `firebaseEmulatorAdmin.testkit.ts`로 에뮬레이터를 새 서버 어댑터 모양으로 감싸 주입한다 → 실제 Auth 토큰으로 `authenticatePraiseRequest`를 호출한다 → 역할 원장 회수·계정 비활성·익명 토큰 거절을 확인한다.
- **판단 질문**: 운영 `supabaseAdmin.ts`의 주소·키 검사는 완화하지 않았다. 이 테스트는 서버 인증·현재 역할 판정의 계약이며 운영 로그인 브라우저 E2E나 공유 Rules의 세부 역할 제한을 의미하지 않는다.
- **재사용 규칙**: 인증 경계 검사는 SDK 자체를 모의 함수로 바꾸기보다 격리된 에뮬레이터 토큰을 사용하고, 고정 프로젝트·loopback 포트 검사를 실행 전에 통과시킨다.


### 동일 스탭의 여러 로그인 계정 연결 (2026-09-09)
- **접근법**: `access`는 UID를 키로 유지하면서 여러 계정이 같은 `staffId`를 참조하도록 허용한다. UI와 서버의 스탭 중복 제한을 함께 제거하고, 기존 UID의 revision 검사·승인된 실제 계정 조회·관리자 전용 변경은 유지한다. 연결 인원은 `domain/workflow.ts`의 고유 staffId 집계로 계산한다.
- **판단 질문**: 동일 이름만으로 복수 계정을 자동 연결하지 않는다. 운영자는 실제 계정을 확인해야 하며 역할·활성 상태는 UID마다 독립적이다. 한 계정을 비활성화해도 같은 스탭의 다른 계정은 유지되므로 전체 회수 시 연결 계정을 모두 확인한다.
- **재사용 규칙**: 같은 사람의 계정 수와 연결된 사람 수를 구분하고, 담당 조 권한은 staffId로, 감사·revision·권한 회수는 UID로 검사한다.


### 학기 출결과 학생 주일 출석의 상태 분리 (2026-09-13)
- **접근법**: 학기 `completion.ts`와 회차별·표형 출석 화면은 출석/지각/결석을 유지하고 지각을 1점으로 계산한다. 학생 `attendance-app`의 O/X 정규화는 공유하지 않는다.
- **판단 질문**: 학생 출석부의 지각 제거 요청을 다른 원장을 사용하는 학기 출석에 확장하지 않는다. 이미 출석으로 저장된 과거 기록의 원래 지각 여부는 추측하지 않는다. 찬양팀 전용 입력 정책은 별도이며 공통 학기 지각은 기존 출처 표식을 유지해 조회한다.
- **재사용 규칙**: 출결 정책 수정 시 원장·입력 화면·집계 소비자를 함께 대조하고 서로 다른 업무의 상태 정책을 분리 검증한다.

### 일반 계정의 관리자 경로 조회 거절과 역할 로딩 (2026-10-04)
- **접근법**: `PortalHome.tsx`의 `roleError` 화면을 `AuthContext.tsx`의 네 권한 조회로 추적한다 → 운영 Rules의 `admins/{uid}` 일반 계정 거절을 확인한다 → Firebase SDK의 실제 `get()` 거절 문구 `Permission denied`와 판정식을 대조한다 → `AuthContext.render.test.tsx`에서 공백형·밑줄형 응답을 모두 검사한다.
- **판단 질문**: 두 계정의 팀 배정을 다시 쓰거나 Rules에서 일반 계정에 `admins`를 열지 않는다. 예상된 거절은 관리자 여부만 `false`로 처리하고, 연결 실패는 계속 전체 권한 조회 오류로 남긴다.
- **재사용 규칙**: 여러 일반 계정에서만 역할 로딩이 실패하면 `get()` 오류의 `code` 유무와 실제 `message` 형식을 확인한다. 모의 테스트의 `permission_denied`만 근거로 운영 SDK 응답 형식을 가정하지 않는다.

### 경로별 실패 복구와 표시 기간 일치 (2026-10-05)
- **접근법**: `useLoadErrors`의 경로별 오류 맵을 사용해 필수 명단·회차 오류와 연락처 오류를 구분한다 → 실패 콜백도 준비 완료로 표시하되 필수 실패에는 입력기를 열지 않는다 → 다시 불러오기는 계정·권한·팀·학기 키를 가진 내부 화면을 재생성해 거부된 RTDB 구독을 실제로 다시 연결한다 → `semesterSummaryMeta`로 메타 기간이 없는 학기의 실제 회차 범위를 표시용으로 계산하고 홈·행사·프로그램 기본 수련회는 `selectRetreatForWork`를 공유한다.
- **판단 질문**: 다른 구독 하나가 성공했다고 모든 오류를 지우거나 연결 실패를 빈 명단으로 표시하지 않는다. 회차에서 파생한 기간은 목록 표시이며 운영 DB 날짜를 자동 보정하지 않는다. 휴강은 공유 달력에 남기고 홈 업무와 다음 모임 추천에서만 제외한다.
- **재사용 규칙**: 필수 원장 실패는 입력 차단, 부가 정보 실패는 사용 가능한 영역 유지, 재시도는 재구독, 성공은 같은 경로의 오류만 해제한다. 기본 기간 선택과 명시 기간 선택을 분리하고 도메인 왕복에서는 실제 ID와 학기를 함께 유지한다.


### 학기 목록은 원장 전체 대신 ID·메타만 구독하기 (2026-10-05)
- **접근법**: `semesterList.ts`에서 `/api/semester-ids`의 인증된 shallow 탐색으로 키만 얻는다 → 학기별 `meta`만 실시간 구독하고 기간이 하나라도 비어 있으면 `sessions`를 추가한다 → 동일 UID 소비자가 하나의 구독을 공유한다 → 첫 목록을 받은 뒤 마지막 소비자가 떠나면 구독만 5분 유지한다(2027-01-01). 그동안 1분 주기·화면 복귀·온라인 갱신은 멈추고, 돌아온 화면에는 가진 목록을 즉시 전달한 뒤 ID만 뒤에서 한 번 다시 묻는다 → 첫 목록을 받기 전에 떠나면 요청·타이머·구독을 즉시 정리하고, 실패한 상태는 유지하지 않아 돌아온 화면이 새로 시도한다 → 로그아웃·계정 교체 때는 기다리지 않고 즉시 폐기한다 → 생성·삭제 성공 후, 화면 복귀·온라인 복구 및 보이는 화면의 1분 주기로 ID만 갱신한다.
- **판단 질문**: `onChildAdded(semesters)`도 학기 원장 전체를 내려받으므로 최적화로 사용하지 않는다. 별도 목록 인덱스·운영 DB 이관을 만들지 않고 기존 경로를 보존한다. 토큰은 API/서버 REST 헤더에만 넣고 서버는 폐기 검사·최신 역할로 승인한다. `/api/semester-ids`는 토큰이 확인된 뒤에만 역할과 ID를 함께 읽고, 역할 판정을 통과해야 ID를 응답에 담는다(권한이 없으면 버리고 403). 토큰 확인과 `rtdb_whoami`는 함께 묻되 인증 서버의 거절 사유가 항상 먼저다. 학기별 첫 읽기(자료 화면의 팀 연결·중앙 운영자 자료, 팀 화면의 팀 연결)는 `subscribeSemesters`의 세 번째 인자 `onIds`에서 `termSubscriptions`로 meta와 같은 차례에 시작한다. 이 ID에는 meta 없는 저장 공간이 섞여 있으므로 화면에 표시하지 않고 기존 팀 권한으로 걸러 쓴다. 볼 수 있는지가 팀 연결로 정해지는 학기의 자료는 팀 연결을 확인한 뒤에만 읽는다. 조회 실패를 빈 목록으로 변환하지 않는다.
- **재사용 규칙**: 화면 갱신 억제와 전송량 감소는 다른 문제다. 루트의 큰 자식 목록은 shallow ID 탐색과 필요한 하위 경로 구독으로 분리하고, 기간 추정·오류 복구·계정 변경·동적 추가/삭제를 함께 검증한다. 유지 계약은 `semesterSubscription.test.ts`와 `semesterReturn.render.test.tsx`가 지킨다. 돌아온 직후의 목록은 최대 5분 전 ID일 수 있으므로 저장 허용 같은 최종 판정은 `getSemesterIds()`로 새로 묻는다.


### 수련회 목록도 뿌리 대신 ID·요약 칸만 구독하기 (2027-01-01)
- **접근법**: `subscribeToRetreats`(`lib/db/retreatList.ts`)는 `/api/retreat-ids`로 ID만 얻고 `RETREAT_SUMMARY_FIELDS` 8칸만 구독한다. 같은 로그인의 화면이 구독 하나를 나눠 쓰고, 마지막 화면이 떠나도 첫 값을 받은 구독은 5분 유지해 돌아오면 추가 요청 없이 전달한다. 첫 값 전에 떠났거나 오류 상태면 바로 정리하고, 로그아웃·계정 교체·신원 확인 실패는 `onAuthStateChanged`로 기다리지 않고 버린다.
- **판단 질문**: `retreats` 뿌리에는 모든 수련회의 참가자·조·현장 자료가 있으므로 `get`·`onValue`·`onChildAdded`를 걸지 않는다. ID만 필요하면 `getRetreatIds()`를 쓴다. API 허용 대상은 `database.rules.json`의 `retreats/.read`와 같아야 하므로 해석한 역할이 아니라 기록 유무를 보는 `canAccountReadRetreats`로 판정한다(규칙이 바뀌면 `api/retreat-ids/route.test.ts`가 실패한다). 빈 목록은 서버가 답한 뒤에만 알린다.
- **재사용 규칙**: 생성·삭제 뒤에는 `refreshRetreatList()`를 부른다. 다른 사람의 생성은 1분 주기·화면 복귀·온라인 복구 때 반영된다. 이미 받은 목록은 ID 갱신이 연결 문제로 실패해도 유지하고 401·403일 때만 오류로 바꾼다. rtdb 구독은 연결이 끊기면 오류 없이 기다리므로 첫 값이 20초 안에 없으면 `onError`로 로딩을 끝낸다.


### 첫 화면은 순서대로 기다리지 않고 함께 시작하기 (2027-01-01)
- **접근법**: 로그인 확인 → 권한 → ID → 내용처럼 줄지어 있던 왕복을 겹친다. ① `lib/knownIds.ts`가 지난번에 서버가 알려 준 **번호(ID)만** 계정별로 기기에 적어 두고, 학기·수련회 목록과 찬양팀 기본 기간은 그 번호로 먼저 읽는다. ② `AuthContext`는 지난번 계정의 권한 네 칸을 로그인 확인과 함께 읽고, 확인된 계정이 같을 때만 한 번 쓴다. ③ PC 바깥 틀은 `AuthProvider paused`로 로그인·권한을 묻지 않는다(안쪽 틀이 한다. `?code=`로 돌아온 창과 신청서는 예외). ④ 수련회 명단은 행사 노드의 첫 값을 기다리지 않고 바로 부른다. ⑤ 서버는 `authenticateWithPending`으로 토큰 확인 뒤 역할 판정과 읽기를 함께 시작한다. ⑥ 찬양팀 공통 출석(`loadSharedAttendance`)은 연결된 회차의 출석을 학기·팀·신청 근거와 함께 읽기 시작하고, 검증을 통과한 회차의 값만 쓴다.
- **판단 질문**: 기기에 이름·연락처·명단을 적지 않는다. 지난번 번호로 그린 목록은 콜백 둘째 인자 `provisional`이 참이며, "없다"·"지워졌다"·저장 허용 판단은 확인된 목록으로만 한다(`TeamWorkspace`의 고른 학기 지우기가 예). 지난번 번호의 실패는 오류로 알리지 않고 뺀다. 토큰 확인 전에는 아무 것도 읽지 않고, **학생·찬양팀 내용은 역할을 확인한 뒤에만 읽는다** — 함께 읽는 것은 ID와 연도뿐이다.
- **재사용 규칙**: 새로 겹칠 때는 거절된 요청의 응답에 미리 읽은 값이 없는지, 계정이 바뀌면 버리는지, 로그아웃 때 `forgetKnownIds()`로 지워지는지를 시험으로 남긴다. 행사 노드로 고르는 명단(현장·조장)은 첫 답 뒤 한 번 더 읽어 첫 값을 놓치지 않는다.


### 찬양팀 첫 화면은 원장 전체를 기다리지 않기 (2027-01-02)
- **접근법**: 원장은 DB에 칸마다 한 줄로 있어 `praiseOps/{id}`를 통째로 읽으면 지난 등단표(약 1만 5천 칸)까지 조립한다. 한 회차 화면을 처음 열 때 `subscribePraiseWorkspace`가 `?attendance=…&first=1`을 먼저 보내 그린 뒤 전체를 읽고, 서버는 `readPraiseFirstView`로 명단·회차·조·권한·정책과 그 회차의 출결·등단표만 읽는다. 어느 등단 기록이 그 회차 것인지는 `stageIndex.ts`의 목차로 안다: 등단 기록은 고치지 않고 새 번호로만 쌓이므로, 전체를 읽은 김에 번호 목록을 열쇠로 회차·종류·날짜만(이름 없이) 서버 캐시에 적어 두고, 번호 목록이 달라지면 저절로 안 쓰인다. 전체 응답이 오면 바꿔 그리고, 이후 15초 조회는 전체만 받는다. 기간 목록(`/api/praise`)도 열 기간을 이미 알면 첫 화면 뒤에 확인한다.
- **판단 질문**: 첫 응답은 `view.partial`이 참이고 활동 기록이 비어 있다. `stagesReady`가 없으면(목차 없음·읽기 실패) 등단표·입력 기준값도 비어 있고 전체 조회가 채운다. **저장된 등단 기록을 고치는 기능을 만들면 목차의 전제가 깨지므로** 번호를 새로 주거나 목차 열쇠를 바꾼다. 이 값을 새로 쓰는 화면은 "없음"과 "불러오는 중"을 구분한다. `readWorkspaceCore`·`readMeetingStages`의 상태는 감사·영수증과 다른 회차의 배정이 없으므로 저장이나 등단 계산에 쓰지 않는다.
- **재사용 규칙**: 첫 응답은 권한별로 전체 조회와 같은 값이어야 한다(`firstView.test.ts`가 역할 넷으로 견준다). **함께 보낸다고 빨라지지 않는다**: 처음에는 전체 조회와 동시에 보냈다가 운영에서 첫 내용이 거의 그대로(2.02→1.94초)이고 등단표는 늦어졌다. 2027-01-02 운영 실측으로 첫 응답은 번호 둘과 함께 0.88초, 목록까지 1.04초, 전체까지 1.35초다. 겹치기 전에 혼자일 때와 겹칠 때를 운영에서 견준다. 저장으로 전체 조회가 끊기면 저장 뒤 바로 다시 받는다.

### 등단 탭은 고른 회차만, 과거 이력은 펼칠 때 (2027-01-02)
- **접근법**: 등단 탭도 이번 주·출결과 같은 한 회차 조회를 쓴다(같은 회차면 탭을 옮길 때 새로 읽지 않는다). 지난 회차 등단표를 쓰는 곳은 "학생별 과거 등단 기록" 표뿐이라, 그 표는 펼칠 때 `/api/praise/{id}/stages`로 확정본만 받는다. 한 회차 응답은 `scopeMeetingId`로 담은 회차를 알린다.
- **판단 질문**: `view.stages`는 `scopeMeetingId`가 있으면 그 회차 것뿐이다. 지난 회차가 필요한 화면은 이 표식을 보고 따로 받는다. 편성판은 열릴 때의 등단표로 초안을 만들므로, **고른 회차의 등단표가 든 기록(`stageView`)이 온 뒤에만** 그리고, 다른 탭에 다녀와도 내리지 않는다.
- **재사용 규칙**: 모든 회차가 든 기록이나 같은 회차(`scopeMeetingId`)의 기록을 이미 받았으면 그대로 쓰고 가벼운 첫 조회를 건너뛴다(보이던 활동 기록이 비지 않게). 권한별 범위는 `visiblePraiseStages` 하나로 정한다.

### 팀원·조 탭은 첫 응답으로 열고, 들어올 때의 조회 범위를 유지한다 (2027-01-02)
- **접근법**: 이 탭이 쓰는 명단·조·담당 계정·편성 규칙은 첫 응답(`first=1`)에 이미 모두 있다. 전체 기록(`fullView`)을 기다리지 않고 지금 가진 기록으로 그린다. 모든 회차가 필요한 곳은 운영 설정과 출결 전체 보기뿐이다.
- **판단 질문**: 팀원·조는 회차와 무관하므로 들어올 때의 조회 범위(`heldScope`)를 그대로 쓴다. 한 회차로 좁히기만 하면 운영 설정 → 팀원·조 → 운영 설정이 새로 느려지고, 회차를 바꿀 때마다 명단이 사라진다.
- **재사용 규칙**: 팀원·조에서 회차만 바꾸면 가진 기록은 이전 회차 것이다. 숨어 있는 출결 화면에는 불러오는 중으로 넘겨 빈 출결로 읽지 않게 한다. 이 탭에 새 항목을 더할 때는 첫 응답에 있는 자료인지 먼저 본다(`partial`이면 등단표·활동 기록이 비어 있다).


### 메뉴 첫 화면의 목록은 로그인 직후 미리 받기 (2027-01-01)
- **접근법**: `TabWarmer`가 로그인·역할이 확인되면 `warmTabSources`로 학기·수련회 목록과 학기별 팀·자료 링크를 구독해 둔다. 화면은 같은 구독에 합류하므로 메뉴를 누른 순간 가진 값으로 그린다. 바깥 iframe 틀에는 두지 않고 실제 화면을 그리는 문서에만 둔다.
- **판단 질문**: 미리 받는 자료는 그 화면과 같은 권한을 통과해야 하고, 명단·연락처 같은 개인정보는 넣지 않는다. 실패한 구독을 붙잡으면 다음 화면이 지난 오류부터 보이므로 바로 놓는다.


### 메뉴 표시와 데이터 접근을 분리하고 재시도 이전 응답을 차단하기 (2026-10-06)
- **접근법**: `GlobalPortalHeader`, `TeamsHome`, `OperationsHome`, `RetreatAreaNav`와 상세 탭을 정적 메뉴로 표시한다 → 같은 capability로 ‘권한 필요’와 허용 대상 prefetch를 판정한다 → `WorkspaceAccessGate` 안에서만 보호된 컴포넌트를 마운트하고 데이터 구독에는 로그인·역할 확인·권한 조건을 둔다 → 재시도는 attempt/generation으로 실제 구독을 교체하며 cleanup의 active/alive fence로 이전 성공·실패 콜백을 차단한다.
- **판단 질문**: 메뉴를 보이게 하기 위해 `accessPolicy.ts`, `teamModel.ts`, Firebase Rules 또는 API 권한을 넓히지 않는다. `useLoadErrors.ok()`의 과거 scope 콜백이 현재 오류를 지울 수 있으므로 화면에서 이전 리스너의 결과를 먼저 차단한다. 프로그램 입력기 전체를 재시도마다 초기화하면 초안이 사라지므로 연결 generation과 계정·권한·수련회 scope를 분리한다.
- **재사용 규칙**: 업무 이름은 공개하고 내용·구독·명령은 기존 권한으로 보호한다. 오류는 빈 데이터와 구분하고, PIN 오류는 pending보다 먼저 처리하며, 실제 재연결은 초안 보존과 이전 응답 차단을 함께 검증한다. 홈은 UID·학기/수련회 역할 key로 조회 상태와 일정 초안을 함께 폐기한다. 일정 저장·편집 모달도 현재 역할 확인과 편집 capability를 검사한다. 역할 확인 완료(`user && !loading && !roleError`) 후에만 구독·담당 팀 자동 이동을 실행하고, 재시도 이전의 성공·실패 콜백은 cleanup fence로 차단한다. 업무 진입은 `HomeStart` 한 곳에 두고 오늘 확인할 일·미래 일정·펼치는 전체 달력을 구분한다.


### 행정 업무와 연간 회계 경계 (2026-10-22)

- 행정팀 `ongoing`은 공통 업무 연도 아래 출석부·행정 변동 사항·연간 회계를 제공한다. 출석부와 학생 앱의 `adminChanges`는 조회 전용이며 수정은 기존 학생 출석부로 연결한다. 행정 이력 구독은 해당 탭의 선택 연도로 한정한다.
- 연간 회계는 `features/finance`와 `/api/finance/[year]`가 담당한다. `canManageAnnualFinance`의 현재 학기 역할을 서버가 재검증하고 서버 관리자 연결(`supabaseAdmin.ts`)로 `financePrivate/{year}`만 쓴다. 이 원장은 클라이언트 Rules 기본 거부를 유지한다.
- 빈 연도 조회는 쓰지 않는다. 거래 수정·취소·이월금·증빙 연결은 연도 원장 transaction에서 revision과 작업 ID를 검증하고 전후 이력을 함께 보존한다. 취소는 삭제가 아니며 취소 항목만 현금 합계에서 제외한다. 정산 상태는 증빙 처리 상태로 잔액 계산과 분리한다.
- 증빙은 JPEG·PNG·PDF 512 KiB 이하, 거래당 최대 3개이며 불변 파일을 원장 밖에 저장한다. 다운로드는 매 요청 역할과 해당 거래의 증빙 연결을 검증한다. 네트워크 실패 시 같은 요청은 같은 작업 ID로 재시도하고 저장 실패에 초안을 지우지 않는다.
- 운영자 입력 전에는 이전 회계나 수련회 비용을 자동 복사하지 않는다. 기존 학생·출석·연락처·학기·수련회 기록 및 Rules를 변경하지 않는다.


### 응답 유실과 Firebase transaction의 초기 캐시를 분리하기 (2026-10-22)

- **접근법**: 새 전용 원장과 소유 경계를 먼저 고정 → 실제 value listener로 transaction 캐시를 준비하고 finally 해제 → revision·작업 digest·전후 이력을 한 transaction에 저장 → RTDB가 생략한 null·빈 배열을 읽기 경계에서 복원 → 격리된 Auth·DB 에뮬레이터에서 재전송·충돌·직접 접근 거절을 확인한다.
- **판단 질문**: 저장 응답 유실 뒤 다른 입력·탭 이동으로 작업 ID를 폐기하면 새 거래가 중복될 수 있다. 최초 명시 거절과 이미 불확실한 요청의 재인증 거절을 구분하고, 미확정 중에는 원래 초안을 잠근 채 동일 작업으로 결과를 확인한다.
- **재사용 규칙**: 화면 이동·뒤로가기·새로고침 보호는 요청 수명과 함께 설계한다. 브라우저 종료/인증 scope 해제 후에도 완전한 멱등을 보장한다고 설명하지 않는다. 실제 금융 데이터나 토큰을 브라우저 영구 저장소에 복제하지 않는다.

### 화면 모드와 중간 너비의 업무 배치 함께 검증하기 (2026-10-24)

- **접근법**: `ViewModeContext`의 선택 모드 확인 → `VacationHome`의 모바일 DOM 분기와 CSS 열 수 대조 → 선택한 수련회의 `mobileSelection`을 단일 열로 유지 → `playwright.new-staff.config.ts`로 320·360·390·768·1280px, 밝은/어두운 테마, 기존 경로·권한·선택 변경을 검사한다.
- **판단 질문**: DOM은 900px까지 모바일인데 CSS만 767px에서 단일 열로 바꾸면 768–900px에 빈 열이 남는다. 검증 중 창 너비만 바꾸면 저장된 화면 모드가 유지될 수 있으므로 현재 모드를 확인하고, 실제 데이터 쓰기로 UI 검증을 대신하지 않는다.
- **재사용 규칙**: 업무 순서는 DOM에서 먼저 맞추고 화면 모드별 배치를 검증한다. 첫 화면 검사는 단순 요소 존재뿐 아니라 고정 하단 메뉴에 가리지 않는 위치와 44px 조작 영역을 함께 확인한다.
