# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 프로젝트 개요

> **2027년 1월에 닫은 앱이다.** 출석은 우리틴즈 출석부(https://attend.wooriteens.com)에서 적는다. 지금 배포되는 것은 `closed/`의 옮김 안내 한 쪽뿐이고(`firebase.json`, `__tests__/closedSite.test.ts`), 아래는 옛 앱의 기록이다. 배포·되돌리기는 루트 `OPERATIONS.md` 1장.

분당우리교회 고등부 출석 관리 PWA. Firebase Realtime Database를 백엔드로 사용하는 Next.js App Router 앱이며, Firebase Hosting에 정적 배포됐다.

동일한 Firebase 프로젝트(`woori-high`)를 공유하는 운영 앱은 2개다:
- **이 앱** (`woori-attendance-next`) — 학생 출석부 (`classes/`, `attendance/`, `events/` 경로 소유)
- **`highschool-app` 통합 플랫폼** — 학기·주일·수련회 행정·이가드 현장 기능. 학생 명단과 출석을 읽기만 한다(새친구 단건 등록 예외는 2026-12-30에 없앰).

### Supabase 플랫폼 이관 (2026-11-12, 브랜치 `feat/supabase-attendance` — 아직 배포 전)

계약은 저장소 루트 `docs/SUPABASE_PLATFORM_CONTRACT.md`. 경로·데이터 모양·Rules 뜻은 그대로이고 Firebase SDK 자리만 바꿨다. 아래 "Firebase" 서술은 이관 전 기록이며 경로·규칙 설명은 그대로 유효하다.

- **데이터**: `src/lib/rtdb/`는 고등부 앱 `highschool-app/src/lib/rtdb/`의 복사본(시험 포함)이다. 출석부에만 더한 것은 `onDisconnect.ts`(아래)와 그 `index.ts` 내보내기 한 줄. `src/lib/db.ts`가 이 모듈을 감싸 `set/update/remove/runTransaction`(브라우저 쓰기 잠금 포함)·`get/onValue/push/ref/onDisconnect`를 내보낸다. Firebase 의 `off`는 쓰는 곳이 없어 내보내지 않는다. `set`은 루트가 아닌 경로에서 Firebase 와 같다(`src/lib/rtdb/set.test.ts`). 루트 `set`은 막혀 있다.
- **REST 단발 저장**: 출석 셀·체크 PATCH, 관리 ETag 조건부 PUT, 학생 이동 잠금·PATCH, 특이사항·심방·장결·새친구 비고 모듈은 업무 코드를 그대로 두고 `src/lib/rtdbRest.ts`(`RTDB_REST_URL` + fetch 모양의 `rtdbRestFetch`)가 요청을 `api.rtdb_get / rtdb_get_hashed / rtdb_cas / rtdb_update`로 옮긴다. ETag = 서버 hash, If-Match 불일치 = 412, 규칙 거부·검증 실패 = 401, 끊김 = fetch 처럼 예외(결과 불명). 쿼리 파라미터·루트 PUT·POST는 거절한다. 새 REST 호출을 만들 때도 `RTDB_REST_URL`·`rtdbRestFetch`를 쓴다(`__tests__/rtdbRest.test.ts`). REST 를 흉내 내던 시험은 `vi.mock('@/lib/rtdbRest', …)`로 같은 가짜 fetch 에 잇는다.
- **onDisconnect**: Supabase 는 연결 끊김을 서버가 모르므로 등록한 쓰기를 탭 메모리에 두었다가 `pagehide` 때 keepalive POST(`/rest/v1/rpc/rtdb_update`) 한 번으로 보내는 최선 노력이다. `beforeunload`는 "저장하지 않은 내용" 확인창에서 머무를 수 있어 쓰지 않는다. 탭 강제 종료·충돌·먼저 끊긴 네트워크에서는 잠금이 남는다 → 학생 이동은 다음 이동 시도가 10분 지난 잠금을 증거 3건으로 정리한다(진급용 `__sheet_sync__` 잠금은 증거가 맞지 않아 수동). 잠금이 남은 두 반은 Rules 상 그동안 일반 명단·출석 쓰기가 거부된다.
- **서버 시각**: `.info/serverTimeOffset`은 항상 0이다(Supabase 에 시계 보정 신호가 없다). 이동·복원 잠금의 "서버 보정 시각"은 실제로는 기기 시계다.
- **로그인**: `src/lib/supabaseAuth.ts`(고등부 앱 복사본, uid = `api.rtdb_whoami`). 화면은 고등부 `LoginDialog`와 같은 갈래 — 이메일 6자리 코드(기본) 또는 비밀번호, `@woorihigh.com`은 비밀번호만, Google 단추는 `NEXT_PUBLIC_SUPABASE_GOOGLE=1`일 때만. Firebase 비밀번호는 옮겨지지 않으므로 기존 계정은 이메일 코드로 들어오거나 관리자가 비밀번호를 다시 정한다. whoami 실패는 무한 대기 대신 역할 조회 실패 화면(다시 불러오기·다른 계정)으로 간다.
- **로그인 유지**: `src/lib/authStorage.ts`가 Supabase 세션 저장소를 바꿔 끼워 Firebase 의 session/local persistence 와 같게 한다(체크 해제 = 이 탭만). `src/lib/supabase.ts`가 고등부 복사본과 다른 유일한 점이다.
- **환경 변수**: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`(선택 `NEXT_PUBLIC_SUPABASE_GOOGLE=1`). Next 정적 내보내기라 **빌드 시점에** 넣어야 한다(예: `attendance-app/.env.production.local`). 없어도 빌드·화면은 뜨고 로그인·저장이 설정 오류로 끝난다. `NEXT_PUBLIC_FIREBASE_*`는 더 이상 읽지 않는다. 데모 3종(`NEXT_PUBLIC_DEMO_*`)은 그대로이며 데모 계정이 Supabase 에 있어야 한다.
- **남은 Firebase**: `firebase.json`·`database.rules.json`(Rules 원본, Supabase 규칙 변환의 입력)과 Hosting 배포 흐름은 그대로다. `firebase` 패키지는 에뮬레이터 계약 시험(`rosterRecovery.integration.test.ts`, 앱 REST 출구를 에뮬레이터로 돌려 잇도록 수정)과 `e2e/`만 쓴다. 운영 번들에는 Firebase SDK가 없다.
- **브라우저 시험 하네스(`e2e/`)**: 원천 Rules와 화면 흐름을 함께 검사하려고 Firebase 에뮬레이터를 그대로 쓴다. `e2e/server.mjs`의 Vite 별칭이 `@/lib/rtdb`→`e2e/rtdb.ts`(firebase/database), `@/lib/rtdbRest`→`e2e/rtdbRest.ts`(에뮬레이터 REST 주소 + `globalThis.fetch`), `@/lib/supabaseAuth`→`e2e/supabaseAuth.ts`(에뮬레이터 Auth, 비밀번호 로그인만), `@/lib/firebase/client`→`e2e/firebase.ts`로 바꾼다. 운영 소스에는 에뮬레이터 분기가 없다. 운영 모듈이 내보내는 이름을 시험 모듈이 빠뜨리면 화면 전체가 로드에 실패해 시험이 시간 초과만 반복하므로, `e2e/aliasParity.ts`를 `tsc`가 검사한다(별칭 모듈에 새 이름을 더하면 시험 모듈에도 더한다). 로그인 창은 이메일 코드가 기본이라 시험은 `비밀번호` 단추를 먼저 누른다. 운영 어댑터(`rtdbRest`·`rtdb`·`supabaseAuth`) 자체는 가짜 Supabase 단위 시험이 지킨다.

### SDK 자리 바꾸기 이관에서 숨은 REST 의존 찾기 (2026-11-12)
- **접근법**: `grep -rn "firebase/\|NEXT_PUBLIC_FIREBASE\|getIdToken\|X-Firebase-ETag\|If-Match\|globalThis.fetch" src`로 SDK 밖 Firebase 의존을 모두 센다 → REST 모듈의 요청 모양(GET·ETag GET·If-Match PUT·루트 PATCH)을 표로 만든다 → 업무 코드는 두고 fetch 모양 어댑터(`src/lib/rtdbRest.ts`) 하나로 서버 함수에 옮긴다 → 기본 fetch 와 주소만 바꾸고, REST 를 흉내 내던 시험은 어댑터 모듈을 가짜 fetch 로 잇는다 → 어댑터는 가짜 Supabase 로 업무 모듈과 함께 시험한다.
- **판단 질문**: 13곳 업무 코드를 rtdb SDK 호출로 다시 쓰지 않았다 — 오프라인 대기열을 일부러 피한 단발·조건부 저장 계약(응답 불명 시 재전송 금지, 412 경합)을 깨기 쉽다. 연결 끊김 예약을 beforeunload 로 보내지 않았다 — 미저장 확인창에서 머무르면 살아 있는 잠금이 풀린다.
- **재사용 규칙**: "SDK만 바꾼다"는 이관은 SDK import 뿐 아니라 토큰을 직접 쓰는 REST·서버 시각·연결 상태(`.info`)·onDisconnect 까지 의존 목록을 먼저 만들고 시작한다.

### 이관 뒤 브라우저 시험이 실패 대신 시간 초과로만 끝날 때 (2026-11-12)
- **접근법**: 실패 시험의 화면이 로그인 단계에서 멈췄는지 본다 → `grep -rnE "from ['\"]@/lib/(rtdb|rtdbRest|supabase|supabaseAuth|firebase/client)['\"]" src`로 앱이 실제로 쓰는 입구 모듈을 센다 → `e2e/server.mjs` 별칭 목록과 대조한다 → 빠진 입구마다 같은 이름을 내보내는 시험 모듈(`e2e/rtdb.ts`·`e2e/rtdbRest.ts`·`e2e/supabaseAuth.ts`)을 에뮬레이터에 연결해 정확한 이름(정규식 `^@\/lib\/rtdb$`)으로만 별칭한다 → `e2e/aliasParity.ts`의 `tsc` 검사로 이름 누락을 막는다 → Java 없는 맥에서는 `node e2e/server.mjs` 화면을 Playwright로 열어 모듈 로드·요청 주소(127.0.0.1:19099)만 확인하고 전체 실행은 PR Actions에 맡긴다.
- **판단 질문**: 운영 모듈에 에뮬레이터 분기를 넣지 않았다(운영 번들 경계). 시험 하네스를 Supabase 로컬 판으로 다시 짜지 않았다 — 원천 Rules(`database.rules.json`)를 에뮬레이터로 화면과 함께 검사하는 기존 계약을 잃는다. `@/lib/supabase`는 별칭하지 않았다 — 위 세 입구를 바꾸면 화면이 불러오는 코드 어디에서도 로드되지 않는다. 시험의 대기 시간을 늘리거나 시험을 건너뛰지 않았고, 로그인 창이 이메일 코드 기본으로 바뀐 것만 시험에서 `비밀번호` 단추를 누르게 맞췄다.
- **재사용 규칙**: SDK 자리 바꾸기 뒤 시험 하네스 별칭은 "앱이 실제로 import 하는 입구 모듈 목록"과 같아야 한다. ESM 이름 하나만 빠져도 화면 전체가 링크 단계에서 죽고 시험은 실패가 아니라 시간 초과로만 보이므로, 이름 동등성을 `tsc`로 검사해 둔다.

### 시트 동기화 사용 종료 (2026-10-13)

- 사용자 요청으로 운영 설정의 구글 시트 주소 저장·조회, 시트 네트워크 조회, 동기화 미리보기·적용 화면과 전용 스타일을 제거했다. 이 문서 아래의 시트 동기화 설명은 과거 구현 기록이며 현재 사용 가능한 기능이 아니다.
- 기존 `config/sheetSync` 설정·학생·출석·감사 이력과 Rules는 변경하지 않는다. 새친구 등록현황·비고의 통합사이트 실시간 연동, 장결 일반 명단 복귀, 명단 직접 입력, 엑셀 내려받기와 새해 진급은 유지한다.
- `sheetSync.ts`의 명단 입력용 CSV 파서·진급 출석 타입 및 과거 순수 보존 회귀, 진급의 서버 잠금·스냅샷 검사에 쓰이는 `sheetSyncCommit.ts`는 공용 처리이므로 삭제하지 않는다. 설정 탭 전환의 시트 미노출·주소 무조회·DB 무쓰기를 렌더와 격리 PC·모바일 검사로 확인한다.

### 관리자 파일화 (2026-10-20)

- 관리자 전용 `/files`는 전체 명단·반별 출석부·연속 결석 명단·다시 출석 명단의 선택과 Excel 다운로드를 제공한다. 기존 세 원장 구독을 재사용하며 명단·출석·행사·계정·Rules는 변경하지 않는다. 교사와 공용 데모의 직접 진입도 차단한다.
- 전체 명단은 1부/2부 별도 파일이며 `반별 요약 → 학생 명단 → 전체 학생·연간 출석 → 각 반` 시트로 구성한다. 장결·동명이인·연락처 누락·빈 반을 보존한다. 검색·다른 페이지 학기·반 필터는 적용하지 않는다.
- 연간 출석표는 조회 연도 모든 주일을 월별로 묶고 O/X를 구분한다. 미래 날짜·일반 학생 미입력은 빈칸, 행사는 별도로 표시한다. 2026-10-20 후속 요청으로 장결자의 지난 정상 주일 빈칸만 Excel용 사본에서 X로 보완하고 같은 사본의 `calcStats`·`attendanceGrade`로 요약·학생 명단·연간·반별 집계를 일치시킨다. 기존 O·원장·목양 리포트의 실제 연속 X 판정은 변경하지 않으며 이 차이를 화면·파일에 명시한다. 연락처는 텍스트, 출석률은 숫자+`0%`, 생년월일은 기존 `handoffBirth`로 변환한다. 고정 머리글·이름 열·자동 필터를 포함한다.
- 연속 결석/다시 출석 파일의 열 순서는 학생 이름·본인 연락처·보호자 연락처·소속 반·장결 구분·연속 결석 횟수·마지막 출석일이다. 복귀 파일은 ‘복귀 전 연속 결석 횟수’를 유지하고 G열에 날짜 형식을 적용한다. 기존 목양 관리의 연락처 Excel에도 같은 순서를 적용한다. 기준 주일의 전체 부서·반·장결을 포함하며 `buildPastoralReport`의 실제 입력 기록만 재사용한다.
- 파일 생성 직후 현재 계정·연도·revision·원장 준비·선택 범위·화면 수명을 다시 검사한다. 실패·빈 결과·미래 연도에는 다운로드를 시작하지 않는다. `fileExport.test.ts`, `FileExportTab.render.test.tsx`, `file-export.browser.spec.mjs`가 순수 집계·실제 XLSX·범위 변경·격리 DB 무변경을 확인한다.

## 개발 명령어

```bash
npm run dev          # 개발 서버 (localhost:3000)
npm run build        # 정적 빌드 → out/ 폴더
npm test             # Vitest 단위 테스트 실행 (vitest run)
npm run test:watch   # Vitest 워치 모드
firebase deploy --only hosting   # 옮김 안내(closed/)만 배포. 빌드 없음
firebase deploy --only database  # 보안 규칙만 배포
```

닫기 전에는 배포 시 `firebase.json`의 predeploy가 정적 build를 먼저 실행한 뒤 `tools/update-cache-version.js out/sw.js`로 **배포 산출물의** `CACHE_NAME`에 밀리초 단위 고유 버전을 넣는다. 원천 `public/sw.js`는 수정하지 않으며, 같은 날 재배포해도 캐시 이름이 달라져 기존 사용자 화면에 업데이트 배너가 표시된다.

## 테스트

### 청년부 사전 인계 엑셀 (2026-10-05)

- 관리자 `운영 설정 → 데이터 관리 → 청년부 인계`는 현재 조회 연도의 1·2부 전체 고3을 기존 구독에서 읽는다. 장결·정보 누락·미입력·동명이인을 포함하며 반·학기·명단 필터와 무관하다. 파일 생성은 DB 쓰기·졸업·새해 진급 처리가 아니다.
- `src/utils/youthHandoff.ts`는 원래 월·주일 인덱스를 유지하면서 KST 추출일까지의 정상 주일만 기존 `calcStats`·`attendanceGrade`로 계산한다. 과거 연도는 12월 31일까지, 미래 연도는 다운로드 불가다. 미입력은 결석이 아니며 출석 기록이 없으면 `산정 불가`, 실제 전부 결석이면 `0% / D`다.
- 엑셀의 9개 열은 학생 이름·부서/학년/반·생년월일·본인 전화번호·학부모 연락처·학교·주소·출석률·출석등급이다. 소속은 `1부 3학년 1반`처럼 이름 바로 다음 열에 표시하며 미리보기도 같은 순서다. 유효한 생일은 로컬 달력 날짜 + `yyyy-mm-dd`, 연락처는 문자열, 출석률은 숫자 + `0%`로 저장한다. 열 추가 시 날짜·출석률 형식의 인덱스도 함께 이동한다. 생일이 잘못되면 원문을 포함한 확인 필요로 표시하며 누락 정보를 추정하지 않는다. 기간·추출일·총인원·계산 기준과 필터도 파일에 포함한다.
- 생년월일은 `2008. 01. 31`처럼 구분자 주변 공백, `-`·`.`·`/`, 한 자리 월·일, 끝의 점, 8자리 숫자를 표시·엑셀에서 `YYYY-MM-DD`로 변환한다. `handoffBirth`가 실제 달력 날짜를 검증하며 표기 차이만 있는 값은 확인 필요 집계에서 제외한다. 불완전·잘못된 날짜는 추정하지 않고 DB 원본은 변경하지 않는다.
- 세 원장 준비·일반 관리자 여부를 검사하고, XLSX 동적 로딩 후 `beforeDownload`에서 현재 계정·연도·revision·원장 준비 상태를 재검사한다. 기존 내보내기의 3인자 계약은 유지한다. 회귀는 `youthHandoff.test.ts`, `YouthHandoffSection.render.test.tsx`, `xlsxDownload.test.ts`와 `AdminTab.render.test.tsx`다.

### 인계 엑셀의 날짜·퍼센트와 원장 범위 보존 (2026-10-05)
- **접근법**: `youthHandoff.ts`에서 전체 고3를 현재 연도 원장에서 추출 → 월 배열을 유지하고 경과 주일만 기존 `calcStats`에 전달 → 날짜는 로컬 달력일·출석률은 숫자로 만들고 공통 `downloadXLSX` 옵션으로 표시 형식 지정 → 실제 XLSX 직렬화·재읽기와 미국 시간대 회귀로 생일·전화번호·퍼센트·필터 확인 → 동적 로딩 직후 계정·연도·원장 준비 상태 재검사.
- **판단 질문**: 과거 연도를 새 명단으로 이동하거나 장결자를 제외하지 않는다. 월 배열을 필터링하면 출석 키가 어긋나므로 인덱스를 유지하고, 생일을 UTC 자정으로 생성하면 서쪽 시간대에서 날짜가 하루 전으로 바뀔 수 있어 로컬 달력 날짜를 사용한다. 기존 3인자 내보내기의 값·형식은 변경하지 않는다.
- **재사용 규칙**: 날짜·퍼센트가 있는 운영 엑셀은 표시 문자열뿐 아니라 저장된 셀 타입·형식·기간 인덱스·조회 세대까지 검증하고, 파일 내려받기를 운영 데이터 이관과 구분한다.

### 같은 밀리초의 저장 안내 충돌 방지 (2026-10-06)
- **접근법**: CI의 `useAttendanceSave.render.test.tsx` 실패를 `Date.now()` 고정으로 재현 → `useAttendanceSave.ts`에서 로컬 마지막 완료와 현재 세션의 `lastAttendanceSavedAt`을 함께 읽어 안내 시각을 단조 증가시킴 → 이전 안내 닫기 중에도 새 저장 결과가 보이는 회귀 확인.
- **판단 질문**: 대기 시간을 테스트에 넣으면 실제 빠른 연속 저장에서도 생기는 충돌을 숨긴다. DB 저장 시각·데이터는 바꾸지 않고 기존 UI 안내의 식별 시각만 구별한다.
- **재사용 규칙**: 닫기·타이머가 시각 값으로 안내를 식별하면 동일 밀리초를 고정한 회귀를 두고 이전 완료가 새 완료를 숨기지 않게 한다.

### 2026-09-14 예방 점검 후 데이터 보호

- 진급은 `buildPromotionPayload`의 미리보기 스냅샷을 `commitSheetSync`에 전달한다. 목적지 반 잠금 후 전체 명단·해당 연도 출석이 미리보기와 같은지 검사하고 변경되면 중단한다. 명시 교체는 기존 반 복구 사본과 명단·감사를 한 PATCH로 저장하며, 다른 인물/고아 출석의 SID 충돌은 교체 선택과 무관하게 거부한다.
- 같은 반 시트 행도 이름만으로 연결하지 않는다. 생년 또는 본인 전화 근거가 있고 두 필드에 충돌 없는 유일 후보만 사용한다. 식별 불확실/동점은 `ambiguous`이며 `buildSyncPayload`와 적용 버튼 모두 반영을 차단한다. 다른 반 매칭도 강한 식별 근거와 기존 2필드 조건을 함께 요구한다.
- 학생 수정은 원장 키를 id로 정규화하고 열린 시점의 personId와 다르면 중단한다. personId 없는 레거시는 편집 필드 스냅샷이 바뀌면 자동 병합하지 않는다. 표시용 번호 재계산은 신원 변경으로 취급하지 않는다.
- 이동 잠금 소유 UID도 일반 명단·출석 쓰기가 거부된다. Rules는 잠금 없는 일반 저장 또는 소유 잠금을 같은 원자 요청에서 해제하는 확정만 허용한다. 기존 이동의 불변 commit marker 검사도 유지한다. 서버 검사이므로 같은 계정의 다른 탭·기기·통합 앱에도 적용된다.
- 진급·시트 배치는 각 반의 `config/rosterBatchCommits` 불변 표식을 함께 보낸다. 사전 잠금이 사라지거나 표식이 이미 존재하면 서버가 전체 PATCH를 거절하므로, 연결 종료 후 늦게 도착하는 요청도 명단을 덮지 않는다. 표식은 삭제하지 않는다.
- 회귀: `promotion.test.ts`, `sheetSyncCommit.test.ts`, `sheetSync.test.ts`, `studentPersistence.test.ts`, 관리 모달 렌더 테스트. 실제 Rules는 `run-attendance-contracts.mjs`, 정상/충돌 진급과 이동 중 같은 계정 REST 경합은 `run-attendance-browser.mjs`의 Chromium·모바일 WebKit에서 검증한다. 운영 데이터에 합성 레코드를 쓰지 않는다.

### 목양 리포트 (2026-09-09)

- 등반 정착 카드의 `lastPresent`는 첫 4회·8회와 같은 등반일~기준 주일 범위에서만 구한다. 연도 전체 `row.lastPresent`를 카드에 사용하지 않는다. 기록 없음·등반일 누락·출석부 미연결을 구별한다. 연속 결석·이번 주 요약은 결석 횟수순과 마지막 출석 최신순·오래된순을 선택할 수 있으며 날짜 정렬에서 기록 없음은 마지막에 둔다. 두 탭은 정렬 선택을 공유하고 집계 인원은 바뀌지 않는다.

- **2026-09-09 권한 부여 요청**: `attendanceAdmins/{uid}=true`인 실제 출석부 관리자에게 `semesters/{sid}/newFriends` 읽기를 추가한다. `config/pastoralReport/blockedDemoUid`의 문자열이 존재하고 본인 UID와 달라야 하며 공용 데모는 제외한다. 이 설정 쓰기는 `admins` 전권만 허용한다. 학기 상위·다른 하위·비공개·새친구 쓰기 권한은 추가하지 않는다. 아래의 기존 권한 오류 fallback은 네트워크 오류·설정 누락에 대비해 유지한다.

- 일반 관리자 전용 `/pastoral`은 심방 요청 / 특이사항 / 연속 결석 / 새친구 순서다. 새친구 안의 등록현황·부서정착 하위 탭과 URL 키는 유지한다. 교사·공용 데모는 `adminNavigation.ts`와 컴포넌트 진입에서 차단한다.
- `pastoralReport.ts`는 현재 연도 기존 classes/attendance/events를 재사용한다. KST 기준 경과 정상 주일만 선택하며, X가 연속 3회 이상일 때만 결석 목록에 표시한다. 미입력·출석은 연속 계산을 끊고 행사 주일은 제외한다. 목록의 횟수는 `확인된 연속 결석`으로 표현하며 미입력에서 중단된 학생은 중단 주일을 함께 표시한다. 장결은 별도 필터이며 주간 연락 대상은 일반 학생이다. 최근 출석 직전 3회가 X인 학생을 출석 회복으로 표시한다.
- 새친구는 `pastoralFriends.ts`에서 `semesters/{year}-1/newFriends`, `{year}-2/newFriends`, `{year}-sunday/newFriends`만 구독한다. 기존 Rules 읽기 권한을 유지하고 semestersPrivate를 읽지 않는다. 조회 실패 시 재시도를 표시하고 등반 완료 여부를 확인할 수 없는 명단·집계를 숨긴다. `nf_` ID만으로 등반 완료를 추정하지 않는다.
- `새친구 등록현황`은 위 3개 공개 경로의 학교·등록일·1/2주차·등록 결정·배정 반·진행 단계를 실시간으로 투영한다. 기존 이름·학교·담당 검색은 명단 가까이에 두고, 단계별 집계 버튼은 검색·부서·학년 결과 안에서 해당 단계의 학생만 좁힌다. 학생 이름 옆에 진행 단계를 표시하되 통합사이트의 단계 판정은 `pastoralFriendProgress.ts`에 맞춘다. `giftDate`만 있는 과거 완료 기록을 실제 출석부 반영으로 표기하지 않는다. 비공개 연락처·주소·심방 메모는 읽지 않는다. 등록현황에는 기준 주일을 적용하지 않고, `새친구 부서정착`의 등반 후 출석 계산 계약은 유지한다.
- 2026-09-09 기준 보완: 통합 앱의 완료 계약과 동일하게 `rosterSync` 또는 과거 `giftDate`가 있는 학생만 정착현황·주간 새친구 집계에 포함한다. 첫 4회·8회는 유효한 기존 giftDate 또는 rosterSync.syncedAt의 KST 날짜부터 정상 주일을 계산하고 미입력 수를 함께 표시한다. 등반일이 없으면 접수일로 대체하지 않고 확인 필요로 표시한다. 기준 주일 이후 등반은 제외한다. rosterSync의 반·학생 ID 또는 현재 연도의 유일한 personId만 연결하고 이름으로 합치지 않는다. 등록 자료의 한 경로라도 실패하면 부분 집계를 전체로 표시하지 않는다.
- 연락처는 기존 출석부 학생 phone/pphone만 전화 링크로 제공하며 원장 추가 저장·자동 연락은 없다. 인증 세대·연도 전환 시 원장 연결 상태를 폐기하고 이전 구독 응답을 무시한다.
- 2026-10-13 추가: 연속 결석·다시 출석의 전체 연락처 Excel은 선택한 기준 주일의 전체 리포트를 내보낸다. 검색·부서·학년·반·장결 필터와 무관하며 장결·동명이인·본인 연락처 미등록 학생도 포함한다. 학생 이름·본인 연락처·소속 반·장결 구분·확인된 결석 횟수·마지막 출석일만 담고 보호자 연락처·주소는 제외한다. 복귀 학생의 횟수는 복귀 직전의 X 연속 기록이며 행사·미입력 계약을 공유한다. 파일에 기준 주일·총인원·미등록 인원·필터 미적용을 표시한다. 전화번호는 문자열, 횟수는 숫자, 출석일은 로컬 달력 날짜로 저장한다. 기존 동적 `downloadXLSX`와 `beforeDownload`로 계정·연도·주일·원장 준비·화면 이탈을 재확인하고 중복 클릭·실패 재시도를 처리한다. 운영 DB 쓰기는 없다.
- 회귀 검사는 `pastoralReport.test.ts`, `PastoralReport.render.test.tsx`, `adminNavigation.test.ts`. 현재 인증·전체 연락처 다운로드 브라우저 검사는 `node scripts/run-attendance-browser.mjs`로 격리 에뮬레이터에서 실행한다. 과거 `outputs/pastoral-report-20260909/start-fixture.mjs`는 최신 화면의 SDK/탐색 API와 맞지 않아 현재 검증에 사용하지 않는다.

### 다른 앱의 원장으로 집계할 때 불완전 조회 구분 (2026-09-09)
- **접근법**: `DB_OWNERSHIP.md`와 기존 Rules를 대조 → `pastoralFriends.ts`에서 세 공개 새친구 경로만 구독 → 모두 준비된 경우에만 집계 → 하나라도 실패하면 등록 자료를 비우고 제한·재시도 표시 → `PastoralReport`를 인증 revision·연도 키로 재생성해 이전 응답 폐기.
- **판단 질문**: 출석부 admin 역할을 통합 앱 새친구 조회 권한으로 간주하지 않았다. 최초 구현은 출석부 연결 명단을 제한 표시했지만, 2026-09-09 등반 완료 학생만 표시하도록 요구가 구체화되어 이 대체 명단을 제거했다. 완료일 없이 정착 상태를 추정하지 않는다.
- **재사용 규칙**: 다중 원장 집계는 전체 준비·실패·부분 범위를 구분하고, 읽기 실패를 0명 또는 정상으로 표현하지 않는다.

### 정착 리포트의 대상과 관찰 시작점을 실제 완료 계약에 맞추기 (2026-09-09)
- **접근법**: 통합 앱 `deriveNewFriendRosterProgress()`와 취소 payload를 대조 → 완료 표식과 완료일만 공개 원장에서 투영 → `buildPastoralReport()`에서 대상 필터와 관찰 시작일을 함께 적용 → 미완료·취소·날짜 누락·KST 경계·주간 요약을 회귀 검사한다.
- **판단 질문**: 등록 결정이나 `nf_` 접두어는 등반 완료 증거가 아니므로 단독으로 사용하지 않는다. 등반 이후 정착을 묻는 지표에 접수일부터의 출석을 섞지 않고, 기존 giftDate 완료 기록은 유지한다.
- **재사용 규칙**: 단계 완료 이후의 지표는 원본 앱의 완료·취소 계약과 시작 시점을 동시에 확인하고, 명단·분모·요약·오류 대체 목록을 같은 기준으로 바꾼다.

Vitest 기반 단위 테스트. 설정 파일은 `vitest.config.ts`이며 `@/` alias가 `./src`로 해석된다.

테스트 파일 위치: `__tests__/`
- `calcStats.test.ts` — `calcStats()` 출석 통계 계산 함수 테스트
- `dates.test.ts` — `evKey()`, `getSundaysForYear()`, `buildHolidayRanges()`, `emailToKey()`, `escapeHTML()`, `sortAndRenumber()` 등 날짜/유틸 함수 테스트
- `firebaseDataLifecycle.test.ts` — 계정·연도·재조회 세대 전환, 원장 준비·오류 상태, 오래된 구독·역할 응답 차단
- `chartSetup.test.ts` — Chart.js 동시 로딩 공유, 실패 후 재시도, 화면 해제 뒤 콜백 차단
- `yearRollover.test.ts` — KST 연도 전환과 마지막 예약 타이머 해제
- `adminNavigation.test.ts` — 관리자 첫 진입·직접 링크 보존, 교사·공용 데모의 관리자 화면 제한
- `adminDashboard.test.ts` — 주간 현황·검색·정렬, 장결 포함 출석 통계와 장결 제외 입력 업무의 분모 구분
- `attendanceEntry.test.ts` — 관리자 선택 날짜 전달, 행사·잘못된 키 복구, 교사·데모의 최근 4회 제한

새 유틸 함수를 추가하거나 변경할 때는 `__tests__/`에 대응하는 테스트를 작성한다.

## 아키텍처

### 디렉토리 구조

```
src/
  app/                       # Next.js App Router 라우트 (각 탭의 단순 래퍼)
    layout.tsx
    page.tsx                 # 일반 관리자 → /dashboard, 교사·데모 → /attendance
    dashboard/page.tsx        # → OverallTab (통합 전체 현황)
    attendance/page.tsx       # useSearchParams 사용 탭을 Suspense로 감쌈
    manage/page.tsx
    stats/page.tsx
    overall/page.tsx
    admin/page.tsx
  components/
    AppShell.tsx             # 인증 게이트, 역할별 셸, Toast, UpdateBanner
    ClassTabBar.tsx          # 반 선택 탭 바 (공유 컴포넌트, role="tablist")
    ErrorBoundary.tsx
    FirebaseDataLoader.tsx   # onValue 구독 담당, 렌더링 없음
    DataLoadGate.tsx         # 세 원장 준비 확인, 지속 오류·지연 안내와 재시도
    ChartLoadState.tsx       # 차트 모듈 로딩·실패·재시도 표시
    LoginScreen.tsx
    TabNav.tsx
    Toast.tsx
    TopBar.tsx
    UpdateBanner.tsx
    admin/
      AdminWorkspace.tsx     # 관리자 사이드바·연도·연결 상태·반 필터
      AdminDashboard.tsx     # 주간 입력 현황·반 검색·선택 날짜로 출석부 이동
      AdminIcon.tsx
      admin-workspace.css    # 관리자 셸 범위 스타일
      admin-dashboard.css    # 관리자 대시보드 범위 스타일
    modals/
      AddClassModal.tsx
      AttModal.tsx
      HistoryModal.tsx       # createPortal → document.body (iOS Safari 대응)
      MoveStudentModal.tsx
      RosterModal.tsx
      StudentModal.tsx
      TeacherModal.tsx
      TrashModal.tsx
    tabs/
      AttendanceTab.tsx
      ManageTab.tsx
      StatTab.tsx
      AdminTab.tsx
      OverallTab.tsx         # 통합 전체 현황 (주간 출석·연간 추이/명단/특이사항/심방 요청)
      overall/               # OverallTab 서브 컴포넌트
        OverallDashboard.tsx   # 출석 통계 차트 + 반별 출석률 테이블
        TeacherManagement.tsx  # 교사 명단 관리 (부장/회계/행정, 담임 추가정보)
        StudentListSection.tsx # 전체 학생 명단 내보내기 (CSV/XLSX/PDF)
        SuggestionsSection.tsx # 교사 특이사항 조회·삭제
        VisitRequestsSection.tsx # 학생 심방 요청 조회·처리 상태 관리
  hooks/
    useAuth.ts
    useFirebaseData.ts
    useChartJs.ts            # 차트 로딩 상태·재시도·effect 해제 공용 처리
  lib/firebase/
    client.ts
  store/
    AppContext.tsx            # useReducer 전역 상태 + 셀렉터 함수
  types/
    index.ts
  utils/
    adminDashboard.ts        # 원장 기반 주간 현황 순수 모델
    attendanceEntry.ts       # 역할별 편집 주일과 URL·수동 날짜 선택
    chartSetup.ts            # Chart.js 공유 초기화 (중복 등록 방지)
    dates.ts                 # 날짜·주일·출석 키 계산
    yearRollover.ts          # 실제 KST 달력 연도 변경 감지·타이머 종료
    export.ts                # CSV/XLSX/PDF 내보내기 공유 유틸
    image.ts                 # 학생 사진 압축 (캔버스 리사이즈, 320px·JPEG 0.72)
    toast.ts
  lib/
    adminNavigation.ts       # 관리자 메뉴·진입·화면 접근 정책
    sheetSync.ts              # 구글 시트 → Firebase 동기화 로직 (장결자 감지 포함)
__tests__/                   # Vitest 단위 테스트
  calcStats.test.ts
  dates.test.ts
vitest.config.ts
database.rules.json          # Firebase RTDB 보안 규칙 (운영 앱 2개의 단일 Rules 원천)
```

### 라우팅 vs. 탭 구조

Next.js App Router 라우트(`/dashboard`, `/attendance`, `/manage`, `/stats`, `/overall`, `/admin`)는 해당 화면 컴포넌트를 렌더링하는 래퍼다. `AppShell`은 일반 관리자에게 `AdminWorkspace`를, 교사와 공용 반 선택 사용자에게 `TopBar`·`TabNav` 셸을 보여 준다. 공용 계정으로 실제 반을 선택한 뒤에는 기존 Firebase 원장 구독과 출석 저장을 사용한다.

```
layout.tsx
  └── AppProvider (전역 상태 — useReducer)
        └── AppShell (인증 게이트, 역할별 셸, Toast, UpdateBanner)
              └── AdminWorkspace 또는 교사·데모의 TopBar / TabNav 셸
              └── FirebaseDataLoader (onValue 구독 담당, 렌더링 없음)
              └── DataLoadGate (classes·attendance·events 준비 확인)
                    └── [page] → AdminDashboard / AttendanceTab / ManageTab / StatTab / OverallTab / AdminTab
```

`OverallTab`은 오늘 확인할 목양·출석 업무만 보여 준다. 전체 명단은 `ManageWorkspace`, 반별 출석 현황과 연간 추이는 `AttendanceManagement`, 특이사항·심방 요청은 `PastoralReport`의 목양 관리로 이동한다. 이전 `/overall`과 `/stats` 경로는 각각 오늘 업무와 출석 관리 메뉴 활성 상태로 해석해 북마크를 보존한다.

### 관리자 작업 공간과 주간 현황

- `src/lib/adminNavigation.ts`의 `canUseAdminWorkspace(role, isDemo)`는 **일반 관리자 계정만** 관리자 셸에 진입시킨다. `/dashboard`·`/overall`·`/admin`은 교사·공용 데모에게 열지 않는다. 일반 관리자의 인증 세션 첫 기본 진입은 `/dashboard`로 이동하며, 이미 선택한 작업과 `/attendance?view=check&week=…` 직접 링크는 `createAdminEntryTracker()`가 보존한다. `/admin`은 기존 계정·행사 설정 화면이고 새 대시보드 주소는 `/dashboard`다.
- `AdminWorkspace`는 `오늘 업무`·`목양 관리`·`출석 관리`·`학생·반 관리`·`파일화`·`운영 설정`의 여섯 업무 메뉴와 조회 연도·연결 상태·로그아웃을 제공한다. 전역 부서·학년 필터는 제거하고, 해당 작업 화면 안에서만 필요한 필터를 제공한다. `DataLoadGate`의 원장 준비 조건과 오류 재시도는 두 셸에서 동일하게 유지한다.
- `AdminDashboard`의 출석 현황은 기존 `classes/{year}`·`attendance/{year}`·`events/{year}` 구독 결과로 계산한다. `오늘 확인할 일`의 열린 심방 요청 수만 기존 `suggestions/{year}`를 읽으며 새 경로를 만들지 않는다. `buildAdminDashboard()`의 기본 날짜는 최근 KST 경과 정상 주일이며, 과거 연도는 마지막 정상 주일, 미래 연도는 첫 정상 주일이다. 행사 주일은 제외하고 반·교사·학생 검색은 해당 반의 전체 현황을 반환한다.
- 첫 화면은 선택 주일의 출석 지표와 조회 연도의 현재 미처리 심방 요청을 별도 범위로 표시한다. 학생별 링크는 `/pastoral?view=absence&student=…` 또는 `/pastoral?view=visits&request=…`로 해당 상세·요청을 직접 연다. 조회 시 대상이 사라졌으면 목록과 안내를 유지한다.
- **출석 통계와 입력 업무는 분모가 다르다.** `studentCount`·`recorded`·`present`·`attendanceRate`는 기존 전체 현황처럼 장결자를 포함하며 출석률은 `O / (O + X)`다. 이전 `T`는 `O`로 먼저 정규화한다. 입력률·미입력 인원·완료 상태는 실제 출석 체크 대상인 일반 학생만 사용한다(`inputStudentCount`, `inputRecorded`). 일반 20명 전원 입력·장결 1명 미기록은 입력 완료다. 전원 장결 반은 `no-targets`, 빈 반은 `no-students`, 조회할 정상 주일이 없으면 `no-week`로 구분하고 입력 대기 반에 넣지 않는다.
- 첫 화면의 출석률 옆에는 분모인 입력된 O·X 기록 수를 명시하고, 일반 학생의 입력 완료 인원은 별도로 적는다. 수치만으로 전체 학생 기준 출석률이나 미입력을 결석으로 읽게 하지 않는다.
- 대시보드에서 반을 열면 부서·학년·반·학기를 선택한 뒤 `/attendance?view=check&week={주일 키}`로 이동한다. `buildAttendanceEntry()`는 관리자의 해당 연도 정상 주일 전체와 교사·데모의 최근 4회 목록을 분리한다. URL 날짜는 허용 목록 안에서만 적용하고 행사·잘못된 키는 기본 날짜로 복구한다. 콤보의 유효한 수동 선택이 URL보다 우선하며, 출석 페이지의 `Suspense`는 `useSearchParams`를 사용하는 정적 export에 필요하다.
- `AttendanceManagement`의 기본 화면은 주차별 반 입력률과 출석률을 분리해 보여 주는 `ClassAttendanceOverview`다. `ManageWorkspace`의 기본 화면은 전체 학생 검색·필터·내보내기·편집·이동을 제공하는 `StudentDirectory`다. 학생 이동은 기존 잠금·충돌 방지·원본 보존 로직을 그대로 사용하고, `MoveStudentModal`에서 현재 소속과 목적지 및 보존 항목을 확인한 뒤 실행한다.
- `ClassAttendanceOverview`는 전체 반을 기본으로 표시하고 `확인 필요`·`완료` 필터를 유지한다. `StudentDirectory`는 PC에서 상세 표, 모바일에서 간편 목록을 기본으로 하며, 같은 필터 결과를 반별 이름으로 묶는 `한눈에` 보기를 추가한다. 사용자가 바꾼 보기는 로컬 저장소에서 복원한다. 개인 정보나 명단 데이터는 보기 설정에 저장하지 않는다.
- 공용 반 선택은 부서·학년·반 선택과 교사·관리자 로그인 버튼을 유지한다. Firebase 자동 로그인 후 실제 원장을 읽으며 화면 제한을 Firebase Rules의 보안 경계로 설명하지 않는다.

### 공유 컴포넌트

- **2026-10-16 UX 후속 보완**: 교사 학생 정보의 학생·보호자 연락처는 44px 전화 링크로 제공한다. 특이사항은 서버 저장 확인 성공 때만 본문 없는 마지막 접수 메타데이터를 로그인 세션 메모리에 보관하며 계정·역할·연도 전환에 비운다. 실패·결과 불명인 새 초안과 이전 접수 기록을 혼동하지 않도록 구분하고 O/X 재선택 동작은 유지한다.
- 관리자 목양·명단·운영 설정의 비민감 탭·필터·학생 선택은 `useAdminViewState`가 UID·연도별 sessionStorage에서 복원하고 명시적 URL 직접 링크를 우선한다. 연락처가 포함될 수 있는 검색어는 메모리에만 두어 메뉴 왕복에서 복원하고 새로고침에는 남기지 않는다. 로그아웃·다른 UID 진입 때 기존 상태를 비운다. 모바일 관리자는 파일화를 포함한 여섯 업무 메뉴가 두 줄에 모두 보인다.
- 출석 제외 일정은 선택 연도의 네이티브 날짜 입력과 `attendanceEventDate`의 실제 날짜·일요일 검증을 함께 사용한다. 정상 주일만 기존 `events/{year}/{key}`의 월·일 문자열 형태로 저장하며 적용 미리보기·실패 초안·중복 제출 방지·세션/원장 준비 가드를 유지한다.
- `StudentDirectory` 상세 표는 담임 교사 대신 기존 학생 `addr` 주소와 조회 연도 전체 출석률을 표시한다. 다른 화면의 학기 선택과 무관하며 행사·미입력은 분모에서 제외하고 기록이 없으면 `—`로 구분한다. 출석부 Excel은 선택한 학기의 `출석/주차`·`출석률`·`등급`을 함께 내보내며 기존 `calcStats` 기준과 A≥90/B≥80/C≥70/D 등급을 유지한다.
- `StudentDirectory` 명단 Excel·CSV는 현재 검색·필터 결과를 내보내며 기존 상태(일반·장결) 열 대신 조회 연도 전체 `출석률`(예: `88%`)·`등급`을 제공한다. `calcStats`의 행사·미입력 제외와 이전 T→O 정규화를 재사용하고, 장결 학생도 조회 결과에 있으면 실제 기록으로 계산한다. 기록이 없으면 두 값 모두 `—`이며, 다른 화면의 학기 선택으로 내보내기 기간을 바꾸지 않는다.
- 명단 간편 상세·상세 표·Excel·CSV는 주소·생년월일·연간 출석률·등급을 공유한다. 다운로드는 기존 앞 8개 열 뒤에 주소·생년월일·출석률·등급을 추가한다.
- `HistoryModal`은 `studentConnection`으로 영구 `personId`를 우선하고, 이전 자료는 이름+생년월일 또는 학생 전화번호가 확실할 때만 연결한다. 반/연도 SID만으로 같은 사람이라고 판단하지 않는다. 중복 식별자·옛 내부 ID 충돌은 확인 대상으로 남긴다. 현재 기록은 실시간 상태, 과거 기록은 해당 연도 행사와 `attendanceHistoryStats`/`calcStats`로 계산한다. 조회 오류·연결 불확실·무기록·미래 연도를 구분하고 15초 시간 제한·명시 재시도를 제공한다.
- 교사 특이사항·심방 요청 초안은 `useTeacherDraft`로 연도/반/종류별 로그인 세션 메모리에 보관한다. 화면 전환·실패 시 보존하고 새로고침 전 경고한다. 로그아웃/계정 변경 시 폐기하며 브라우저 저장소에 상담 내용을 남기지 않는다. 저장 중 재진입 중복을 차단하고 성공 시 제출한 초안만 지운다.
- 새 심방 요청의 선택적 `studentPersonId`로 이동 후 현재 학생·연락처·이력을 연결한다. 옛 요청은 연도 전체에서 SID+이름이 유일할 때만 연결한다. 조회 필터는 연결된 현재 소속을 사용하지만 처리 상태 변경은 요청 당시 원본 경로에 기록한다. 연결 불확실한 요청에 다른 학생 연락처를 붙이지 않는다.

- **`ClassTabBar`**: 반 선택 UI. `role="tablist"` + `role="tab"` + `aria-selected` 적용. `AttendanceTab`, `ManageTab`, `StatTab`에서 공유한다.

### 공유 유틸리티

- **`src/utils/export.ts`**: `downloadCSV()`, `downloadXLSX()` (xlsx 라이브러리 dynamic import), `openPrintWindow()` — `StatTab`과 `StudentListSection`에서 사용.
- **`src/utils/chartSetup.ts`**: `getChart()` — Chart.js의 동시 로딩과 등록 결과를 공유하고, 실패한 Promise는 비워 다음 요청에서 다시 시도한다. `createChartLoader()`의 반환 함수는 effect cleanup에 연결해 화면 해제 뒤 성공·실패 전달을 막는다. `StatTab`과 `OverallDashboard`는 `src/hooks/useChartJs.ts`와 `ChartLoadState`로 로딩·오류·명시 재시도를 공유하며, 차트 로딩 실패 중에도 원장으로 계산한 표는 사용할 수 있다.
- **`OverallDashboard` 차트 수명**: 네 차트는 각각 자신의 입력에 의존하는 effect에서 생성·해제한다. 주차별 학년 차트의 부서 필터와 학년별 월간 출석률 차트의 부서 필터를 바꿀 때 해당 차트만 재생성한다. 반별 테이블 필터를 차트 effect에 연결하지 않는다. 출석 분모·장결 포함 기준은 기존 계산을 유지한다.

### 전역 상태 (`src/store/AppContext.tsx`)

`useReducer` 기반의 단일 Context. **모달 open/close 상태도 모두 여기서 관리**한다. 컴포넌트에서 직접 `useState`로 모달을 열지 않고 `dispatch({ type: 'OPEN_*_MODAL' })` 패턴을 사용한다.

주요 셀렉터 함수 (같은 파일에서 export):
- `isDataReady(state)` → 역할이 있고 `classes`·`attendance`·`events`가 모두 성공 응답을 받았으며 오류가 없는지 판정
- `useClassKey(state)` → 현재 선택된 반의 키 (`"1-2-3"`)
- `useClassKeys(state)` → 현재 부/학년의 반 키 목록 (교사 계정이면 본인 반만)
- `useCurrentStudents(state)` → 현재 반 학생 배열
- `calcStats(state, ck, sid)` → 한 학생의 출석 통계

**원장 세대와 편집 게이트**: 계정 역할·조회 연도 변경과 `RETRY_DATA_LOAD`는 `resetData()`를 통해 `dataRevision`을 증가시키고 이전 명단·출석·커스텀 행사·계정 목록·모달 편집 대상을 함께 비운다. 구독의 성공·오류 action 및 `AdminTab`의 `SET_ALL_USER_ROLES`는 요청 시점 revision을 전달하고, reducer가 현재 세대와 다른 응답을 거부한다. 연도 전환 시 행사 맵은 새 연도의 공휴일과 빈 커스텀 행사로 다시 계산해 이전 연도 행사 제외 조건을 남기지 않는다.

`DataLoadGate`는 세 원장의 첫 성공 응답 전이나 어느 하나의 오류가 남아 있을 때 페이지 내용을 열지 않는다. 성공한 빈 원장은 정상 응답이며, 실패를 빈 데이터의 성공으로 바꾸지 않는다. 실패한 구독은 같은 세대의 후속 콜백도 거부하고 화면의 `다시 불러오기`로 새 세대에서 구독한다. 구독 컴포넌트와 상단의 연결 상태·로그아웃·연도 선택은 게이트 밖에 유지한다. 이 처리는 클라이언트 상태만 비우며 운영 DB를 삭제하거나 Rules 권한을 바꾸지 않는다.

### Firebase 데이터 구조

**클래스 키 (ck)**: `"{part}-{grade}-{class}"` (예: `"1-2-3"` = 1부 2학년 3반)

**학생 ID (sid)**:
- 일괄 임포트된 학생: `S{grade}{class}_{num:02d}` (예: `S23_01`, `S311_01`)
- 앱에서 추가된 학생: `s_${Date.now()}`

`personId`는 연도별 sid와 별개인 영구 인물 식별자다. 기존 sid·`pid`·출석 경로는 원칙적으로 유지하되, 2026-09-12 승인된 수동 이동의 목적지 충돌 SID 분리는 아래 이동 패턴을 따른다. 학생 추가·명단 교체·시트 동기화·진급·이동·편집에서 `person_student_*` 값을 보존한다. 다른 연도 학생은 정규화 이름·생년월일·같은 부서·정상 진급선(`학년 차이 === 연도 차이`)이 일치하고 각 연도 후보가 한 명뿐일 때 과거 ID를 재사용한다. 연락처 변경·누락은 허용하지만 같은 연도 다른 ID와 보호자 연락처 단독 일치는 분리한다. 교사·스탭 명단은 각각 `person_teacher_*`, `person_staff_*` namespace를 사용한다.

**출석 셀 키**: `evKey(mi, di)` = `"{monthIndex}-{sundayIndex}"` (예: `"0-0"` = 1월 첫 번째 주일, `"4-1"` = 5월 두 번째 주일). `mi`는 0부터 시작하는 월 인덱스, `di`는 해당 월의 주일 순번.

**출석 값 (AttValue)**: `"O"` (출석) / `"X"` (결석) / `""` (미입력). 이전 저장값 `"T"`는 읽기·이관 시 `"O"`로 정규화한다.

**Firebase DB 경로**:
```
classes/{year}/{ck}/
  teacher          string
  teacherPhoto     string
  students/{sid}/  { id, personId?, num, name, birth, phone, pphone, school, addr, photo, jang? }
                   # jang: true = 장결자(장기결석) — 구글 시트 동기화 시 자동 표시(아래 참조)
  adminChanges/{changeId}/ { changedAt, classKey, teacher, studentName, action, changeSummary, result, actor }

attendance/{year}/{ck}/{sid}/{cellKey}  → "O" | "X"  # 이전 "T"는 "O"로 정규화

events/{year}/{key}/   { month, day, label }   (관리자 등록 커스텀 이벤트)

userRoles/{emailKey}/  { role, part, grade, class, name, email }
  emailKey = email.replace('.', '__dot__').replace('@', '__at__')

trash/{year}/students/{backupKey} (학생 사본; 본문 id·ck 유지, 기존 sid 키도 호환)
trash/{year}/classes/{backupKey}  (반 사본; 본문 ck 유지, 기존 ck_ 키도 호환)

suggestions/{year}/{ck}/       (교사 특이사항·심방 요청. 기존 kind 없음은 특이사항, 심방은 kind=visit·studentId·status)
teacherData/{year}/{part}/     (교사 명단)
teacherSpecial/{year}/{part}/  (부장/회계/행정)
teacherExtra/{year}/{part}/{ck}/  (담임 추가정보)
```

### 날짜/출석 키 계산 (`src/utils/dates.ts`)

- `getSundaysForYear(year)` → 연도의 모든 주일을 월별로 반환 (`MonthEntry[]`)
- `buildHolidayRanges(windowYears)` → 설날/추석 연휴 범위 (2024–2030 하드코딩)
- `buildEvents(...)` → 연휴 + 커스텀 이벤트를 합쳐 `EventsMap` 반환
- `evKey(mi, di)` → `"${mi}-${di}"` 형식 셀 키
- 이벤트 맵에 키가 있는 주일은 출석 통계 계산에서 제외됨

### CSS

CSS 모듈은 사용하지 않는다. 기존 공통 스타일은 `src/app/globals.css`에 있고, 관리자 전용 스타일은 `src/components/admin/admin-workspace.css`·`admin-dashboard.css`에서 `.admin-workspace`·`.admin-dashboard` 범위로 적용한다. 교사·데모의 기존 셸 스타일을 관리자 재설계로 덮어쓰지 않는다. `:root`에 CSS 변수 정의:
- 색상: `--primary` (`#9B8DD4` 보라), `--green`, `--red`, `--amber` 및 각각의 `-bg`, `-text` 변형
- 레이아웃: `--radius` (`10px`), `--radius-lg` (`16px`), `--shadow`, `--shadow-lg`
- 모달: `.modal-overlay` + `.modal-sheet` (바텀 시트), `.modal-overlay.center-modal` (중앙 다이얼로그)

컴포넌트 내 인라인 스타일에서 `var(--primary)` 등 CSS 변수를 직접 참조하는 패턴이 많다.

### 모달 패턴

대부분의 모달은 `.modal-overlay` + `.modal-sheet` 구조(하단 바텀 시트)다.

**접근성**: 모든 모달 컴포넌트에 `role="dialog"`, `aria-modal="true"`, ESC 키 닫기 핸들러가 적용되어 있다. 새 모달을 만들 때 이 패턴을 반드시 따른다:
```tsx
// 표준 모달 접근성 패턴
<div className="modal-overlay" role="dialog" aria-modal="true">
  {/* ESC 핸들러 */}
  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, []);
</div>
```

적용된 모달: `StudentModal`, `HistoryModal`, `AttModal`, `AddClassModal`, `MoveStudentModal`, `TeacherModal`, `TrashModal`, `RosterModal`, `TeacherManagement` 내부 모달.

**중요 예외 — `HistoryModal`**: iOS Safari에서 `.content-area`의 `-webkit-overflow-scrolling: touch`가 stacking context를 만들어 `position: fixed` 모달이 TabNav 뒤로 갇히는 문제가 있다. 이 모달만 `createPortal(..., document.body)`로 `document.body`에 직접 렌더링한다. 같은 문제가 다른 모달에서 발생하면 동일하게 해결한다.

바텀 시트 드래그 닫기는 native `addEventListener`를 사용한다 — React 합성 이벤트의 `onTouchMove`는 passive라 `preventDefault()` 불가. `dismiss` 콜백은 `useCallback(fn, [])` (빈 deps)로 고정하고, `onClose` prop은 ref(`onCloseRef`)에 보관해 Firebase 실시간 업데이트로 인한 리렌더링 시에도 리스너가 교체되지 않도록 한다.

### 인증 및 권한

- `admin`: 모든 반 읽기/쓰기, 학생/반 추가·삭제, 계정 관리, 이벤트 등록, 진급 처리
- `teacher`: 본인 반(`part-grade-class`) 명단 조회, 출석 수정, 특이사항·심방 요청 작성. 학생·반 관리 UI는 관리자 전용

**관리자 권한 노드는 두 개다 (2026-08-06 분리).** `userRoles.role`은 화면 UI용이고, 실제 DB 권한은 아래 노드가 결정한다.

| 노드 | 부여 대상 | 이 앱 | 고등부 사역 플랫폼 |
|---|---|---|---|
| `admins/{uid}` | 플랫폼 통합관리자 | 전권 | 전권 + 역할 배정 + 민감정보 |
| `attendanceAdmins/{uid}` | 출석부 전용 관리자 | 전권 | **접근 불가** |

출석부만 맡는 계정에는 반드시 `attendanceAdmins`를 준다. `admins`를 주면 학기·수련회·이가드 전권과 역할 배정 권한까지 함께 간다. 두 노드 모두 **앱에서 스스로 부여할 수 없다**(기존 관리자만 쓰기 가능) — 최초 1건은 Firebase Console에서 넣고, 이후에는 기존 관리자가 추가한다. `loadUserRole`은 부여 시도를 하지 않고 보유 여부만 확인해 안내한다.

교사 권한의 단일 원천은 이메일이 일치하는 `userRoles/{emailKey}`다. Rules가 `auth.token.email`로 키를 만들고 저장된 `email`·`role=teacher`·`part-grade-class`를 함께 검사한다. `teacherClasses/{uid}`는 관리자만 쓰는 레거시 매핑이며 권한 판정과 로그인에 사용하지 않는다.

`AppShell`은 인증 변경 직후 이전 역할을 비우고, 역할 조회의 성공·실패가 현재 요청 번호와 실제 `auth.currentUser` UID에 해당하는지 검사한다. `loadUserRole()`의 `isCurrent` 검사를 제거하거나 로그인 버튼의 성공 콜백만으로 앱을 열지 않는다. 로그인 성공 뒤 화면 진입은 이 인증·역할 판정의 완료를 따른다. `useAuth`의 비동기 인증 처리에도 같은 오래된 응답 차단을 유지한다.

**읽기 권한도 본인 반으로 제한됨**: `classes`/`attendance`의 `.read`는 admin·retreatAdmins·iguardMembers·attendanceAdmins에 전체 범위를 주고, 교사는 위 `userRoles` 계약으로 파생한 본인 반만 허용한다. `useFirebaseData.ts`도 교사 로그인 시 `classes/{year}/{ck}`와 같은 반 출석만 구독하며 `loadUserRole`은 DB 쓰기 없이 화면 선택을 맞춘다. 교사 출석 쓰기는 본인 반 명단에 실제로 존재하는 학생 한 명에 한정하고 학생 이동 잠금 중에는 거부한다.

### 공용 반 선택 (`src/lib/demo.ts`, `DemoClassPicker.tsx`)

`NEXT_PUBLIC_DEMO_MODE=1`이면 비인증 방문자는 공용 Firebase Auth 계정으로 자동 접속한 뒤 현재 연도의 `classes/{year}`에서 실제 반 목록을 고른다. 반을 선택하면 그 반의 교사 역할과 기존 원장 구독·출석 저장 경로를 사용한다. 이 임시 흐름은 2026-09-27 사용자 요청으로 복원한 것이며, 반 선택 UI는 접근 통제가 아니다. `NEXT_PUBLIC_DEMO_EMAIL`·`NEXT_PUBLIC_DEMO_PASSWORD`는 클라이언트 빌드에 포함되므로 값을 로그·문서·커밋에 남기지 않는다.

- 최근 선택은 `demoLastSelection`에 저장하되 현재 연도 반 목록에 있는 키일 때만 보여 주며 실제 담임 이름은 현재 원장의 값을 쓴다. 이전 `demoSelection`은 자동 진입에 사용하지 않는다.
- `교사·관리자 로그인` 버튼은 공용 계정을 로그아웃하고 개인 Firebase 로그인 화면을 연다. 역할 조회가 일시적으로 실패하면 로그인 세션을 유지한 채 재시도와 명시적인 다른 계정 로그인을 안내하고, 등록된 역할이 없는 경우에만 자동 로그아웃한다.
- 공용 Auth 계정·`attendanceAdmins/{uid}` 복원은 코드 배포와 별도 운영 작업이다. 정확한 대상 확인과 백업·사후 검증 없이 코드만으로 실제 명단 연결을 완료했다고 보고하지 않는다.

### 로그인 만료를 DB 유실로 오인하지 않게 하기 (2026-09-27 이전 수정 이력)
- 아래의 가상 체험 진입 정책은 이후 공용 반 선택 복원으로 대체됐다. 역할 조회 실패와 미등록 계정을 구분하는 처리는 유지한다.
- **접근법**: `AppShell.tsx`의 Auth 분기와 `DemoAttendance.tsx`의 가상 8명 렌더를 대조 → 비로그인 기본은 실제 로그인, 가상 체험은 명시 버튼으로만 진입 → `loadUserRole()`의 미등록과 조회 예외를 분리해 후자는 세션을 보존하고 재시도·명시 로그아웃을 표시 → 저장된 `demoSelection`이 있어도 자동 데모 진입하지 않는 렌더 테스트를 둔다.
- **판단 질문**: `NEXT_PUBLIC_DEMO_MODE`를 끄거나 실제 데이터를 데모에 연결하지 않았다. 전자는 공개 체험 기능을 없애고, 후자는 비인증 화면에 운영 학생 정보를 노출한다. 스크린샷의 가상 명단만으로 운영 DB 유실을 단정하지 않는다.
- **재사용 규칙**: 로그인 뒤 자료가 사라져 보이면 먼저 `실계정 인증 → 역할 조회 → 원장 구독`과 `비로그인 가상 화면`을 구분하고, 일시적 조회 실패는 무권한과 다르게 취급한다.

### 공용 출석 연결 복구: 화면·Auth·Rules를 분리해 대조하기 (2026-09-27)
- **접근법**: 운영 `classes/{year}`·`attendance/{year}` 건수를 읽기 전용으로 확인 → 공개 화면의 `AppShell` 인증 분기와 빌드 설정을 대조 → 퇴역 공용 UID의 Auth 비활성·`attendanceAdmins/{uid}` 부재를 확인 → 실제 반 목록·교사 저장 흐름을 코드와 테스트로 복원 → 정확한 권한 경로와 Auth 상태만 사전 스냅샷 후 되돌려 재조회한다.
- **판단 질문**: 명단 원장을 다시 만들거나 Rules를 완화하지 않았다. 원장은 남아 있었고 회귀 원인은 가상 화면 전환 및 공용 계정 철회였으므로, 원장 수정은 기존 학생 정보를 불필요하게 위험에 노출한다.
- **재사용 규칙**: 학생이 사라져 보이면 DB 유실로 단정하지 말고 운영 원장 존재 → Auth 활성 상태 → 해당 UID의 Rules 권한 → 화면의 구독 경로 순서로 분리해 확인한다. 공용 계정 반 선택은 UI일 뿐 접근 통제가 아니며 개인 로그인 전환은 Auth `null` 이벤트까지 시험한다.

### 교사 출석 입력·장결 분리 (`AttendanceTab.tsx`)

- 출석 체크 화면은 행사·휴일을 제외한 오늘까지의 최근 정상 주일 4회를 제공한다. 주일 당일에는 그 날짜가 첫 기본 선택이 되고, 교사는 나머지 최근 주일을 골라 수정할 수 있다. 관리자는 기존처럼 전체 정상 주일을 수정할 수 있다.
- 저장은 기존 단일 경로 `attendance/{year}/{ck}/{sid}/{weekKey}`만 쓴다. 저장 중·실패·재시도 안내는 유지하고 성공 안내는 2초 뒤 자동으로 닫아 모바일 명단을 가리지 않는다. 새 큐 노드나 일괄 쓰기를 만들지 않는다.
- `jang === true` 학생은 일반 출석 체크·통계·내보내기에서 제외하고 별도 접이식 명단으로 보여 준다. 장결 판정은 학생 ID가 아니라 `jang` 필드만 사용한다.

### 통계 임시 노출 플래그 — 정식 버전에서 되돌린다

- 교사 테스트 기간에는 `src/lib/releaseFlags.ts`의 `SHOW_ATTENDANCE_RISK_SECTIONS = false`로 통계 탭의 `출석 등급 분포`와 `주의 학생` 영역을 숨긴다.
- 정식 버전 출시 시 이 값을 `true`로 바꾸고 재배포하면 두 영역이 기존 계산 로직과 함께 다시 표시된다.
- Firebase Hosting predeploy는 빌드가 끝난 뒤 `out/sw.js`에 밀리초 단위 고유 캐시 버전을 넣는다. 날짜 단위 버전으로 되돌리면 같은 날 재배포한 화면이 기존 서비스워커 캐시에 남는다.
- 닫기 전 Hosting은 `cleanUrls: true`로 `/stats` 같은 경로를 해당 HTML에 직접 연결하고, 관리자 업무 경로(`/dashboard`·`/pastoral`·`/attendance`·`/manage`·`/admin` 등)와 HTML·Next 라우트 `*.txt`는 `no-cache`로 제공한다. 이 설정이 없으면 rewrite된 루트 문서나 한 시간 캐시된 이전 페이지 청크가 계속 보일 수 있다.

### Firebase 보안 규칙 (`database.rules.json`)

> **이 파일이 Firebase 프로젝트 `woori-high`의 유일한 배포용 보안 규칙 원천이다.**
> `firebase deploy --only database`는 반드시 이 프로젝트(학생 앱)에서만 실행한다.
> 저장소 전체에서 `database.rules.json`과 `firebase.json`은 이 앱에만 있다 — 다른 앱에는 rules 파일 자체가 없다(2026-08-28 실측). 옛 행정·이가드 앱의 `DO_NOT_DEPLOY.*` 보관 파일은 2026-08 통합 때 그 앱들과 함께 사라졌다.

주요 규칙 특이사항:
- `admins` 노드: bootstrap 조건 제거됨 — 최초 admin은 Firebase Console에서 직접 추가해야 함
- `teacherExtra` 교사 쓰기는 이메일이 일치하는 `userRoles`의 부·학년·반을 `${part}_${grade}_${class}` 형태로 조합해 경로와 비교한다. `teacherClasses` 문자열 치환 방식으로 되돌리지 않는다.
- `staff_*` 규칙은 2026-08-12 제거했다 — 교사·스탭 앱을 함께 없앴고 데이터도 0건이었다. 루트에 기본 규칙이 없어 이 경로들은 전면 거부 상태다(`teacherStaff`는 별개 노드이니 혼동 금지).
- `attendanceAdmins`: 출석부 전용 관리자. 학생 앱 노드(`classes`·`attendance`·`events`·`teacher*`·`config`·`trash`·`suggestions`·`userRoles`·`teacherClasses`)에만 포함하고, 플랫폼 노드(`retreats*`·`iguard*`·`semesters*`)와 `admins`에는 **절대 넣지 않는다**.
- `classes`/`attendance`: read 규칙이 관리자(admin·attendanceAdmins·retreatAdmins·iguardMembers) 전체 + 교사는 이메일 일치 `userRoles`에서 파생한 본인 반만 허용한다. 행정·이가드 모듈이 비통합관리자 계정으로 전체 `classes`를 읽으므로 `retreatAdmins`/`iguardMembers` 허용을 제거하지 않는다.
- `config`: 상위 `.write`를 두지 않는다. `sheetSync`와 `studentMoveLocks/{year}`만 관리자에게 열고, 불변 `studentMoveCommits`는 본인 UID의 사전 양쪽 pending lock이 정확히 일치할 때 한 번만 `true`로 만들 수 있다.
- `semesters`: read는 `admins`·`retreatAdmins`·`iguardMembers`(2026-08-08 추가 — 고등부 사역 플랫폼의 "스탭=학기 조회만" 역할), **write는 `admins`·`retreatAdmins`만**. 연락처·지원 동기가 있는 `semestersPrivate`는 read/write 모두 행정 전용으로 유지한다 — 학기 쪽 새 민감 필드는 반드시 `semestersPrivate` 아래에 둔다.

### 학생 데이터 쓰기 패턴 — 단일 경로만 수정 (전체 덮어쓰기 금지)

#### 충돌 학생 ID 분리와 재접속 결과 확인 (2026-09-12)
- **접근법**: `MoveStudentModal.tsx`에서 명단·출석 충돌 학생에만 새 push key를 선택한다 → 양쪽 반 잠금 안에서 원본 동일인·빈 목적지·중복 personId를 재검사한다 → `studentMove.ts`에서 목적지 출석 병합을 거부하고 학생·출석·이력·commit을 함께 저장한다 → 목적지 ID를 인코딩한 작업 키로 응답 유실·재접속을 확인한다.
- **판단 질문**: 부서 없는 시트 SID가 같아도 같은 학생이 아니다. 명단이 없어도 출석이 남은 슬롯은 재사용하지 않는다. Rules 필드는 변경하지 않으며 구버전 작업 복구를 유지한다. 영구 ID 없는 충돌 학생은 자동 이동하지 않는다. 과거 피해 복구·구버전 쓰기·같은 UID의 직접 쓰기 차단은 별도 경계다.
- **재사용 규칙**: `studentMove*.test.ts`와 `e2e/student-move.browser.spec.mjs`에서 기존 명단·출석 불변, 새 ID 이관, 단발 요청·응답 유실을 검사한다. 통합 앱의 과거 신청 키를 바꾸지 말고 personId로 현재 원장을 확인한다.

#### 학생 이동의 서버 확인과 SDK 캐시 분리 (2026-10-21)
- **접근법**: CI 응답 유실 trace에서 PATCH 200·불변 commit=true와 늦은 명단 구독 순서를 확인 → `MoveStudentModal.tsx`의 만료 잠금 증거 3건·잠금 후 원장 4건·응답 유실 증거 3건을 `studentMoveRequest.ts`의 인증된 `readStudentMoveValue`로 조회 → 각 경로 키 인코딩·`cache: no-store`·15초 제한·현재 계정/연도/revision 확인 적용 → WebSocket 명단·출석 구독만 지연한 실제 PC·모바일 회귀로 서버 성공 확정과 기존 학생·출석 보존을 확인한다.
- **판단 질문**: SDK `get()`은 활성 구독의 오래된 캐시를 즉시 반환할 수 있어 안전 판정용 서버 최신 조회로 쓰지 않는다. commit 표식만으로 성공을 확정하지 않고 원본 없음·목적지 동일인 확인을 유지한다. 조회 실패를 null/부재로 바꾸거나 PATCH를 자동 재전송하지 않으며 기존 잠금 트랜잭션·원자 payload·Rules·인물 키는 변경하지 않는다. 늦은 응답의 UI 이동·닫기·안내도 현재 세대에서만 실행한다.
- **재사용 규칙**: 저장 응답 유실 복구는 서버 증거와 실시간 화면 캐시를 분리하고, 네트워크 실패를 데이터 없음으로 취급하지 않는다. 테스트 시간 증가 대신 구독 지연을 고정해 실제 파일/원장 값·요청 횟수를 검증한다.

#### 학생 이동의 원대상·오프라인 대기·화면 수명 보호 (2026-10-21)
- **접근법**: `MoveStudentModal.tsx`가 열린 학생·연도·revision·인증 사용자를 고정한다 → `mergeStudentEdit`로 화면/서버 동일인을 다시 대조한다 → `studentMoveLockRequest.ts`에서 인증 ETag GET/If-Match PUT·412 최대 3회·전체 15초 제한으로 잠금만 갱신한다 → 토큰·종료 예약/취소를 `studentMoveStep.ts`로 제한하고 해제된 화면의 후속 PATCH/UI를 막는다 → 렌더 회귀와 실제 Auth/RTDB의 PC·모바일 응답 유실·412 경합·원장 보존을 확인한다.
- **판단 질문**: SDK Promise에 타이머만 붙이면 지연 쓰기 큐는 남으므로 이동의 잠금 요청만 REST로 바꾸고 공용 `db.ts`는 건드리지 않았다. REST abort도 서버 반영 취소가 아니므로 불명확한 PATCH는 재전송하지 않는다. 늦은 준비 선점은 서버 시각 10분·세 증거·exact dual lock 조건으로 복구한다. 예약 취소는 연도 부모가 아닌 작업 leaf 두 개만 대상으로 해 이전 작업의 늦은 취소가 새 작업을 침범하지 못하게 한다.
- **재사용 규칙**: 제한시간과 화면 해제는 서버 작업의 실패 증거가 아니다. 원대상 고정·전송 직전 수명 확인·불명확한 결과 보존·조건부 자기 잠금 정리를 함께 검증한다.

실시간 트리 저장소(이관 전 Firebase SDK, 지금은 `@/lib/rtdb`)와 초기화 객체는 `src/lib/db.ts`에서만 노출한다. 컴포넌트와 데이터 훅은 `@/lib/rtdb`·`firebase/database` 또는 `src/lib/firebase/client.ts`의 `db`를 직접 import하지 않고 `@/lib/db`를 사용한다. 인증의 `auth`만 `src/lib/firebase/client.ts`에서 직접 가져올 수 있다. REST 단발 저장은 `@/lib/rtdbRest`만 쓴다.

학생 단건 편집·삭제는 `managementSave.ts`에서 최신 반 ETag를 대조한 조건부 반 PUT으로 대상 학생·감사를 함께 갱신하며 다른 학생과 출석을 보존한다. 삭제는 사본을 먼저 확정한다. 이동은 원본·목적지 반의 `config/studentMoveLocks/{year}/{classKey}/{ownerUid}/{operationId}` leaf 두 개를 연도 트랜잭션으로 함께 선점한다. 연결 종료 시 두 leaf만 지우는 단일 예약을 선점 전과 직후에 등록한 다음 원본 학생·목적지 반·양쪽 출석을 다시 읽는다. 충돌 학생은 사전에 새 목적지 SID를 선택하고, 잠금 안에서 선택한 SID의 명단·출석이 비었는지 재검사한다. 다른 학생의 출석과 병합하지 않는다. 서버 보정 시각으로 두 잠금을 `pending` 전환하고 종료 예약 취소와 pending 소유권 재확인을 마친 뒤, Firebase SDK 재연결 쓰기 큐가 없는 루트 REST PATCH를 30초 제한으로 정확히 한 번만 보낸다. 이 payload에는 학생·출석·감사기록·두 잠금 해제와 `config/studentMoveCommits/{year}/{fromCk}/{toCk}/{sid}/{ownerUid}/{operationId}: true`를 함께 넣는다. commit marker는 오래된 요청이 잠금 정리 후 늦게 도착해 재실행되는 것을 Rules에서 거절하기 위한 불변 기록이므로 자동 삭제하지 않는다:
```typescript
// ✅ 올바른 방법 — 단일 학생 경로만 갱신
await update(ref(db), { [`classes/${year}/${ck}/students/${id}`]: newStudent });

// ❌ 금지 — 반 전체를 덮어씀, 동시 편집 시 다른 사람의 변경이 사라짐
await set(ref(db, `classes/${year}/${ck}/students`), allStudentsObj);
```
2xx만 즉시 성공이고 4xx 거절은 exact lock을 정리한다. 예외·30초 중단·5xx는 서버 반영 여부가 불명확하므로 pending 잠금을 유지한다. 다음 이동은 서버 보정 시각으로 10분 이상 지난 pending 또는 preparing에 한해 commit marker와 원본·목적지 학생 상태가 정확히 미반영 또는 완료 상태일 때만 조건부 정리한다. 혼합 상태·10분 미만 잠금·Firebase 연결 또는 서버 시간 오프셋 미확인은 자동 정리하지 않는다. 준비 시각도 서버 오프셋을 반영한다. 잠금 선점/전환/확인/해제는 이동 전용 ETag 조건부 REST로 실행하며 다른 반 잠금은 보존한다. 프로세스 종료로 남은 pending도 같은 절차를 따른다. 실제 운영 학생 이동·네트워크 단절 쓰기 시험은 하지 않고 합성 Auth/RTDB와 렌더 회귀로 검증한다. 같은 UID의 직접 쓰기 및 잠금 전에 SDK 오프라인 큐에 들어간 일반 관리자 쓰기가 잠금 해제 후 재생되는 경우까지 막으려면 모든 관리자 쓰기에 별도 버전 계약이 필요하다.

관리자 명단 변경은 이동의 단발 루트 REST PATCH 또는 기존 루트 `update()` payload에 `classes/{year}/{ck}/adminChanges/{changeId}`도 함께 넣는다. 원본 변경만 성공하고 행정 이력이 빠지는 상태를 만들지 않는다.

감사기록의 값 노출 범위는 `adminChange.ts`의 **`VALUE_FIELDS`가 유일한 기준**이다. 여기 든 필드(`name`·`school`)만 `학교 「한빛고」 → 「서현고」`처럼 실제 값을 남기고, 나머지(생년월일·본인/보호자 연락처·주소·사진)는 `보호자 연락처 변경`처럼 필드 이름과 작업만 남긴다. **연락처·주소를 `VALUE_FIELDS`에 넣지 않는다** — 이 기록은 통합 플랫폼의 행정 변동 사항에 그대로 노출돼, 목록을 보는 사람 누구나 학생·보호자 연락처를 평문으로 보게 된다. 학교·이름은 반 명단에서 이미 보이는 값이라 새로 드러나는 정보가 없다. 값은 **자르지 않는다** — 표시 쪽(`SundayMinistryTabs.tsx`의 `ChangeSummary`)이 접었다 펴므로 기록은 온전해야 한다. `__tests__/adminChange.test.ts`가 이 경계를 지킨다. 일반 교사 출석 입력은 이 행정 이력 대상이 아니다.

번호(`num`)는 저장 시점에 계산하지 않는다 — 읽을 때 `sortAndRenumber()`가 항상 재계산하므로 저장값이 어긋나도 자동 보정된다. `RosterModal`(명단 일괄 교체)만 예외 — 사용자가 명시적으로 "교체"를 확인한 뒤 루트 `update()`에서 `students` 전체 값과 감사기록을 함께 반영한다.

통합 앱은 2026-12-30부터 새친구를 이 앱의 명단에 넣지 않는다 — 새친구 접수·등록은 우리틴즈 출석부에서만 한다. 그 전에 넣은 학생은 결정적 `nf_` ID로 남아 있다. 학생 수정·이동·삭제와 출석 쓰기는 이 앱만 담당한다.

### 학생 사진 (`src/utils/image.ts`)

`StudentModal`에서 사진 업로드 시 `compressImage()`로 캔버스 리사이즈(최대 320px)·JPEG 압축(품질 0.72) 후 base64로 저장한다. `classes/{year}` 전체를 학생 앱과 통합 앱의 여러 화면이 `onValue`로 구독하므로, 압축 없이 원본을 저장하면 트리 전체 로딩이 무거워진다.

### 로딩 게이트 타임아웃 (`AppShell.tsx`)

`onAuthStateChanged`(이관 후 `@/lib/supabaseAuth`) 콜백이 끝내 오지 않으면(캐시/네트워크 문제 등) 무한 스피너 상태가 될 수 있다. `authState === 'loading'`이 12초 넘게 지속되면 스피너 대신 "새로고침" 버튼을 보여준다. 규칙용 계정 확인(whoami) 실패는 오류 콜백으로 받아 역할 조회 실패 화면으로 보낸다.

인증 후 원장 대기는 `DataLoadGate`가 별도로 담당한다. 12초 이상 응답이 없으면 지연 안내와 `다시 불러오기`를 표시하고, 명시적인 구독 실패는 즉시 지속 오류로 표시한다. 단순 네트워크 단절을 권한 거부와 동일하게 처리하지 않는다.

### 달력 연도와 조회 연도 (`src/utils/yearRollover.ts`)

`watchCalendarYear()`는 KST 자정 예약과 화면 복귀 시 실제 달력 연도의 변화를 확인하며, `stop()`은 마지막으로 예약한 타이머까지 해제한다. `CALENDAR_YEAR_CHANGED`는 사용자가 직전 달력 연도를 보고 있을 때만 새해로 넘긴다. 수동으로 선택한 과거 조회 연도를 화면 복귀나 자정 검사만으로 현재 연도로 되돌리지 않는다.

### PWA / 서비스 워커 (`public/sw.js`)

- 캐시 전략: 네트워크 우선, 실패 시 캐시 폴백
- 다음 URL은 SW를 통하지 않고 통과시킨다: `firebase`, `googleapis`, `gstatic`, `/_next/`, `/__nextjs`, `__next.` (RSC 페이로드 파일). SW는 같은 출처 GET만 다루므로 Supabase(다른 출처·RPC POST·Realtime)는 SW를 거치지 않는다.
- 새 버전 감지: activate 이벤트에서 이전 캐시 삭제 후 모든 클라이언트에 `{ type: 'NEW_VERSION' }` 메시지 전송 → `AppShell`이 수신해 `UpdateBanner` 표시

### 구글 시트 동기화 (`src/lib/sheetSync.ts`) — 장결자(장기결석) 처리

관리자 탭의 "구글 시트 동기화" 기능은 출석부 시트 → Firebase로 명단·출석을 일괄 반영한다. 시트의 반 탭은 평시 학생(번호 1..N) 다음 **번호가 1로 재시작**하며 장결자 명단이 이어지는 구조 — `parseClassCsv`가 번호 역행(`num < prevNum`)을 감지해 그 이후 학생을 `jang: true`로 표시한다. 장결자 sid는 평시 학생과 번호가 겹치므로 `S{학년}{반}_J{NN}`(J 접두사)으로 충돌을 피한다.

`buildSyncPayload`가 `jang: true`를 Firebase에 함께 기록하며, 통합 플랫폼 수련회 행정 모듈의 신청자 취합 화면(`ClassRosterTab`)이 이 필드를 읽어 장결자를 별도 구역으로 분리 표시한다. 1부·2부를 반드시 함께 동기화해야 부 간 이동 학생이 정확히 잡히는 점은 기존과 동일.

**주일 당일에는 그날 열을 건드리지 않는다.** 시트의 빈칸은 `lastElapsedSundayUTC` 이하인 날짜 열에서만 결석(X)으로 기록된다. 이 경계가 하루만 밀려도 출석이 통째로 뒤집힌다 — 예전에는 요일 수만큼만 되감아 일요일에는 오늘 자신이 기준이 됐고, 그 상태로 동기화하면 **아직 시트에 옮겨 적지 않은 그날 앱 입력이 전부 결석으로 덮였다**(2026-08-23 교사 테스트 중 발견). 일요일이면 7일을 되감아 직전 주일을 기준으로 삼는다. `__tests__/sheetSync.test.ts`의 "주일 당일 동기화"가 토·일·월 세 경계를 지킨다.

**반 이동 학생의 출석 기록은 이관하고 옛 경로를 지운다.** 반이 바뀌면 새 반 기준 sid를 새로 받으므로 `attendance/{year}/{옛반}/{옛sid}`가 아무도 참조하지 않는 고아로 남던 문제가 있었다. `buildSyncPlan`·`buildSyncPayload`는 `attendance/{year}` 스냅샷을 선택 인자로 받아, **시트에 값이 없는 칸만** 새 경로로 옮긴 뒤 옛 경로를 `null`로 지운다. 시트가 원본이므로 시트에 값이 있는 칸은 덮지 않으며, 대체되는 칸 수는 미리보기의 `출석 기록 이관`에 그대로 노출한다(관리자가 적용 전에 확인). 출석 스냅샷을 넘기지 않으면 삭제도 이관도 하지 않는다 — `__tests__/sheetSync.test.ts`의 "반 이동 시 옛 반 출석 기록 이관·정리"가 이 계약을 지킨다.

⚠ 휴지통에 백업하지 않는다. `TrashModal`은 `trash/{year}/students`·`classes`만 복원할 수 있으므로 `trash/{year}/attendance`를 만들면 복원 경로가 없는 새 더미가 생겨 고아를 옮기는 것에 그친다. 이관 자체가 보존 수단이다. 휴지통 조회는 삭제를 실행하지 않으며 영구 삭제는 사용자의 항목별 확인 뒤에만 수행한다.

**행정 변동 사항에는 실제로 사람이 바뀐 반만 기록한다.** 예전에는 동기화할 때마다 모든 반에 `신규 0명 · 이동 0명`을 남겨 목록이 아무 일도 없었던 기록으로 찼다. `describeSheetSyncForClass(plan, ck, removeMissing)`가 반 하나의 기록을 만들고 **변동이 없으면 `null`을 돌려 기록 자체를 만들지 않는다**. 변동으로 세는 것은 신규·전입·전출·제외 네 가지이며, 전출까지 세는 이유는 받는 반에만 남기면 사람이 빠진 반이 아무 기록 없이 조용히 줄어들기 때문이다. 제외는 `removeMissing`을 켠 동기화에서만 생긴다. 이름은 변경내용 칸에 적고(5명 초과면 `외 N명`) 좁은 학생 칸에는 건수만 둔다. `__tests__/sheetSync.test.ts`의 "행정 변동 사항 - 시트 동기화 기록"이 이 계약을 지킨다.

**`removeMissing`(시트에 없는 학생 삭제)으로 빠지는 학생의 출석은 아직 정리하지 않는다** — 이관할 목적지가 없어 지우면 순수 손실이라 의도적으로 남겨 둔 상태다.

### 외부 데이터 임포트

스프레드시트 → Firebase 일괄 임포트가 필요할 때는 `~/.config/configstore/firebase-tools.json`의 Firebase CLI access token을 사용해 RTDB REST API(`{DB_URL}/{path}.json?access_token={token}`)로 직접 쓴다. `firebase deploy`로 이미 인증된 상태라면 별도 서비스 계정 없이 가능하다.

### 시트 SID와 복원 트랜잭션의 보존 계약 (2026-09-08)
- **접근법**: 기존 학생·출석 SID를 먼저 예약한다 → 미리보기의 목적지 ID와 원본 연결을 고정한다 → 일부 시트만 가져온 이동은 전출 학생 한 명의 명단·출석을 원자 payload로 정리한다 → 반 잠금 후 미리보기와 최신 원장을 대조하고 단발 REST PATCH를 사용한다. 일반 학생 편집과 복원은 반 트랜잭션에서 최신값을 확인한다.
- **판단 질문**: 반복 GET은 서버 조건부 커밋이 아니다. 같은 UID의 다른 탭, 잠금 전 오프라인 큐, 늦은 PATCH의 완전 차단에는 Rules·버전 계약이 필요하다. 결과가 불명확한 동기화는 재적용하거나 잠금을 자동 삭제하지 않는다. 2026-10-21 보완은 복원과 휴지통 소비를 분리하지 않고 `rosterRestore.ts`의 잠금·원자 PATCH·불변 표식으로 함께 확정한다.
- **재사용 규칙**: 저장 함수가 소유하지 않는 `jang`·`personId`·연결 표식은 보존한다. 학생 편집은 기존 조건부 반 저장을 유지하고, 휴지통 복원은 아래의 원자 사본 소비 계약을 사용한다.

### 관리 폼의 입력·초점·삭제 사본 보존 (2026-09-08)
- **접근법**: 학생·교사·반 추가·일괄 명단·휴지통을 `ManagementDialog`에 연결한다 → 저장 실패는 폼 안에 남기고 입력을 보존한다 → 저장 중 중복 실행과 닫기를 막는다 → 배경 inert를 layout effect에서 먼저 해제하고 `useModalFocus`의 정리에서 열기 버튼으로 돌아간다. 수정 필드는 열 때 값과 최신값을 비교하고 미수정 필드는 보존한다.
- **판단 질문**: 모달의 외형만 렌더하면 실제 portal·배경 초점·sticky 하단 가림을 놓친다. 같은 학생 ID를 삭제본 키로 쓰면 다른 반과 반복 삭제가 충돌한다. 복원 완료를 UI 메모리에만 보관하면 재시작 후 오래된 사본으로 중복 생성할 수 있다. 2026-10-21 보완에서 복원·정리를 같은 요청으로 바꾸고, 결과 불명은 재조회 전 성공으로 표시하지 않는다.
- **재사용 규칙**: `src/utils/trash.ts`의 작업별 키를 쓰고, 레거시 사본은 실제 저장 키를 유지한다. `ManagementFlows.render.test.tsx`로 입력 보존·중복 방지·결과 불명 후 최신 사본 재검증·초점 복구를 확인하고 실제 컴포넌트 브라우저에서 320/375px와 확대를 검사한다.

### 일괄 명단은 기존 ID를 보존한 계획으로 저장 (2026-09-08)
- **접근법**: `parseRosterInput`에서 CSV/탭 목록을 읽는다 → `planRosterImport`로 기존 명단 유지·추가를 기본 계획으로 만든다 → 동명이인은 생년월일·연락처의 유일한 일치를 요구한다 → 교체는 기존 반 사본을 휴지통에 보관한다 → 미리보기 반 스냅샷과 같은 원장에만 transaction으로 반영한다.
- **판단 질문**: 전체 학생에게 새 ID를 부여하면 출석·장결·personId 연결을 잃는다. 이름만으로 기존 학생을 합치지 않는다. 일괄 입력은 기존 학생의 개인정보 수정 통로로 사용하지 않는다. 교체에서 제외된 학생의 출석은 삭제하지 않으며, 반 사본은 같은 반이 없는 경우에만 복원된다.
- **재사용 규칙**: 입력·모드 변경 시 미리보기를 폐기하고, 백업 실패나 최신 원장 충돌에서는 창과 입력을 유지한다. `__tests__/rosterImport.test.ts`와 관리 폼 렌더 테스트가 이 계약을 지킨다.

### 출석을 보존하는 삭제·복원과 SDK 트랜잭션 캐시 (2026-09-08, 2026-10-21 보강)
- **접근법**: `lib/rosterRecovery.ts`에서 최신 대상과 열린 학생 snapshot을 대조한다 → 기존 형식 사본을 빈 경로에 ETag 조건부 저장한다 → 최신 반을 재조회해 대상이 그대로일 때 조건부 제거한다 → `attendance`는 쓰지 않고 사본은 실패·충돌·결과 불명 때도 보존한다 → 복원은 `rosterRestore.ts`의 원자 사본 소비 계약을 사용한다.
- **판단 질문**: 이미 삭제된 과거 출석을 재생성하거나 공유 trash 형태를 확장하지 않는다. 남은 출석을 과거 사본으로 덮지 않는다. 과거 콜드 SDK 캐시는 null 오판이 있었고 연결 단절은 트랜잭션 대기를 끝내지 않았다. 새 삭제는 `managementSave.ts`의 인증 REST GET/If-Match PUT 전체 15초 한도를 사용하며 공통 `lib/db.ts`는 변경하지 않는다.
- **재사용 규칙**: 콜드 캐시·삭제 후 교사 쓰기 거절·학생/반 복원·두 관리자 동시 복원을 `node scripts/run-attendance-contracts.mjs`로 검증한다. Java 21과 Firebase CLI가 필요하며 demo-attendance-recovery/127.0.0.1:19017 외 주소는 거절한다. 새 삭제는 출석을 보관하지만 과거 삭제본의 출석 존재는 별도 확인한다.

### 관리 폼의 한정된 조건부 저장과 실패 복구 (2026-10-21)
- **접근법**: 폼을 열 때 원본 snapshot·ID·화면 범위를 고정한다 → `managementSave.ts`의 한 세션 안에서 인증 토큰과 최신 ETag를 조회한다 → 사용자가 바꾼 필드만 최신값에 병합한다 → 충돌은 자동 재시도하지 않고 If-Match PUT을 한 번 보낸다 → 15초 경과 시 전송 전 실패와 전송 후 결과 불명을 구분해 입력을 유지한다. 토큰/응답이 늦게 끝나도 다음 쓰기를 시작하지 않는다.
- **판단 질문**: SDK 요청에 Promise.race만 씌우면 SDK 큐가 재연결 후 쓰기를 계속할 수 있다. 이미 보낸 HTTP 요청의 서버 반영 취소까지 보장하지 않으므로 결과 불명은 성공·미반영으로 단정하지 않는다. 별도 범용 저장 프레임워크·Rules·새 저장 경로는 추가하지 않는다.
- **재사용 규칙**: 학생/교사/반·계정 폼은 같은 단발 조건부 저장 도우미를 사용하고 미수정 필드/장결/PID/출석을 보존한다. 토큰 지연·412·PUT 응답 유실·화면/계정 변경을 단위/렌더와 격리 Auth/RTDB로 검사한다. 구독 재시도는 초안을 초기화하지 않고 로딩/오류를 빈 명단과 구분한다.

### 동일인 중복 명단의 진단과 신규 등록 예방 (2026-10-22)
- **접근법**: `studentDuplicates.ts`에서 기존 이름 정규화와 `handoffBirth`를 재사용해 같은 인물 ID 또는 이름+유효 생일/본인 연락처를 비교한다 → 개별 저장·일괄 입력·이동·복원·진급에서 최신 원장과 대조한다 → 전체 명단의 `중복 등록 점검`에서 강한 후보와 이름만 같은 동명이인을 구분한다. 기존 명단·출석을 자동 병합·삭제하지 않으며 원래 표기와 ID는 변경하지 않는다.
- **판단 질문**: 서로 다른 personId라도 예전 신규 등록으로 분리된 동일인일 수 있다. 보호자 연락처만으로 합치지 않고, 생일이 충돌하면 전화가 같아도 강한 동일인으로 확정하지 않는다. 이미 중복된 학생의 무관한 정보 수정은 허용한다. 일괄 교체는 교체 후 목록뿐 아니라 제외될 원본 학생과도 대조하여 같은 학생의 새 SID 생성으로 출석 연결이 끊기는 것을 막는다. 영구 ID 없는 삭제본의 기존 보수적 복원 계약은 유지한다.
- **재사용 규칙**: 진단 후보와 확정된 동일인은 구별한다. 조회·차단 시 명단·출석·사본을 보존하고 입력을 유지한다. 앱의 최신 서버 조회와 대상 반 ETag는 타 기기·타 앱·구버전의 다른 반 동시 신규 쓰기에 대한 전역 고유성 제약이 아니다. 완전한 서버 강제에는 별도 승인된 Rules/원장 계약이 필요하며 이번 변경에는 포함하지 않는다.

### 같은 브라우저 탭의 시트 동기화와 일반 저장 분리 (2026-09-08)
- **접근법**: `utils/browserWriteLock.ts`에서 동일 출처 Web Locks를 사용한다 → 일반 set/update/remove/runTransaction은 공유 잠금, commitSheetSync 전체는 배타 잠금으로 감싼다 → 이미 배타 잠금을 잡은 프로토콜의 내부 트랜잭션만 syncProtocolDb를 사용한다 → ifAvailable로 지연 저장을 큐에 쌓지 않고 명시 재시도를 안내한다.
- **판단 질문**: UID가 같다는 이유로 다른 탭의 저장을 안전하다고 간주하지 않는다. Web Locks는 같은 출처·브라우저 범위이므로 다른 기기, 구버전 클라이언트, 직접 SDK 요청, 서버 Rules fencing을 대체하지 않는다. 잠금 미지원 브라우저의 동기화는 중단하고 일반 저장은 유지한다.
- **재사용 규칙**: 새 원장 쓰기는 lib/db를 사용한다. 동기화 중 발생한 출석 오류는 입력 의도와 재시도를 유지하고 다른 탭 작업이 끝나면 사용자가 다시 저장한다.

### 출석 셀의 조건부 저장과 격리 인증 검증 (2026-09-09, 2026-10-21 보강)
- **접근법**: `lib/attendanceSave.ts`에서 최신 학생·셀·영수증 revision을 조회한다 → 열린 학생·화면 사전값과 다르면 중단한다 → 셀과 신원·사전값 영수증을 단발 root PATCH한다 → Rules의 revision·신원·최종값 비교로 충돌을 거절한다 → `useAttendanceSave`가 원래 학생·사전값과 연도·데이터 세대를 재시도에도 유지한다. 같은 값의 완료도 학생부터 확인한다.
- **판단 질문**: SDK의 무조건 set이나 자동 재시도는 사용하지 않는다. 기존 셀 ETag만으로는 GET 후 같은 SID의 인물 교체를 검증할 수 없어 사용자 승인으로 receipt를 추가했다. 기존 `attendance` 쓰기 권한은 이동·진급·구버전 호환을 위해 그대로 두며 모든 구버전/직접 SDK 쓰기의 강제 receipt 적용이나 기존 오염 자동 복구를 의미하지 않는다. 화면 세대가 바뀌면 이전 응답과 재시도를 적용하지 않는다.
- **재사용 규칙**: `node scripts/run-attendance-browser.mjs`는 고정 loopback Auth·DB 에뮬레이터와 전용 Vite 별칭으로 실제 LoginScreen·AppShell·역할 조회·출석 컴포넌트를 실행한다. Next 탐색만 테스트 어댑터다. Chrome·WebKit에서 사전값 충돌, GET/PATCH 사이 학생 교체·동시 저장 거절, 저장 응답 유실과 명시 재시도를 검사한다. `npm run build`의 `tools/check-production-boundary.mjs`가 테스트 주소·자격정보의 운영 번들 혼입을 차단한다. 운영 인증 정보는 PR에 전달하지 않는다.

### 열린 학생 삭제와 삭제본 소비를 서버 최신 원장에 묶기 (2026-10-21)
- **접근법**: `rosterRecovery.ts`가 `openedStudent`를 필수 입력으로 받아 첫 GET부터 `mergeStudentEdit`로 동일인을 확인한다 → 복원은 `rosterRestore.ts`에서 연도별 복원 sentinel과 대상 반의 기존 pending dual lock을 잡는다 → 원본 사본·연도 전체 현재 PID·목적지 SID를 다시 읽는다 → 명단·감사·사본 제거·기존 불변 commit marker·잠금 해제를 한 root PATCH로 보낸다 → 응답 유실은 marker를 읽고, 미확인은 pending을 보존한다.
- **판단 질문**: PID 없는 삭제를 검증 없이 허용하거나 UI의 복원 완료 Map으로 중복을 막지 않는다. 같은 PID가 다른 반에 있으면 복원하지 않고, legacy 동명 후보도 추측해 합치지 않는다. 출석은 복구 사본 값으로 덮지 않는다. 기존 잠금·marker 형식을 재사용해 새 복원 Rules·전역 인물 인덱스는 추가하지 않지만, 다른 앱의 독립적인 신규 등록/진급까지 전역 PID 유일성을 보장한다고 설명하지 않는다.
- **재사용 규칙**: 삭제는 열린 학생 snapshot을 전달하고, 휴지통 복원/영구 삭제는 공용 원자 소비 도우미만 사용한다. 만료 복원 pending은 10분·정확한 두 잠금·기존 marker 조회로만 정리하며, 늦은 PATCH는 불변 marker로 차단한다. `rosterRestore.test.ts`·`StudentDelete.render.test.tsx`와 실제 Rules 브라우저 회귀로 현재 명단·출석 불변을 함께 검사한다.

### 과거 출석의 신원·사전값 receipt와 배포 경계 (2026-10-21)
- **접근법**: `useAttendanceSave`가 실패·재시도에도 원래 학생 snapshot을 유지한다 → `attendanceSave.ts`가 최신 학생·셀·`attendanceCellWrites` revision을 읽는다 → 같은 값인 경우에도 학생부터 확인한다 → 출석과 신원 토큰·사전값·최종값·작업 UID/ID·서버 시각을 원자 PATCH한다 → 새 receipt leaf의 Rules로 최종 비교한다. 별도 승인 질문에 사용자가 배포를 지시한 뒤 최소 노드만 추가했다.
- **판단 질문**: 셀 ETag만 같아서는 같은 SID의 학생 교체를 구분할 수 없다. 기존 `attendanceChecks`를 재사용하면 과거 주일·장결 입력과 코호트 자동 X 채우기 의미가 바뀌므로 분리했다. 새 receipt는 지워진 셀도 보존하고 7개 필드 외에는 저장하지 않는다. 기존 공유 Rules는 변경하지 않으며 구버전/직접 SDK 쓰기 전체까지 차단한다고 설명하지 않는다.
- **재사용 규칙**: 새 저장 메타데이터와 Rules는 코드 요청 승인으로 가정하지 않는다. 별도 승인 → 유일한 Rules 원천 변경 → 교사 본인 반/관리자 권한·명단 교체·삭제·동시 셀 변경·지우기·장결·T 호환의 실제 계약 검사 → 운영 Rules 사전 백업·선배포 → Hosting 순서를 지킨다. 기존 명단·출석을 자동 이관하지 않는다.

출석 화면은 `useAttendanceSave`(저장), `useSuggestions`(건의 구독·초안), `attendanceExport`(CSV/XLSX/PDF)로 책임을 나눈다. `globals.css`는 `styles/tokens → entry → layout → widgets → teacher → responsive` 순서의 진입점이며 선언 순서를 바꾸지 않는다.

### 출석 저장 상태와 입력 완료를 구분하기 (2026-10-05)
- **접근법**: 조건부 저장 응답 분류를 유지 → 성공 응답의 시각을 AppContext에 보관 → 공통 AttendanceSaveStatus로 교사·관리자 셸에 KST 마지막 확인 시각 표시 → 학생 행은 반·학생·날짜를 모두 비교한다. 큰 성공 배너만 2초 뒤 닫으며 전역 상태를 타이머로 초기화하지 않는다.
- **판단 질문**: 마지막 단건 저장 성공은 전체 학생 입력 완료를 증명하지 않는다. 결과 불명은 실패로 단정하지 않고 확인 필요로 표시하며 기존 사전값·ETag 재시도를 유지한다. 시각은 현재 로그인·연도 세션에서 확인된 응답 기준이며 새로고침 후 복구되는 서버 감사 기록이 아니다.
- **재사용 규칙**: 저장 상태의 생명주기와 일시적인 안내 배너의 생명주기를 분리하고, 저장 표시를 셀의 전체 대상 키로 제한한다.

### 학생 원장 키와 교사 이력 권한을 실제 조회 범위로 고정하기 (2026-10-05)
- **접근법**: `useFirebaseData.toClassInfo`에서 내부 id보다 Firebase 실제 키를 마지막에 적용한다 → 두 학생의 내부 id가 겹친 합성 구독 테스트로 구분을 고정한다 → `HistoryModal`의 개별 교사 이력은 현재 반·조회 연도 구독을 재사용하고 관리자에게만 과거 3년 원장 탐색을 유지한다 → 화면에 역할별 조회 범위를 설명한다.
- **판단 질문**: 운영 원장의 id를 일괄 수정하거나 교사에게 연도 전체 명단 읽기 권한을 열지 않았다. 교사의 현재 반 권한으로 이전 학년·다른 반을 조회할 수 없으므로, 권한 오류 재시도 대신 관리자 확인 안내를 제공한다.
- **재사용 규칙**: 원장 키가 저장 경로의 신원이며, 이력 화면은 실제 Rules가 허용하는 읽기 범위와 표시 범위를 함께 맞춘다.

### 특이사항·심방 등록의 응답 유실과 학생 이동을 함께 보호하기 (2026-10-05)
- **접근법**: 선택 학생이 현재 반에서 사라지면 특이사항 등록을 차단하고 초안을 보존한다 → `lib/teacherMessageSave.ts`의 고정 요청 키·빈 leaf ETag 조건부 생성으로 SDK 오프라인 큐를 제거한다 → 토큰·GET·PUT 전체를 15초로 제한한다 → `useTeacherMessageSave`와 `teacherSubmissions`에 원래 내용·키·결과 불명 여부를 로그인 세션 안에서 보관한다 → 같은 키의 내용이 이미 등록됐으면 처리 완료 상태를 유지하고 추가 쓰기 없이 확인한다.
- **판단 질문**: 시간 초과 후 무조건 새 push를 보내면 중복 요청이 생긴다. 결과 불명인 요청은 원래 내용부터 확인하며, 전송 전 실패가 확실한 요청만 수정된 내용의 신규 등록을 허용한다. 새로고침·로그아웃 후까지 상담 내용을 저장소에 남기거나 운영 QA에서 실제 요청을 쓰지 않았다.
- **재사용 규칙**: 신규 기록 생성의 안전한 재시도는 `고정 키 + 동결된 내용 + 조건부 생성 + 서버 결과 확인 + 세션 초안 보존`이며, 이미 처리된 기록을 재시도로 되돌리지 않는다.

### 교사 단건 편집과 화면 이동 중 출석 저장 보호 (2026-10-05)
- **접근법**: 특별 교사 배열 전체 set을 단일 인덱스 트랜잭션으로 바꾼다 → 열 때 값·최신 값·변경 필드를 비교하고 미수정·숨김 필드를 보존한다 → 담임 표시는 classes.teacher로 통일하고 이름·사진은 기존 TeacherModal에서만 변경한다. teacherExtra의 기존 name은 이관 없이 보존하되 출석부 표시 원장으로 쓰지 않는다.
- **판단 질문**: 별도 이름 저장 경로와 대량 데이터 이관을 추가하지 않았다. 출석 저장은 getState로 현재 연도·세대를 확인하되 컴포넌트 종료를 저장 취소로 보지 않는다. 결과·재시도 사전값은 AppContext에 유지하고 로그아웃·연도 변경 때 초기화한다. 토큰·GET·PUT 전체에 15초 제한을 적용한다.
- **재사용 규칙**: 저장의 소유자는 화면이 아니라 로그인·조회 세대다. 화면 재진입 중에도 완료 결과를 반영하고, 성공 안내만 닫는다. 운영 데이터 쓰기 없이 단건 충돌·재진입·토큰 지연을 합성 검사한다.

### 관리자 작업 흐름 간략화 (2026-10-05)
- **접근법**: 명단 표·간편 목록·반별 한눈에의 이름 버튼을 동일 상세로 연결한다 → 수정·소속 이동·출석 이력을 상세에 모은다 → 출석 현황에서 반 출석부로 이동하고 입력·조회는 반 내부에서 선택한다 → 새친구 등록·부서정착을 묶고 교사 명단을 운영 설정으로 연결한다.
- **판단 질문**: 주소·연간 출석률·등급·엑셀 내보내기·6개 부/학년 그룹과 기존 URL을 유지했다. 기능 삭제가 아니라 주 작업과 보조 선택을 구분하고, 상세 열기·닫기의 초점과 실제 학생/반 payload를 검증한다.
- **재사용 규칙**: 화면이 여러 개라도 동일 학생의 관리 진입점은 하나로 유지하고, 상세 보기 밀도는 보조 설정으로 선택한다.

### 관리자 심방 상태도 조건부 단발 쓰기로 보호하기 (2026-10-06)
- **접근법**: 토큰·GET·PUT 전체에 15초 제한을 둔다 → 최신 기록과 화면 사전값을 비교한다 → ETag 조건부 PUT 한 번으로 상태만 변경한다 → 삭제·동시 수정·결과 불명은 재조회로 안내한다 → 계정·연도 수명과 분리하지 않는다. 합성 에뮬레이터에서 정상 완료·재열기, 삭제 후 상태 변경, 다른 관리자의 동시 수정을 검사한다.
- **판단 질문**: 기존 SDK update는 삭제된 심방 요청에 상태만 다시 만들 수 있다. 자동 재시도나 운영 Rules·원장 구조 변경 없이 충돌을 알리고 최신 내용을 확인하게 한다.
- **재사용 규칙**: 이미 존재하는 기록의 처리 작업도 최신 값 확인과 조건부 저장이 필요하다. 인증 성공과 브라우저 저장소의 편의 설정 저장 실패는 구분한다.

### 타 앱 비공개 비고를 leaf 단위로 공유하기 (2026-10-11)
- **접근법**: `DB_OWNERSHIP.md`로 `semestersPrivate/{workspace}/newFriendsPrivate/{friendId}/teamMemo` 소유권을 확인한다 → 명시 승인 후 운영 Rules를 백업·대조한다 → 개인 관리자·이메일 일치·데모 제외·공개 등록 존재 조건으로 해당 leaf만 허용한다 → `src/lib/newFriendRemarks.ts`의 개별 구독과 ETag 조건부 PUT으로 양 앱 원장을 공유한다 → 합성 Rules·브라우저 검사로 다른 비공개 필드 보존과 동시 편집 거절을 검증한다.
- **판단 질문**: 비고를 공개 원장에 복사하거나 비공개 부모를 열지 않았다. PC·모바일 표시는 구독 결과를 공유하고 편집기는 하나만 열며, 실시간 변경·저장 실패가 작성 내용을 지우지 않는다. 기존 통합 앱의 비공개 권한과 저장 키는 유지하고 표시 이름만 비고로 바꾼다.
- **재사용 규칙**: Rules는 필터가 아니다. 한 필드만 공유할 때 읽기·쓰기·구독·검증 모두 같은 leaf 경계에 맞추고, 오래된 화면의 저장을 조건부 요청으로 제한한다. Playwright `APIRequestContext`의 문자열 leaf PUT도 `JSON.stringify`와 JSON Content-Type을 명시한다. 객체 `data`만 자동 JSON 직렬화되므로 합성 외부 수정 요청의 400을 앱 저장 실패로 오인하지 않는다.

### 모바일 표의 숨김 접근성 글자가 페이지 너비를 늘리지 않게 하기 (2026-10-13)
- **접근법**: `pastoral-contact-export.browser.spec.mjs`의 실제 WebKit `scrollWidth` 검사 실패를 확인한다 → viewport 393px / 문서 667px와 `.ad-sr-only`의 오른쪽 좌표 666.86px를 대조한다 → `.pr-table-wrap`에 `position:relative`를 두어 절대 배치 글자의 containing block을 표 스크롤 영역 안으로 제한한다 → 문서 너비 검사와 두 실제 Excel 다운로드 검사를 그대로 재실행한다.
- **판단 질문**: 표의 680px 최소 너비·내부 가로 스크롤은 의도된 동작이라 제거하지 않는다. 문서 전체 `overflow:hidden`이나 너비 검사 삭제로 숨기지 않고, 외부 containing block 때문에 클리핑을 벗어난 숨김 글자의 배치만 고친다.
- **재사용 규칙**: 스크롤 컨테이너 안의 절대 배치 접근성 글자는 위치 기준도 해당 컨테이너 안에 둔다. Chromium 통과만으로 모바일 WebKit 레이아웃을 완료 처리하지 않는다. 같은 날 관리자 상태 대비 점검에서 `.cao-table-wrap`도 동일 문제를 확인해 `position:relative`를 적용하고 실제 WebKit 문서 너비 검사를 추가했다.

### 관리자 상태 의미를 계산과 분리해 대비 보장하기 (2026-10-13)
- **접근법**: 기존 모델의 상태 문구를 `src/utils/adminStatus.ts`의 명시적 의미색으로 분류한다 → `AdminStatusBadge`에 문구와 서로 다른 SVG를 함께 둔다 → 실제 표·모바일 목록의 span 스타일이 배지 글자색을 덮지 않게 `admin-status.css`에서 배지와 자식 글자를 한정한다 → 색상별 대비 수치와 실제 Chromium·WebKit의 계산된 색·44px 버튼·원장 무변경을 검사한다.
- **판단 질문**: 출석 모델·등급·등록 단계·저장 경로는 바꾸지 않았다. 일반 학생·장결·자료 부족·대상 없음은 건강 상태나 완료가 아니므로 회색이며, 대시보드 입력 대상 반이 0개인 경우에도 완료의 초록색을 쓰지 않는다. 보라색 선택 상태와 업무 상태색은 별개다.
- **재사용 규칙**: 색이 서로 달라도 작은 글자의 실제 대비와 색 외 표식을 검증하고, 공통 CSS가 있는 화면 안에서 계산된 자식 글자색까지 검사한다. macOS WebKit의 내려받기 파일명은 NFD일 수 있으므로 NFC로 정규화해 내용·날짜를 그대로 비교하며 파일명 검사를 삭제하지 않는다.

### 로그인 저장 옵션 복원이 빠른 사용자 입력을 덮지 않기 (2026-10-13)
- **접근법**: CI 모바일 WebKit trace에서 이메일 입력 직후 빈 값으로 바뀌고 인증 요청 전에 검증 오류가 난 것을 확인 → `LoginScreen`의 수동 입력 여부를 ref로 기록 → 저장 옵션 effect는 아직 편집하지 않은 이메일만 복원 → passive effect보다 먼저 입력하는 렌더 회귀로 재현한다.
- **재사용 규칙**: 브라우저 설정을 mount effect로 복원할 때 이미 입력한 값을 덮지 않는다. 인증·권한 검사와 업무 회귀를 유지하고 대기 시간 추가나 테스트 재시도로 입력 경쟁을 숨기지 않는다.

### 같은 반에서 일반 학생·장결 상태를 전환하기 (2026-10-20 보완)
- **접근법**: 학생 상세의 `장결자로 지정` 또는 장결 목록·상세의 `일반 명단 복귀` → `LongAbsentReturnDialog`에서 학생·반·원장 보존 확인 → `src/lib/longAbsentReturn.ts`가 최신 반과 동일 학생을 확인하고 반 ETag 조건부로 `nextJang`(기본 false)와 기존 `adminChanges` 한 건을 원자 저장한다. 기존 ID·personId·정보·번호·다른 학생·과거 출석은 유지한다. 새 학생 추가·휴지통 복원·부서 이동과 구분한다.
- **판단 질문**: SDK 지연 쓰기나 낙관적 장결 변경으로 성공을 먼저 표시하지 않는다. 전체 반을 보낸다는 이유로 오래된 화면 스냅샷을 저장하지 않으며 서버 최신값·ETag로 동시 변경을 거절한다. 삭제·이동·SID 재사용은 다시 만들지 않고, 영구 ID 없는 명단은 기존 편집 병합의 동일인 검사로 보수적으로 차단한다. 이미 같은 상태면 추가 쓰기·감사 기록 없이 완료한다. 시트 동기화는 제거된 상태를 유지한다.
- **재사용 규칙**: 분류 상태 복귀는 같은 학생·반의 메타데이터만 변경한다. 계정·연도·revision·원장 준비·화면 이탈을 저장 전 재검사하고 15초 제한, 응답 불명확 안내, 충돌 무재전송을 유지한다. `longAbsentReturn.test.ts`와 실제 Auth/Rules·PC/모바일 브라우저 회귀로 확인하고 운영 DB에서 시험 저장하지 않는다.

### 접수 확인과 탐색 복원을 저장 원장 변경 없이 구분하기 (2026-10-16)
- **접근법**: `useTeacherMessageSave`의 확인된 성공 뒤에만 본문 없는 접수 메타데이터를 `AppContext.teacherReceipts`에 기록한다 → 재시도용 `teacherSubmissions`와 분리하고 계정·연도 전환을 reducer로 차단한다 → `useAdminViewState`는 비민감 보기 조건만 UID·연도별 sessionStorage, 검색은 세션 메모리로 나눈다 → 명시적 URL은 복원보다 우선하고 실제 브라우저의 메뉴 왕복·새로고침과 실패·결과 불명 회귀를 검사한다.
- **판단 질문**: 접수 확인을 위해 교사에게 전체 상담 원장 읽기를 추가하지 않았고 상담 본문·연락처 검색을 브라우저 저장소에 복제하지 않았다. 성공 토스트·미확인 요청·마지막 접수의 생명주기가 다르므로 하나의 상태로 합치지 않았으며, 테스트 탐색 어댑터도 Next처럼 네이티브 History API와 replace 의미를 전달하도록 맞췄다.
- **재사용 규칙**: 운영 원장 계약은 그대로 두고 `확인된 성공의 최소 메타데이터 / 미확인 재시도 / 비민감 탐색 조건 / 민감 초안`을 분리한 뒤 세션 전환·명시적 직접 링크·실패 재진입을 함께 검증한다.

### 한 번 누르는 출석과 체크 상태를 원자적으로 보존하기 (2026-10-20)
- **접근법**: `utils/attendanceChecks.ts`의 2026-10-25 적용 경계를 검사한다 → `attendanceCheckSave.ts`가 최신 반·출석·체크·행사를 읽는다 → 기존 O/X를 보존하며 대상 O/X와 최초 일반 코호트 빈칸 X·체크 메타를 leaf PATCH 한 번으로 저장한다 → Rules가 revision·사전값·최종값·최신 targetToken·다른 학생 O 보존을 검사한다 → 실제 Emulator·PC/모바일에서 경쟁·응답 유실·전원 결석·재접속을 검증한다.
- **판단 질문**: 반 전체 PUT이나 O/X 외 메타를 기존 학생 출석 안에 넣지 않았다. 통합사이트의 기존 O/X 소비와 같은 집계를 유지하며 과거 빈칸을 소급하지 않는다. Firebase `.validate`는 삭제에 실행되지 않으므로 새 메타의 부모 쓰기를 열지 않고 leaf 쓰기·무삭제·최초 roster 불변을 적용한다. 기존 attendance의 삭제 권한까지 제거한 것으로 설명하지 않는다.
- **재사용 규칙**: 실패/응답 불명 재시도는 원래 학생 snapshot을 메모리 feedback에 보관하고 현재 학생으로 재구성하지 않는다. 영구 ID 또는 `legacy:이름|생년월일` 토큰을 서버 최신 명단과 비교해 GET 후 동일 SID 교체도 막는다. 첫 O를 입력 완료로 간주하지 않고 미시작·입력 있음·명시 전원 결석을 구분한다. 운영 Rules는 별도 사용자 승인·백업·현재 main 대조·실제 계약 통과·라이브 대조를 거쳐 Hosting보다 먼저 배포한다.
- **Rules 호환성**: RTDB의 비캡처 그룹 주일 키 정규식이 한 자리 월 `9-3`을 거절한 사실을 native coverage로 확인했다. 같은 범위의 캡처 그룹을 사용하며 `9-3`·`10-0` 양성 및 잘못된 월/주 음성을 실제 Emulator에서 검사한다. JavaScript 정규식이나 두 자리 월 브라우저 사례만으로 서버 호환성을 판단하지 않는다.
- **입력 있음 집계**: 오늘 업무와 반별 현황은 `started + complete + partial`을 포함한다. 새 체크 메타가 없는 기존 전원·일부 O/X도 포함하며 미시작·명시 출석 0명 확인은 별도다. 같은 주일·전체 부서/학년·검색 없음에서 두 화면 숫자를 렌더 테스트로 함께 검증하고, 화면 조회가 원장을 변경하지 않음을 확인한다.

### 격리 브라우저 검사의 라우팅을 운영 화면과 일치시키기 (2026-10-20)
- **접근법**: 기대 요소가 없다는 CI 실패에서 error-context의 실제 화면을 읽는다 → 운영 `src/app/dashboard/page.tsx`와 `e2e/entry.tsx`를 대조한다 → 테스트 라우터의 누락된 `/dashboard`·`/overall`을 운영의 `OverallTab`에 연결한다 → 같은 날짜의 두 화면 숫자 및 합성 원장 불변 검증을 다시 실행한다.
- **판단 질문**: 존재하지 않는 요소를 기다리는 시간을 늘리거나 비교 검증을 삭제하지 않았다. 운영 화면은 이미 연결돼 있었으므로 출석·저장·인증 코드를 우회하지 않고 테스트 전용 라우터만 실제 컴포넌트에 맞췄다.
- **재사용 규칙**: 격리 라우터가 알 수 없는 경로를 출석 화면으로 대체하면 새 페이지 검사 실패가 앱 문제처럼 보인다. 새 경로의 브라우저 검사는 운영 page 래퍼와 테스트 entry의 매핑부터 대조한다. 최초 관리자 로그인은 기본 출석 URL에서 오늘 업무로 이동하므로 해당 도착을 확인한 뒤 원하는 출석 화면으로 명시 이동한다. 매핑 보완 후에는 기존 로그인 helper를 포함한 전체 브라우저 회귀도 실행한다.

### 기존 XLSX 라이브러리로 읽기 쉬운 연간 파일을 만들기 (2026-10-20)
- **접근법**: `src/utils/fileExport.ts`의 순수 모델에서 부서·반·주일 범위를 정하고 기존 통계를 재사용한다 → SheetJS가 값·문자열·시트를 생성하게 한다 → 설치된 SheetJS의 공개 CFB ZIP API로 새 파일의 제한된 스타일·고정 창·행 높이만 보완한다 → 실제 ZIP·XLSX 재읽기와 별도 openpyxl로 전화번호·퍼센트·생일·고정 창을 대조한다. 파일 생성 후에도 현재 계정·조회 세대를 검사한다.
- **판단 질문**: 새 패키지나 XLSX 전체 작성기를 추가하지 않았고 공통 `downloadXLSX`의 기존 소비처를 재설계하지 않았다. 넓은 연간 날짜 뒤에만 연락처를 놓으면 명단 찾기가 어려워 같은 파일 안에 간결한 학생 명단을 별도로 둔다. 긴 한글 주소는 글자를 줄이지 않고 필요한 행 높이를 늘린다.
- **재사용 규칙**: 새 전용 Excel 서식은 기존 직렬화의 값 타입을 유지하고 실제 저장 파일의 ZIP·독립 재읽기·시각 렌더까지 검증한다. 라이브러리 업그레이드로 XML 형태가 바뀔 때 고정 창·서식 회귀가 실패하게 유지한다. 2026-10-20 후속 요청에 따라 장결자의 지난 정상 주일 빈칸만 Excel용 사본에서 X로 표시·집계하며, 기존 O·행사·미래 날짜·일반 학생 미입력은 보존한다. 이 보완값을 운영 원장이나 실제 입력 기반 목양 판정에 되먹이지 않는다.
