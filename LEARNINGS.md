# 학습 메모 — 풀이 접근법 기록

> `extract-approach` 스킬이 채우는 파일. 앱 코드 패턴 교훈은 각 앱 CLAUDE.md에, 여기는 워크스페이스·도구·환경 교훈만.

### Vercel Ready 뒤에도 신규 API의 실제 런타임을 확인한다 (2026-09-06)
- **접근법**: Firebase Admin 14.3.0은 로컬 Node24와 Next build에서 통과했지만 Vercel의 CommonJS 로더가 jwks-rsa → ESM jose를 require하지 못해 API가 500을 반환했다. 실제 Preview GET과 런타임 로그로 원인을 찾고, `--no-experimental-require-module`로 같은 오류를 로컬 재현했다. CommonJS 호환 Admin 13.10.0으로 고정하고 관련 선택 의존성 audit와 실제 JWKS 공개키 변환을 검증했다.
- **재사용 규칙**: 배포 Ready와 버전 조회만으로 신규 서버 기능의 성공을 판단하지 않는다. 운영 DB에 쓰지 않는 최소 API 요청으로 실제 응답을 확인하고, 발견한 런타임 조건을 production 서버 회귀 검사에 남긴다. `highschool-app/scripts/check-praise-runtime.mjs`가 해당 조건에서 실제 비로그인 401을 검사한다.

### 별도 작업 트리의 Next 빌드는 의존성 외부 연결을 거부할 수 있다 (2026-09-06)
- **접근법**: 두 앱 검증에서 학생 앱 lint·typecheck·277개 테스트는 통과했지만 Turbopack이 `node_modules`의 외부 작업 트리 심볼릭 링크를 거부했다. 현재 작업에서 만든 링크인지 확인해 링크만 제거하고, 학생 앱 lockfile로 `npm ci`한 뒤 실패했던 build를 다시 실행해 통과했다.
- **재사용 규칙**: 작업 트리 격리 시 각 앱의 의존성도 그 작업 트리 안에 설치한다. 기존 설치 대상이나 lockfile을 바꾸지 않으며, 환경 설치 문제를 앱 코드 실패로 보고하거나 빌드 경계를 넓혀 우회하지 않는다.
- **보강 (2026-11-12)**: 다른 작업 트리의 `node_modules`를 심볼릭 링크로 빌려 쓴 고등부 앱에서 `next dev`(Turbopack)가 `Symlink [project]/node_modules is invalid`로 바로 끝났다. 화면만 잠깐 확인할 때는 `npx next dev --webpack -p <포트>`와 `npm run build`(이미 `--webpack`)가 링크를 그대로 받아 통과했다. 링크를 지우거나 `npm ci`로 남의 설치를 바꾸지 않았다.
- **보강 (2026-12-15)**: 고등부 공용 체크아웃의 `highschool-app/node_modules`는 Supabase 이관 전 설치라 `@supabase/supabase-js`가 없다. 이 폴더를 링크로 빌린 작업 트리에서 `npx tsc --noEmit`이 `src/lib/supabaseAuth.ts`의 `Cannot find module '@supabase/supabase-js'`로 실패했다. 코드 탓이 아니다. 링크를 지우고 작업 트리의 `highschool-app`에서 `npm ci`를 한 뒤 다시 돌리면 0 errors와 전체 테스트 통과가 나온다. 타입 검사·테스트 전에는 빌리지 말고 처음부터 `npm ci`를 한다.

### 소스 전수 감사는 import 스캔 후 필요한 AST만 만든다 (2026-09-06)
- **접근법**: 찬양팀 소스 추가 후 기존 Firebase 쓰기 감사 테스트가 전체 파일 AST 생성으로 5초 제한을 넘었다. 전체 파일 열거는 유지하고 TypeScript `preProcessFile`로 import를 먼저 읽어 Firebase Database를 참조하는 파일만 기존 AST 검사에 전달했다. 좁은 검사 실행은 531ms로 통과했다.
- **재사용 규칙**: 감사 테스트 속도를 위해 검사 대상이나 시간 제한부터 완화하지 않는다. 문자열 검색과 달리 이스케이프된 모듈 이름도 해석하는 파서를 사용하고, 실제 쓰기 호출·namespace·push 판정은 그대로 유지한다.

### shallow clone은 프로젝트 나이를 조용히 속인다 (2026-09-02)
- **접근법**: 저장소 이력을 근거로 "이 시스템은 2개월 됐다"고 보고했다가 사용자에게 정정당했다. 원인은 원격 세션의 클론이 shallow(`.git/shallow` 존재, 커밋 50개)여서 `git log --reverse`의 첫 커밋이 **진짜 첫 커밋이 아니었던** 것. ① `git log --oneline | wc -l`과 `ls .git/shallow`로 깊이를 먼저 확인한다 → ② `git fetch --unshallow`로 전체(534커밋)와 태그를 받는다 → ③ 그래도 저장소보다 앞선 시대가 있으면 코드 안의 화석으로 복원한다: 첫 커밋의 `package.json` 세대 차이(한 앱만 firebase ^10.8/Next 15/React 18 = 나머지와 다른 세대), 패키지명 접미어(`-next`), 문서에 적힌 의존 방향("A가 관리하는 데이터를 B가 읽기 전용으로 소비" → A가 먼저), 첫 커밋에 함께 들어온 메모 폴더(`.context/`)의 세션 날짜.
- **판단 질문**: 커밋 날짜만으로 파일 생성 시점을 단정하지 않았다 — shallow에서는 모든 파일이 "가장 오래된 보이는 커밋"에 생긴 것처럼 보인다(실제로 이 착각으로 통합 당일 생성된 파일과 그 이전 파일을 구분하지 못했다). npm 버전으로 절대 날짜를 추정하지도 않았다 — 상대 순서만 신뢰하고 절대 시점은 "추정"으로 표기했다.
- **재사용 규칙**: 저장소 이력을 근거로 나이·규모·변화율을 말하기 전에 **깊이를 먼저 확인**한다. 그리고 "첫 커밋의 파일 수"를 항상 함께 잰다(`git ls-tree -r --name-only <첫커밋> | tr -d '"' | grep -cE '\.(ts|tsx)$'`) — 첫 커밋에 코드가 이미 많으면 그 저장소는 **개발 시작점이 아니라 통합 시점**이다. 한글·공백 폴더명이 있으면 `git ls-tree` 출력이 따옴표로 감싸여 확장자 grep이 0을 반환하니 `tr -d '"'`를 반드시 붙인다(이 함정으로 "첫 커밋 코드 0개"라는 잘못된 수치를 한 번 냈다).

### 두 CSS 계보가 합쳐진 앱에서 !important를 늘리지 않고 다크를 고치는 법 (2026-09-02)
- **접근법**: 통합 앱의 다크 모드가 토큰 재정의가 아니라 유틸리티 강제 치환(`[data-theme="dark"] :where(.bg-white,…) { … !important }`)으로 돌아가는 이유를 찾았다. ① 먼저 **무엇이 실제로 리매핑되는지 실측**한다 — 디자인 문서는 "`bg-amber-50`을 쓰면 다크에서 튄다"고 했지만 `theme-compat.css`는 amber·emerald·blue·violet 계열을 모두 덮고 있었다(문서가 낡음). ② 진짜 위험군은 **Tailwind 임의값**(`bg-[#edf4ff]`)이다 — 리매핑 셀렉터 목록에 들어갈 수 없어서 클래스별 `!important` 덮어쓰기를 부른다. ③ 임의값을 화면에서 걷어내 `--domain-*` 의미 토큰 + 컴포넌트 클래스로 옮기면, 다크가 토큰 재정의만으로 따라오고 그 `!important`들이 **필요 없어져서 지워진다**(5개 제거). ④ 컴포넌트 규칙은 `globals.css`가 아니라 표면 파일(`portal-surfaces.css`)에 둔다 — 그 파일 머리에 이미 "globals는 토큰과 기반만"이라는 규약이 적혀 있었다. ⑤ 재발을 막는 계약 테스트를 같은 커밋에 넣는다(TSX의 `[#hex]` 0건, 도메인 토큰이 라이트·다크 양쪽에 존재).
- **판단 질문**: `.input`을 `@layer components`로 옮기는 "근본 수정"은 하지 않았다 — `globals.css`에 `@layer`가 하나도 없어서, 한 클래스만 레이어에 넣으면 **레이어 없는 규칙이 레이어를 이기는** CSS 캐스케이드 규칙 때문에 오히려 모든 유틸리티에 지게 된다. 폼 66곳을 실제 화면으로 확인할 수 없는 환경에서 손댈 작업이 아니다. 리매핑 목록을 늘리는 방향도 택하지 않았다 — 증상을 한 줄씩 늘릴 뿐 임의값이 계속 들어오는 것을 막지 못한다.
- **재사용 규칙**: 다크가 안 맞는 화면을 만나면 리매핑 목록에 색을 추가하지 말고, **그 색이 임의값인지 팔레트 유틸리티인지 먼저 가른다**. 임의값이면 토큰으로 옮기는 것이 유일한 근본 수정이고, 그 과정에서 기존 `!important`가 줄어드는지로 수정이 맞았는지 검증한다. 그리고 문서가 "이 색은 위험하다"고 말할 때 **코드에서 그 목록을 직접 확인**한다 — 이 저장소에서 실제로 문서가 낡아 있었다.

### 서명 없는 .app을 바탕화면 실행기로 쓰면 게이트키퍼가 간헐 차단한다 (2026-07-08)
- **접근법**: ① osacompile로 만든 .app이 `open` 시 error -10810으로 간헐 실패 → ② `spctl -a -vv <앱>`으로 검증하니 `rejected`(ad-hoc 서명이 원인) 확인 → ③ .app을 버리고 이미 검증된 셸 스크립트(`AgentOS.command`)에 Finder 별칭을 걸어 대체 → ④ 서버 kill 후 별칭 open을 3회 반복해 재현성 확인.
- **판단 질문**: xattr 격리 해제(`xattr -cr`)나 codesign 재서명은 하지 않았다 — 격리 속성이 없는데도 rejected였고(원인은 서명 자체), 재서명은 Apple Developer 계정 없이는 근본 해결이 아니며 macOS 업데이트마다 재발 위험이 있어서. lsregister 재등록은 일시적으로만 통했다(신뢰 불가).
- **재사용 규칙**: 이 맥에서 더블클릭 실행기가 필요하면 .app 번들을 만들지 말고 `.command` 스크립트 + Finder 별칭(`make new alias file`)을 쓸 것 — 게이트키퍼 대상이 아니라서 안정적이다.

### 운영 DB에 안 쓰고도 파괴적 UI 흐름(확인창 카운트)까지 라이브 검증하는 법 (2026-07-08)
- **접근법**: 이가드 큐싯 재임포트(블록 삭제/갱신) 개선을 배포 후 프로덕션에서 검증해야 했는데, 실제 임포트는 운영 큐싯을 바꾼다. ① 배포 확정은 `/api/version`의 buildId를 `git rev-parse HEAD`와 대조(Vercel CLI 토큰이 만료돼 API가 막혀도 이 방법은 됨) → ② 크롬 MCP(사용자가 이미 로그인된 라이브 탭)에서 기획 화면 진입 → ③ 임포트 textarea에 **매칭 안 되는 시각(05:00)의 1행 샘플**을 붙여넣어 미리보기·새 버튼을 노출(로컬 state, DB 미변경) → ④ "시트 기준 정리" 클릭으로 `uiConfirm` 확인창을 띄우면 **실제 라이브 스케줄과 대조한 카운트**("유지 0·신규 1·삭제 22")가 그대로 나온다 — reconcile이 프로덕션 데이터로 맞게 도는지까지 증명됨 → ⑤ **취소**로 종료(쓰기 0).
- **판단 질문**: dev 서버(preview)로는 검증 불가 — 같은 프로덕션 Firebase를 쓰지만 Google OAuth를 헤드리스로 통과 못 해 인증 뒤 화면에 못 들어간다. 그래서 사용자가 로그인해 둔 크롬 탭을 재사용했다. 실제 임포트(확인 클릭)는 절대 누르지 않고 확인창 텍스트만 캡처했다 — 확인창은 마지막 게이트라 취소 시 부작용이 없다.
- **재사용 규칙**: 로그인 벽 뒤 프로덕션 UI를 검증할 땐 (a) 배포 확정은 buildId 대조, (b) 파괴적 동작은 "매칭 안 되는 더미 입력 → 확인창 카운트 확인 → 취소"로 DB를 건드리지 않고 로직·문구를 증명한다. 순수 로직은 유닛 테스트로 이미 고정하고, 라이브에선 "확인창까지"만 간다.

### 구글시트·Docs를 claude-in-chrome으로 읽을 때 스크롤·키 입력이 안 먹는 문제 (2026-07-10)
- **접근법**: 구글 시트/Docs는 캔버스 렌더링이라 `get_page_text`로 본문이 안 나오고, 그리드 위 `scroll`(휠)과 `Page_Down`/`cmd+Down` 키도 시트 그리드에 전달되지 않아 화면이 안 움직인다. ① 한두 구간을 눈으로 확인할 때는 **이름박스(Name Box, 좌상단 셀주소 입력칸, 대략 (55,139))를 클릭 → "A40" 타이핑 → Return**으로 원하는 행에 점프한 뒤 스크린샷으로 읽는다(25행 단위 점프가 적당). 마지막 행 번호는 아무 셀 클릭 후 `cmd+Down` 한 번(이건 셀 선택 상태에선 동작)으로 확인. ② 여러 문서의 모든 탭을 감사할 때는 로그인된 Chrome 탭을 `browser-client.mjs`로 열고 `tab.content.exportGsuite("xlsx")`로 읽기 전용 XLSX를 임시 내보낸다. `openpyxl.load_workbook(..., read_only=True, data_only=False)`로 `worksheets` 전체를 순회해 탭 이름·숨김 상태·사용 범위·비어 있지 않은 모든 셀·수식·체크박스를 집계하고, 빈 탭까지 결과에 포함한다. ③ Docs는 문서 영역 좌표에서 `scroll`이 동작하므로 스크롤+스크린샷 반복으로 읽는다(페이지 표시 "2/4"로 위치 추적).
- **판단 질문**: 첫 탭이나 화면에 보이는 셀만 읽지 않는다 — 여러 탭 사이에 큐시트·대본·역할·물품처럼 서로 다른 진실이 흩어져 있어 구조 판단이 왜곡된다. 익명 CSV URL도 사용하지 않는다 — 탭 하나만 내려오고 비공개 시트 인증이 끊길 수 있다. XLSX 내보내기는 원본을 수정하지 않으며 모든 시트 구조를 보존하므로 전수 감사에 적합하다. Gemini 요약도 원문 전수 확인 목적에는 쓰지 않는다.
- **재사용 규칙**: 구글 시트 전수 감사는 `exportGsuite("xlsx") → worksheets 전부 열거 → 모든 비어 있지 않은 셀 집계 → 탭별 목적 분류 → 원본 문서별 탭 목록과 빈 탭까지 보고` 순서로 한다. 화면 일부 확인만 필요할 때 이름박스 점프를 쓰고, `get_page_text`·Page_Down을 구글 오피스 본문 추출 수단으로 쓰지 않는다.

### Vercel 생성물이 남은 Next.js 앱의 전체 lint는 소스 오류처럼 실패한다 (2026-07-11, 보강 2026-09-05)
- **접근법**: ① `npm run lint`가 수천 건을 내면 첫 오류의 경로가 `src/`인지 `.vercel/output/`인지 먼저 분리한다 → ② `npx eslint src`(테스트·스크립트가 있으면 경로 추가)로 실제 소스만 다시 검사한다 → ③ `npm run build`를 lint와 분리 실행해 빌드 가능 여부를 확인한다 → ④ `eslint.config.mjs`의 `globalIgnores`에 `.vercel/**`가 빠졌는지 대조한다.
- **판단 질문**: 생성된 `.vercel/output`을 삭제해 검증을 통과시키지 않았다 — 사용자 산출물을 지우지 않아야 하고, 삭제는 다음 Vercel 빌드 뒤 같은 실패가 재발해 설정 결함을 가린다. 수천 건의 번들 경고도 앱 소스 결함으로 집계하지 않았다.
- **재사용 규칙**: Vercel을 쓰는 앱의 lint가 생성물을 읽으면 소스 한정 lint로 진위를 확인하고, 근본 수정은 ESLint ignore에 `.vercel/**`를 추가하는 것으로 제안한다.
- **2026-09-05 보강**: `highschool-app/.auth/chrome-profile`의 Google 생성 JS도 같은 실패를 만든다. 기본 `npm run lint`의 실패를 먼저 기록한 뒤 `npm run lint -- --ignore-pattern '.auth/**'`로 해당 생성물만 제외하면 앱 소스·테스트·스크립트 검사 범위를 유지할 수 있다. `.gitignore`의 `.auth/`가 ESLint 제외를 대신한다고 가정하지 말고, 인증 상태를 지우거나 원래 품질 관문까지 통과했다고 보고하지 않는다.

### artifact-tool로 가져온 PPT 도형을 이미지로 바꿀 때 위치가 좌상단으로 튀는 문제 (2026-07-13)
- **접근법**: ① `PresentationFile.importPptx()`로 가져온 캡처 안내 도형을 찾아 `shape.position`을 이미지 `position`에 복사했더니 좌상단에 축소 삽입되는 현상을 렌더링으로 확인 → ② `Object.getOwnPropertyNames()`와 실제 값 출력으로 가져온 도형의 `position`은 비어 있고 `frame`/`pixelRect`에만 `{left, top, width, height}`가 있음을 확인 → ③ 안내 도형을 `delete()`한 뒤 `shape.frame`을 복사해 `slide.images.add({ position: frame, ... })`로 다시 삽입 → ④ LibreOffice 렌더링과 `check_template_fidelity.mjs`로 14장 전체를 확인.
- **판단 질문**: 원본 PPTX를 직접 OOXML 수정하거나 `python-pptx`로 우회하지 않았다 — 프레젠테이션 스킬의 artifact-tool 단일 경로와 템플릿 복제·편집 계약을 깨고, 도형 스타일·마스터·편집 가능성을 손상할 수 있기 때문이다.
- **재사용 규칙**: artifact-tool로 import한 PPT 도형의 실제 좌표를 재사용할 때는 `shape.position`을 믿지 말고 `shape.frame`을 실측해 이미지/도형의 `position`에 넣고, 최종 PPTX를 다시 렌더링해 위치를 검증한다.

### artifact-tool로 가져온 PPT의 여러 문단과 제목을 안전하게 치환하는 법 (2026-07-13)
- **접근법**: ① 가져온 텍스트 상자 전체의 줄바꿈 문자열을 `shape.text.replace(old, new)`로 한 번에 바꿨더니 제목만 바뀌고 글머리표 문단은 남는 현상을 렌더링으로 확인 → ② 기존·새 문구를 줄 단위로 나눈 뒤 각 줄에 `shape.text.replace(oldLine, newLine)`를 적용해 문단별 글머리표·서식을 보존 → ③ 제목 앞부분이 LibreOffice 렌더링에서 사라지는 상자는 공통 접두어 전체를 다시 쓰지 않고 바뀌는 뒷부분만 치환 → ④ artifact-tool PNG와 LibreOffice PNG를 각각 14장 전수 확인하고 `check_template_fidelity.mjs`로 구조를 검증.
- **판단 질문**: 여러 문단 상자에 `shape.text = newText`를 사용하지 않았다 — 글머리표·문단 간격·강조색을 한꺼번에 잃을 수 있다. artifact-tool 미리보기만 믿지도 않았다 — 일부 제목의 접두어 손실은 실제 PowerPoint 계열 렌더러에서만 드러났다.
- **재사용 규칙**: import한 PPT 텍스트는 한 줄씩 `shape.text.replace()`하고, 복합 서식 제목은 공통 접두어를 보존한 채 변하는 뒷부분만 교체한 다음 artifact-tool과 LibreOffice 두 렌더러로 확인한다.

### 로그인 벽 뒤 웹앱 화면을 PPT용 정확한 비율로 캡처하는 법 (2026-07-17)
- **접근법**: ① PPT의 잘림 원인을 먼저 실측 — 이미지 비율(0.462) ≠ 프레임 비율(0.492)에 srcRect(t/b 3020, 상하 3% 크롭)로 강제 맞춤돼 있었음 → ② 로그인된 실제 크롬(claude-in-chrome)에서 같은 출처 iframe(390×793)을 페이지에 주입해 프레임 비율에 딱 맞는 뷰포트 확보 → ③ CDN에서 html-to-image를 iframe 문서에 주입, toCanvas로 본문 전체(1x)·탭바를 각각 렌더해 캔버스에서 크롭+합성 → ④ 최종 6장을 세로 스프라이트 1장으로 합쳐 **단 1회 다운로드** 후 PIL로 슬라이스 → ⑤ pptx 미디어 바이트 교체 + srcRect 제거, zip -XrD로 재패킹(디렉터리 엔트리 금지), 파트 수 원본 대조.
- **판단 질문**: localhost 수신 서버(fetch/form POST)로 전송하지 않았다 — 크롬 PNA가 https 페이지→127.0.0.1 요청을 프리플라이트에서 막는다(OPTIONS에 Access-Control-Allow-Private-Network를 줘도 최신 크롬은 차단). base64를 JS 반환값으로 조각 전송하지도 않았다 — 확장의 데이터 유출 가드가 [BLOCKED]로 막는다. 뷰포트 리사이즈(resize_window·osascript)도 신뢰하지 않았다 — inner 크기가 안 바뀌는 함정 재확인.
- **재사용 규칙**: 브라우저에서 파일을 꺼낼 땐 ①합성까지 페이지 안 캔버스에서 끝내고 ②결과를 스프라이트 1장으로 만들어 a.click() 1회 다운로드(다중 다운로드 차단 회피, 막히면 사용자에게 주소창 차단 아이콘 허용 1클릭 요청) ③fixed 요소는 본문 렌더에 뷰포트 위치로 박히므로 visibility:hidden으로 빼고 별도 캡처(단독 캡처 시 style:{position:"static"} 오버라이드 필수 — 아니면 빈 캔버스).

### Vercel Root Directory가 설정된 모노리포 앱을 CLI로 수동 배포하는 법 (2026-07-20, 보강 2026-07-22)
- **접근법**: 1→ 앱 폴더에서 `npx vercel --prod --yes`가 `iguard-app/iguard-app`을 찾으며 실패하면 Vercel 프로젝트의 원격 Root Directory와 로컬 작업 경로가 중복된 것으로 판정한다. 2→ 저장소 루트에서 `npx vercel deploy . --prod --yes --project <projectId> --scope <teamId> --dry --format=json`을 실행해 `basePath`와 감지된 Next.js 루트를 확인한다. 3→ 같은 명령에서 `--dry --format=json`만 제거해 배포한다. 프로젝트 플래그 대신 기존 링크를 재사용해야 하면 앱의 `.vercel/project.json`에서 `projectId`·`orgId`만 복사한 임시 루트 `.vercel/project.json`을 만들고 저장소 루트에서 배포한 뒤 즉시 삭제한다. 4→ `npx vercel ls <project>`의 Production `Ready`와 운영 별칭을 확인하고, 로그인된 운영 탭을 새로고침해 핵심 화면 로드를 검증한다.
- **판단 질문**: Vercel 대시보드의 Root Directory를 임시로 지우거나 앱 소스를 이중 디렉터리로 복사하지 않는다. 전자는 Git 자동배포 설정을 깨뜨리고, 후자는 잘못된 소스·환경변수로 배포할 위험이 있다. 저장소 루트 드라이런 없이 바로 업로드하지도 않는다. 다른 앱과 대용량 산출물이 입력에 섞이는지 먼저 확인해야 하기 때문이다.
- **재사용 규칙**: 원격 Root Directory가 앱 폴더로 지정된 모노리포의 수동 Vercel 배포는 저장소 루트에서 프로젝트 ID와 팀 ID를 명시하고, 반드시 드라이런 → 운영 배포 → inspect/HTTP 확인 순서로 실행한다.

### `vercel --prod`만 "Not authorized"로 실패할 때 (로그인은 멀쩡한데 배포만 막힘) (2026-08-14)
- **접근법**: 1→ `npx vercel --prod --yes`가 `{"status":"error","reason":"deploy_failed","message":"Not authorized"}`만 뱉으면 **로그인 만료로 단정하지 말고** `npx vercel whoami`를 먼저 실행한다. 계정 이름이 정상 출력되면 인증이 아니라 **스코프 문제**다. 2→ `npx vercel project ls`로 대상 프로젝트가 현재 스코프에서 보이는지 확인한다. 보이면 CLI는 접근 가능하지만 배포 명령만 다른 스코프로 해석되고 있는 것이다. 3→ `npx vercel teams ls`로 팀 **슬러그**를 얻는다(`highschool-app/.vercel/project.json`의 `orgId`는 `team_...` 내부 ID라 `--scope`에 그대로 넣으면 안 된다). 4→ `npx vercel --prod --yes --scope <팀슬러그>`로 재실행한다. 5→ `curl -s https://woorihigh-app.vercel.app/api/version`의 `buildId`를 `git rev-parse HEAD`와 대조해 별칭이 새 빌드를 가리키는지 확인한다.
- **판단 질문**: `vercel login`을 다시 하지 않았다 — `whoami`가 성공하는데 재로그인하면 원인을 못 찾은 채 토큰만 갈아치우고, 실패가 재현될 때 같은 자리에서 다시 막힌다. `.vercel/project.json`을 지우고 `vercel link`를 새로 하지도 않았다 — 링크는 정상이었고, 다시 걸면 프로젝트를 잘못 고르거나 새 프로젝트를 만들 위험이 있다. 원인은 링크가 아니라 **배포 명령의 기본 스코프 해석**이었다.
- **재사용 규칙**: Vercel 배포가 "Not authorized"로 실패하면 `whoami` → `project ls` → `teams ls` 순으로 3줄 확인한 뒤 `--scope <팀슬러그>`를 붙여 재실행한다. 재로그인·재링크는 이 3줄이 전부 실패했을 때만 한다.

### 수련회 학부모 문자 명단을 운영 DB와 출석부 기준으로 안전하게 갱신하는 법 (2026-07-20)
- **접근법**: ① Firebase CLI의 읽기 전용 조회로 `retreats/{retreatId}/participants`, `cellColors`, `partialAttendances`와 `classes/{year}`를 각각 JSON으로 저장 → ② `participant.studentId`를 `${부}_${rawStudentId}` 형태의 출석부 학생 키에 연결하고, 실패할 때만 부·학년·반·이름의 유일 일치로 보완 → ③ 빨간색 취소자는 제외하고 `classes/{year}/*/students/*/pphone`을 학부모 연락처의 최우선 값으로 사용 → ④ 당일참석·후발대·선복귀를 날짜별 참석 여부로 변환해 1일차·2일차 번호를 중복 제거 → ⑤ `@oai/artifact-tool`로 원본 XLSX의 값만 갱신하고 부분참 행 강조를 다시 적용한 뒤, 결과 XLSX를 재임포트해 행 수·추가/제외 명단·번호 중복·수식 오류·렌더링을 검증.
- **판단 질문**: `participants/*/phone`을 곧바로 학부모 번호로 쓰지 않았다 — 신청자 본인 연락처일 수 있어 출석부의 `pphone`과 의미가 다르다. 운영 DB에 정리 결과를 다시 쓰거나 취소자를 삭제하지도 않았다 — 이 작업의 산출물은 문자 발송용 엑셀이며, 읽기 전용 대조만으로 충분하다.
- **재사용 규칙**: 수련회 학부모 문자·보험 명단은 활성 참가자 집합을 행정 DB에서 만들되 연락처는 출석부 `pphone`을 우선하고, 부분참을 날짜별로 계산한 뒤 최종 파일을 재임포트해 인원·중복·누락 0건을 증명한다.

### artifact-tool로 대량 명찰 PPT를 원본 서식 그대로 만드는 법 (2026-07-21)
- **접근법**: ① 원본 PPTX를 `inspect_template_deck.mjs`로 검사해 페이지당 4개 명찰과 `조·부서/학년/반·이름` 텍스트 상자 이름·서체·크기를 기록 → ② 읽기 전용 Firebase 조편성에서 빨간 취소자를 제외하고 후기 등록 조원까지 포함한 명단을 만든 뒤 4명씩 60장으로 분할 → ③ `prepare_template_starter_deck.mjs`로 원본 1번 슬라이드만 60장 복제하고 `PresentationFile.importPptx()`로 가져와 기존 12개 텍스트 상자만 `shape.text.replace()` → ④ 모든 허용 텍스트 상자에 `wrap="none"`, `autoFit="shrinkText"`, 원본 bbox 재설정을 적용해 5글자 이름과 긴 부서/학년/반을 한 줄로 유지하고, 10조는 54pt·11조는 58.67pt로 축소 → ⑤ 60장 PNG 전수 육안검사, `slides_test.py`, `check_template_fidelity.mjs`, LibreOffice PDF 변환으로 텍스트·오버플로·원본 충실도·호환성을 검증.
- **판단 질문**: `python-pptx`나 OOXML 직접 수정은 사용하지 않았다 — 원본의 Yeongdeok Snow Crab 실행 서식과 배경·절취선·마스터를 손상할 위험이 있다. `resizeShapeToFitText`도 그대로 두지 않았다 — 긴 이름이나 메타데이터에서 상자 높이가 2배 이상 늘어나 겹침이 발생하므로 기존 bbox 안에서만 축소해야 했다.
- **재사용 규칙**: 4칸 명찰처럼 대량 반복되는 PPT는 원본 슬라이드를 필요한 수만큼 복제하고 기존 텍스트 상자만 치환하며, 긴 값은 `wrap=none + autoFit=shrinkText + 원본 bbox 복원`으로 처리한 뒤 모든 페이지를 두 렌더러와 구조 검사기로 확인한다.

### 로그인된 Chrome으로 구글시트 응답↔출석부 대량 대조·갱신하는 법 (2026-07-22)
- **접근법**: ① claude-in-chrome에서 각 시트를 페이지 컨텍스트로 열고 `fetch(/gviz/tq?tqx=out:csv&sheet=<탭이름>)`(same-origin, credentials:include)로 CSV를 읽는다 — `sheet=` 이름 조회가 gid 없이 가능. ② 전화번호는 `숫자만` 비교해 하이픈 형식차를 변경으로 오탐하지 않고, 응답값은 `010-XXXX-XXXX`로 정규화하되 11자리·010 아닌 값(020-, 0101-, 깨진 값)은 오타로 분류해 제외. ③ 매칭은 부(1부/2부)→스프레드시트, 학년+반→탭, 이름→학생. ④ 쓰기는 셀별로 JS로 이름상자(`#t-name-box`)에 주소 넣고 Enter 이벤트로 이동→`#t-formula-bar-input`.textContent로 기존값 읽어 예상 기존값과 대조(게이트)→일치할 때만 claude-in-chrome `type`으로 실제 키입력→직후 재확인. ⑤ 마지막에 gviz 재조회로 전건 교차검증.
- **판단 질문**: gviz CSV의 행번호를 셀 주소로 쓰지 않았다 — gviz는 세로 병합된 2행 주소를 1행으로 접어서 학생마다 실제 시트행과 어긋난다(그대로 C35에 쓰면 주소 병합셀을 덮어씀). 대신 시트가 헤더 3행+학생당 고정 4행 템플릿이라는 점을 이용해 `전화행 = 4×순번(A열) + 1`로 실제 행을 계산하고 기존값 대조로 이중 확인. `export?format=csv&gid=`는 리다이렉트로 fetch가 CORS 차단(Failed to fetch)돼 못 씀. 탭 전환은 `el.click()`이 안 먹어서 pointerdown→mousedown→pointerup→mouseup→click 풀 시퀀스를 dispatch해야 hash(gid)가 갱신됨. 응답 오타는 임의 교정하지 않고 사용자 승인대로 건너뜀.
- **재사용 규칙**: 구글시트에 자동으로 값을 쓸 땐 항상 (1) 실제 시트 행을 병합 무관하게 확정하고 (2) 쓰기 직전 기존값이 예상과 일치하는지 셀을 읽어 게이트하고 (3) 쓴 직후+마지막에 재조회로 검증한다. 첫 쓰기가 이름상자로 새는 포커스 이슈가 있으니 페이지 로드 후 첫 셀은 claude-in-chrome로 이름상자를 직접 클릭·입력해 그리드 포커스를 워밍업한다.

### 로그인 벽 뒤의 공용 확인창 a11y를 실제 구동해 검증하는 법 (2026-07-27)
- **접근법**: ① 검증 대상이 `UIContext`의 `uiConfirm`처럼 앱 전역 공용 UI인데 호출 지점이 모두 Google OAuth 뒤에 있으면, `retreat-app/src/app/<임시라우트>/page.tsx`에 `useUI()`만 쓰는 최소 페이지(버튼+결과 표시)를 만들어 로그인 없이 마운트한다. ② `preview_start`로 dev 서버를 띄우고 `javascript_tool`로 열기 버튼을 클릭한 뒤 `document.querySelector('[role="dialog"]')`에서 `role`·`aria-modal`·`aria-labelledby`와 `document.activeElement`를 읽어 초기 포커스를 확인한다. ③ 포커스 트랩은 `activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Tab',bubbles:true,cancelable:true}))`를 4~5회 반복하며 `activeElement.textContent` 시퀀스를 모아 `취소→확인→취소…` 순환과 이탈 없음을 확인한다(Shift+Tab은 `shiftKey:true`). ④ ESC는 dialog 종료·프로미스 반환값(화면에 찍은 결과 텍스트)·`activeElement.id`가 열기 버튼으로 복원됐는지 3개를 함께 본다. ⑤ 검증이 끝나면 임시 라우트를 삭제하고 `npm run build` 라우트 목록에 남지 않았는지, `git status`에 잔여 파일이 없는지로 이중 확인한다.
- **판단 질문**: jsdom+@testing-library를 추가하지 않았다 — 의존성 최소 유지 규칙상 새 패키지는 사용자 승인이 필요하고, 이 검증은 실제 브라우저 포커스 이동이 핵심이라 jsdom이 오히려 신뢰도가 낮다. 임시 라우트 폴더를 `__a11y-check`로 만들지도 말 것 — **Next.js App Router는 `_`로 시작하는 폴더를 private folder로 보고 라우팅에서 제외해 404가 난다**(실제로 밟음). `tmp-a11y-check`처럼 밑줄로 시작하지 않는 이름을 쓴다. 확인창에 backdrop 클릭 닫기를 추가하지도 않았다 — 파괴적 확인창은 실수 클릭으로 닫히면 안 된다.
- **재사용 규칙**: 전역 공용 UI를 고쳤는데 실제 호출 지점이 인증 뒤라면 임시 최소 라우트로 그 UI만 떼어내 브라우저에서 구동 검증하고, 검증 후 삭제를 build 라우트 목록과 `git status` 두 곳으로 확인한다. 모달 키보드 처리는 오버레이 `onKeyDown`이 아니라 `document` capture 리스너로 붙이고, `setState` 업데이터 안에서는 절대 promise resolve 같은 부수효과를 실행하지 않는다(StrictMode 이중 호출).

- **CSS만 검증할 때의 더 싼 방법 (2026-08-29 보강)**: 검증 대상이 *로직이 아니라 스타일*(대비·터치 높이·줄바꿈)이면 임시 라우트를 만들 필요도 없다. `preview_start`로 dev 서버를 띄운 뒤 로그인 없이 열리는 랜딩에서 `javascript_tool`로 대상 클래스의 마크업만 `document.body`에 임시 주입하고(`id="__probe"`), `getComputedStyle`로 `minHeight`·색·배경을 읽어 대비비를 계산한 다음 `document.getElementById('__probe').remove()`로 지운다. 라이트·다크는 `documentElement.setAttribute('data-theme', ...)`로 전환해 각각 잰다. **함정**: 전환 직후 바로 `getComputedStyle`을 읽으면 CSS `transition` 중간값이 잡혀 대비가 엉터리로 나온다(실제로 chipBg가 라이트 값 그대로 읽혀 1.03:1이 나왔다) — 테마를 바꾼 뒤 2초 기다렸다가 잰다. 로직은 유닛 테스트가 이미 고정하므로, 이 방법으로 스타일만 실측하면 로그인 벽을 우회할 이유가 없다.

### 인앱 브라우저(카톡) "무한 로딩"의 정체 — location.href에 현재 주소를 재대입한 것 (2026-07-29)
- **접근법**: ① 증상이 "무한 로딩"이면 네트워크·인증이 아니라 **리로드 루프**를 먼저 의심하고, 마운트 시 `window.location.href`에 대입하는 코드를 찾는다(`grep -rn "location.href =" src/`). ② `iguard-app/src/components/InAppBrowserGuard.tsx`에서 대입하는 값이 같은 effect 안에서 `window.location.href`로 읽어둔 **현재 주소 자기 자신**임을 확인한다 — iOS 카카오톡 웹뷰는 이 대입으로 외부 브라우저를 열지 않고 같은 페이지를 리로드하므로, 리로드 → effect 재실행 → 재대입의 무한 루프가 되고 `setTimeout`으로 띄우려던 폴백 안내 UI는 영원히 도달하지 못한다. ③ 판정·이동 전략을 화면에서 떼어내 순수 함수(`iguard-app/src/lib/inAppBrowser.ts`의 `escapeStrategyFor(ua, currentUrl)`)로 옮기고, **이동 주소가 현재 주소와 같으면 무조건 안내(guide)로 강등**하는 불변식을 넣는다. ④ 플랫폼별로 실제 동작하는 수단만 쓴다 — 안드로이드는 `intent://…#Intent;scheme=https;package=com.android.chrome;end`, iOS 카카오톡은 `kakaotalk://web/openExternal?url=<encoded>`, 그 외 iOS 인앱(인스타·네이버·라인)은 신뢰할 스킴이 없으므로 **자동 이동 없이 안내만** 한다. ⑤ 세션당 자동 이동을 1회로 제한하는 `shouldAttemptEscape(sessionStorage)`를 두어, 외부 브라우저가 같은 주소로 되돌아와도 루프가 생기지 않게 한다. ⑥ `__tests__/inAppBrowser.test.ts`에 "어떤 인앱 UA에서도 targetUrl !== currentUrl"을 회귀 테스트로 고정한다.
- **판단 질문**: 실기기 카카오톡이 없다고 검증을 미루지 않았다 — UA 문자열은 순수 입력이라 전략 선택은 단위 테스트로 완결되고, 남는 불확실성(스킴이 실제로 외부 브라우저를 여는가)만 실기기 확인 대상으로 분리해 보고했다. `<a href={현재주소} target="_blank">` 폴백은 유지하지 않았다 — 인앱 웹뷰에서는 새 탭도 같은 인앱에서 열려 아무 효과가 없으므로, 스킴 버튼과 링크 복사로 교체했다. iOS 전용 `x-safari-https://` 같은 비공식 스킴은 쓰지 않았다 — 동작이 iOS 버전·웹뷰마다 갈려서, 실패 시 조용히 안내로 떨어지는 편이 안전하다.
- **재사용 규칙**: 브라우저에서 "무한 로딩"을 만나면 마운트 시 `location.href`(또는 `location.replace`) 대입부터 찾고, 대입 대상이 현재 주소와 같아질 수 있는 경로를 전부 막는다. 인앱 브라우저 탈출은 화면이 아니라 순수 함수로 분리해 "현재 주소로는 절대 이동하지 않는다"를 테스트로 고정하고, 확실한 수단이 없는 플랫폼은 자동 이동 대신 안내 UI를 보여준다.

### 통합 앱 전환 뒤 레거시 Firebase·Vercel 앱을 안전하게 종료하는 법 (2026-08-05)
- **접근법**: ① 삭제 직전 커밋에 복구 태그를 만든다 → ② `firebase apps:list`, `firebase hosting:sites:list`, `vercel project ls`와 각 앱 환경변수의 Firebase App ID를 대조한다 → ③ 공유 RTDB와 같은 Firebase Web App 등록을 쓰는지 확인한다 → ④ 레거시 Vercel 프로젝트와 전용 Firebase Hosting 사이트만 삭제하고, 공유 Firebase Web App 등록은 이름만 통합 앱 기준으로 바꿔 보존한다 → ⑤ 레거시 URL 404, 통합 URL 200, 통합 `/api/version`과 Git HEAD 일치를 확인한다 → ⑥ 소스 디렉터리를 `git rm`하고 운영 문서·실행 설정·인수인계를 함께 갱신한다.
- **판단 질문**: Firebase Web App 등록을 삭제하지 않았다 — `highschool-app`, `semester-app`, 레거시 앱이 같은 App ID를 사용했고 삭제하면 통합 앱 인증·DB 연결까지 끊길 수 있었다. RTDB 노드와 Rules도 삭제·배포하지 않았다 — 서비스 통합은 호스팅과 소스의 종료이지 운영 데이터의 폐기가 아니다.
- **재사용 규칙**: 레거시 웹앱 정리는 “배포 대상(Vercel/Hosting)·Firebase Web App 등록·공유 데이터”를 별도 자원으로 대조하고, 공유 App ID나 DB가 하나라도 확인되면 호스팅만 삭제하고 데이터 계층은 보존한다.

### Rules를 배포할 수 없는 앱에서 권한 역할을 3단계 → 6단계로 늘리는 법 (2026-08-06)
- **접근법**: ① 요구된 역할표(역할 × 영역 × 접근/수정)를 먼저 테스트 파일에 그대로 옮겨 계약으로 고정한다(`highschool-app/src/features/portal/accessPolicy.test.ts`의 `MATRIX`). ② **새 DB 노드를 만들지 않고** 기존 노드의 조합·기존 필드 확장으로 역할을 표현할 수 있는지 `attendance-app/database.rules.json`을 읽어 확인한다 — 여기서는 `admins/{uid}`(불리언), `retreatAdmins/{uid}`(객체 — `.validate` 없어 `role` 필드 추가 자유), `iguardMembers`+`iguardRoles`(validate가 `staff`/`team`만 허용)로 6가지를 모두 표현했다. ③ 다른 앱이 그 노드를 **어떻게 읽는지** 확인해 필드 추가가 안전한지 증명한다(`grep -rn "retreatAdmin" semester-app/src` → `!= null` 존재 확인만 → 호환). ④ 판정을 순수 함수 하나(`resolveMinistryRole`)로 만들고 두 AuthContext(통합·이가드)가 같은 함수를 쓰게 해 "화면마다 다른 결론"을 원천 차단한다. ⑤ 쓰기는 `planRoleAssignment`(순수, 필요한 변경만 계산, **부여 → 해제 순서**) + `applyRoleSteps`(실행)로 분리해 테스트 가능하게 한다. ⑥ Rules로만 가능한 항목(스탭의 `semesters` 읽기)은 구현을 멈추지 않고 코드로 완성한 뒤, 정확한 Rules 스니펫을 `.claude/HANDOFF.md`에 블로커로 남긴다.
- **판단 질문**: `portalRoles/{uid}` 같은 새 노드를 만들지 않았다 — 새 노드는 Rules에 `.read`/`.write`가 없어 즉시 권한 거부가 되고, Rules 배포는 학생 앱 전용이라 이 저장소에서 열 수 없다. `iguardRoles`에 `pastor`/`leader` 값을 넣지도 않았다 — Rules `.validate`가 `staff`/`team`만 허용해 쓰기가 거부된다. 화면에서 역할 문자열을 직접 비교하지도 않았다(`role === "staff"` 금지) — 권한이 늘 때마다 모든 컴포넌트를 다시 훑어야 한다.
- **재사용 규칙**: 권한 모델을 넓힐 때는 (1) 역할×영역 표를 테스트로 먼저 고정 → (2) Rules 파일을 읽어 "기존 노드 + 옵션 필드"로 표현 가능한 조합을 찾고 다른 앱의 읽기 방식으로 호환을 증명 → (3) 판정은 순수 함수 1개, 쓰기는 계획(순수)+실행 분리 → (4) Rules가 필요한 잔여 항목만 스니펫과 함께 인수인계에 블로커로 남긴다.

### 새로 만든 `*.vercel.app` 별칭이 SSO 로그인 화면(302)으로 막힐 때 (2026-08-06)
- **접근법**: ① `npx vercel alias set <배포URL> woorihigh-app.vercel.app`으로 별칭을 만든 직후 `curl -s -D - -o /dev/null https://woorihigh-app.vercel.app/api/version`으로 헤더를 확인한다. ② `HTTP/2 302` + `location: https://vercel.com/sso-api?...`이면 앱 버그가 아니라 **Deployment Protection**이 그 주소를 "배포 URL"로 취급하는 것이다(같은 배포를 가리키는 기존 운영 별칭은 200을 반환하므로 코드 문제가 아님을 곧바로 판별할 수 있다). ③ `npx vercel domains add woorihigh-app.vercel.app <projectId>`로 **프로젝트 도메인으로 등록**하면 보호가 풀린다(출력은 JSON hint뿐이라 성공 여부가 불분명 — 곧바로 curl로 재확인한다. `vercel domains ls`·`domains inspect`에는 vercel.app 서브도메인이 안 잡히는 게 정상). ④ 구 주소도 같은 배포에 `alias set`으로 남겨 기존 링크·북마크를 보존하고, `/api/version`의 `buildId`를 `git rev-parse HEAD`와 대조해 새 주소가 새 코드를 서브하는지 증명한다.
- **판단 질문**: 프로젝트의 Deployment Protection 자체를 끄지 않았다 — 프리뷰 배포 보호까지 함께 열려 로그인 없이 미공개 화면이 노출된다. 구 별칭을 삭제하지도 않았다 — 문서·카톡 공지에 뿌려진 주소가 죽는다(비용 0이므로 남겨 두는 편이 항상 낫다).
- **재사용 규칙**: `vercel.app` 주소를 바꿀 때는 `alias set` → **`domains add`로 프로젝트 도메인 등록** → `curl`로 200과 `buildId` 확인 → 구 주소도 같은 배포에 별칭으로 유지, 순서로 진행한다. 302 + `sso-api` 리다이렉트는 코드가 아니라 배포 보호 문제다.

### 화면의 `permission_denied at /<경로>` 배너 하나로 Rules 권한 공백을 확정하는 법 (2026-08-08)
- **접근법**: ① 배너에 찍힌 경로의 **최상위 노드**로 Rules를 찾는다(`grep -n '"semesters"' attendance-app/database.rules.json"`) — RTDB 규칙은 상위에서 아래로 상속되므로 `semesters/2026-2/sessions`가 거부되면 판정 주체는 `semesters` 노드의 `.read` 하나다. ② **리포 파일을 믿지 말고 배포된 실물을 읽는다**: `cd attendance-app && npx firebase database:get "/.settings/rules" --project woori-high` — 이 경로가 라이브 Rules 전문을 JSON으로 돌려주고, `firebase login:list`로 이미 인증돼 있으면 서비스 계정 없이 된다(`database:settings:get`은 `defaultWriteSizeLimit` 등만 받으므로 Rules 조회에 쓸 수 없다). ③ 앱 정책과 Rules를 **대조**한다 — `highschool-app/src/features/portal/accessPolicy.ts`의 `CAPABILITIES`에서 그 역할이 화면에 들어올 수 있는지 보고, Rules가 그 역할의 저장 노드(`iguardMembers` 등)를 참조하는지 본다. 화면은 열리는데 Rules가 모르는 노드 = 권한 공백. ④ **영향 범위를 추정하지 말고 센다**: `npx firebase database:get "/iguardRoles"`·`"/iguardMembers"`를 받아 `staff` 중 `admins`/`retreatAdmins`에 없는 uid를 파이썬으로 카운트(여기서는 33명 중 32명). ⑤ 배포 후에는 라이브 Rules를 다시 받아 **배포 전 스냅샷과 최상위 노드 단위로 diff**해 의도한 노드 하나만 바뀌었음을 증명한다.
- **판단 질문**: 배너에 `sessions`만 찍혔다고 그 경로만 막힌 걸로 보지 않았다 — `SemesterClient.tsx`는 5개 구독이 `loadError` **단일 상태**를 공유해 마지막 에러 하나만 표시한다. 즉 배너 경로는 "유일한 실패"가 아니라 "마지막 실패"다. 스탭 계정으로 직접 로그인해 재현하지도 않았다(비밀번호가 없고, 에이전트는 사용자 계정에 로그인하지 않는다) — 대신 새 `.read` 절의 술어(`iguardMembers/{uid} != null`)가 실제 DB의 스탭 33명 전원에게 참임을 CLI로 확인하는 것으로 대체했다. Rules 변경을 승인 없이 배포하지 않았다.
- **재사용 규칙**: `permission_denied at /A/B/C` 배너를 보면 (1) 최상위 `A`의 Rules를 찾고 → (2) `firebase database:get "/.settings/rules"`로 **배포된 실물**을 읽어 리포와 일치 여부부터 확인하고 → (3) 앱의 접근 정책과 대조해 "화면은 열리는데 Rules가 모르는 역할"을 찾고 → (4) 영향 인원을 CLI로 세고 → (5) 배포 전 Rules 스냅샷을 남긴 뒤 배포하고 노드 단위 diff로 검증한다. 배너 경로 하나를 실패 전체로 착각하지 말 것 — 단일 `loadError` 상태를 쓰는 화면에서는 동시 실패가 하나로 보인다.

### 권한을 고쳤는데 사용자 화면엔 그대로일 때 — 굳어 버린 배너와 재시도하지 않는 리스너 (2026-08-08)
- **접근법**: ① "고쳤는데 아직 뜬다"를 코드 문제로 단정하기 전에 **같은 계정·같은 브라우저에서 새 탭으로 열어** 재현되는지부터 본다 — 여기서는 재현되지 않았고, 그것이 "서버는 정상, 사용자 탭이 낡음"을 가르는 결정적 증거였다. ② 로그인 계정을 추측하지 말고 실측한다: 앱 페이지 콘솔에서 IndexedDB `firebaseLocalStorageDb` → objectStore `firebaseLocalStorage`의 값 중 `uid`가 있는 레코드가 현재 사용자다(`.email`, `.uid`). ③ **Firebase RTDB는 한 번 거부된 `onValue` 리스너를 규칙이 바뀌어도 재시도하지 않는다** — 권한을 열어도 그 탭은 새로고침(재구독) 전까지 실패 상태다. 노트북 절전 후 토큰이 잠깐 끊긴 경우도 같은 결과를 낳으므로, 오래 열린 탭의 권한 오류는 대개 "지금의 권한"이 아니다. ④ 화면이 실패를 단일 문자열에 덮어쓰면 **동시 실패 중 마지막 하나만** 보인다 — 경로별 맵(`fail(key)`/`ok(key)`)으로 바꿔 전부 나열하고, `scope`(대상 id·계정 uid) 파생으로 초기화한다(effect 안 `setState`는 eslint `react-hooks/set-state-in-effect`에 걸리므로 렌더 중 파생으로 처리). ⑤ 이런 배너 수정은 **일부러 깨서** 검증한다: `paths.ts`의 경로 2개를 규칙 없는 노드(`__denied__/...`)로 잠깐 바꿔 dev 서버에서 "A · B 불러오기 실패"가 함께 뜨는지 보고, 되돌려 배너가 사라지는지 확인한 뒤 `git diff`로 완전 복원을 증명한다.
- **판단 질문**: 사용자 탭을 원격으로 새로고침하려 하지 않았다 — MCP 탭 그룹 밖의 탭은 제어 대상이 아니다. 성공 콜백에서 무조건 배너를 지우지도 않았다 — 5개 중 1개만 성공해도 나머지 실패가 숨는다(그래서 키별로 지운다). 저장·삭제 실패를 같은 상태에 넣지 않았다(`actionError`로 분리) — 로드 오류와 수명이 달라 서로를 덮는다.
- **재사용 규칙**: "고쳤는데 그대로"라는 보고를 받으면 (1) 새 탭·새로고침으로 재현부터 갈라내고 → (2) 계정을 IndexedDB에서 실측하고 → (3) 구독형 데이터는 "한 번 거부되면 굳는다"를 전제하고 → (4) 에러 표시는 경로별 수집 + scope 파생 초기화로 바꾼다. 배너 수정은 일부러 깨서 확인하지 않으면 검증한 것이 아니다.

### 파일을 `||` 폴백으로 읽고 다른 경로에 써서 설정을 날린 사고 (2026-08-08)
- **접근법**: `cat A/.claude/launch.json || cat .claude/launch.json`으로 **읽고**, 내용이 낡았다고 판단해 `Write`로 **루트 쪽**에 새로 썼다 — 실제로 읽힌 건 `A/` 파일이었고, 멀쩡하던 루트 파일의 다른 설정 2개(`semester-app`, `agent-os`)가 통째로 사라졌다. 커밋 직후 `--stat`의 변경량(`26 +---`)이 예상(3줄)과 달라 발견했고, `git show <커밋> -- <파일>`로 삭제 내용을 확인한 뒤 `git checkout <커밋>~1 -- <파일>`로 복원하고 `commit --amend`로 커밋에서 제외했다.
- **판단 질문**: 되돌리기를 `git revert`나 force push로 하지 않았다 — 아직 푸시 전이었고 다른 파일의 정당한 변경이 같은 커밋에 있어, 파일 하나만 이전 커밋에서 체크아웃해 amend하는 것이 범위가 가장 좁았다. 미추적 파일(`A/.claude/launch.json`)을 임의로 삭제하지도 않았다 — 사용자 소유의 로컬 파일이라 발견 메모로만 남겼다.
- **재사용 규칙**: `Write`로 기존 설정 파일을 덮기 전에 **그 경로 자체를 `Read`로 다시 열어 확인**한다 — `||` 폴백이나 다른 디렉터리에서 읽은 내용을 근거로 쓰지 않는다. 같은 이름의 설정 파일이 여러 디렉터리에 있는 모노레포에서는 특히 그렇다. 커밋 후 `--stat`의 변경 줄 수가 예상과 다르면 즉시 `git show -- <파일>`로 확인한다.

### Next 개발 서버가 수정 전 `globals.css`를 계속 제공할 때 (2026-08-09)
- **접근법**: 1→ 브라우저에서 `document.styleSheets`의 `cssRules`를 훑어 새 선택자(`.page-hero`, `.workspace-header`)가 실제 로드됐는지 확인한다. 2→ `curl -s http://localhost:3000/_next/static/chunks/<globals 청크>.css | rg '<선택자>'`로 브라우저 캐시와 서버 산출물을 분리해 진단한다. 3→ 소스에는 선택자가 있는데 청크에는 없으면 개발 서버를 중지하고 기존 `.next`를 `/tmp/highschool-next-cache-<timestamp>`로 이동한 뒤 `npm run dev`로 새 캐시를 만든다. 4→ 새 청크의 선택자 존재, 브라우저 계산 스타일, 데스크톱·375px 화면을 순서대로 다시 확인한다.
- **판단 질문**: 컴포넌트에 인라인 스타일을 중복하거나 Tailwind 유틸리티로 새 디자인 시스템을 다시 쓰지 않았다. 소스 CSS 문제처럼 보였지만 서버가 과거 `.semester-scope`·`.iguard-scope` 토큰을 그대로 제공한다는 실증이 있었고, 표현 코드를 우회하면 원인은 남은 채 유지보수만 악화되기 때문이다.
- **재사용 규칙**: Next/Turbopack에서 전역 CSS 수정이 보이지 않으면 새로고침만 반복하지 말고 `소스 → 서버 CSS 청크 → 브라우저 cssRules → 계산 스타일` 네 단계를 대조하고, 서버 청크부터 낡았을 때만 `.next`를 안전하게 이동해 재생성한다.

### Next.js 빌드와 독립 `tsc`를 병렬 실행해 거짓 타입 오류가 날 때 (2026-08-11)
- **접근법**: 1→ `npm run build` 중 `npx tsc --noEmit`가 `.next/types/app/**` 파일 분실(TS6053)로 실패하면 두 명령의 실행 시각을 확인한다. 2→ `ps -axo pid,ppid,etime,command | rg 'next build|npm run build'`로 배경에 남은 빌드가 있는지 확인하고 해당 프로세스가 완료될 때까지 기다린다. 3→ `npx tsc --noEmit`을 독립 실행해 0 errors를 확인한다. 4→ 이후 `npm run build`를 단독 실행해 TypeScript·정적 페이지·빌드 트레이스 완료를 확인한다.
- **판단 질문**: TS6053 메시지만 보고 `tsconfig.json`에서 `.next/types/**/*.ts` include를 제거하지 않았다. Next.js 빌드가 그 디렉터리를 재생성하는 순간 독립 `tsc`가 읽은 경합이 원인이며, include 제거는 App Router가 생성한 타입 계약 검사를 약화한다.
- **재사용 규칙**: `.next/types` 산출물을 공유하는 Next.js 프로젝트에서는 전체 검증을 `npm test → npx tsc --noEmit → npm run build` 순으로 직렬화하고, 테스트만 다른 두 명령과 병렬화한다.

### Linux LibreOffice에서 한글 폰트가 빠지는 DOCX를 문서 내부 폰트 임베딩으로 고치는 법 (2026-08-12)
- **접근법**: 1→ `documents/render_docx.py`로 만든 페이지 PNG에서 한글만 빈칸이 되는지 확인하고, DOCX 텍스트 추출로 원문 손상과 렌더링 폰트 문제를 분리한다. 2→ macOS의 `/Users/sunghoon/Library/Fonts/NanumSquareR.ttf`·`NanumSquareB.ttf`를 가져와 Word의 폰트 난독화 규칙(폰트 파일 앞 32바이트에 문서별 GUID를 역순 반복 XOR)으로 변환한다. 3→ DOCX ZIP의 `word/fonts/*.odttf`에 넣고 `word/fontTable.xml`, `word/_rels/fontTable.xml.rels`, `[Content_Types].xml`에 regular/bold 임베딩 관계를 추가한다. 4→ 문서 스타일을 `NanumSquare`로 통일한 뒤 `render_docx.py`로 전 페이지를 다시 렌더해 한글 표시·표 행 분할·페이지 넘침을 육안 확인한다.
- **판단 질문**: 시스템 전역 폰트 설치나 LibreOffice 설정 변경을 요구하지 않았다 — 다른 실행 환경에서 결과가 재현되지 않고 워크스페이스 밖 상태에 의존한다. 문서를 PNG/PDF로만 굳히지도 않았다 — 사용자가 Google Forms에 문항을 복사·수정할 수 있는 편집 가능한 DOCX가 필요했다.
- **재사용 규칙**: DOCX 원문은 정상인데 Linux 렌더에서 한글만 사라지면 시스템 폰트 설치보다 `fontTable.xml` + `.odttf` 임베딩을 우선하고, 폰트 GUID XOR 난독화와 전 페이지 재렌더까지 한 세트로 검증한다.

### 참고 이미지 톤을 유지하면서 글자가 정확한 안내 PDF를 다시 만드는 법 (2026-08-12)
- **접근법**: 1→ `/Users/sunghoon/Downloads/KakaoTalk_Photo_2026-08-12-16-45-56 001.png`에서 공통 시각 언어(연한 물방울 모서리·하늘색 테이프·점선 하늘색 카드·보라색 구름 메모)를 분리한다. 2→ ImageGen 편집으로 참고 이미지의 글자와 테이프만 지운 1:1 물방울 배경을 만들고 `tmp/pdfs/attendance-guide-redesign/water-background.png`에 저장한다. 3→ 한글과 화면 도식은 ImageGen에 맡기지 않고 Pillow로 `/Users/sunghoon/Library/Fonts/BMJUA_otf.otf`·`KyoboHandwriting2021sjy.otf`를 사용해 결정적으로 배치하고, 기존 13쪽 설명을 화면당 핵심 1~3문장인 10쪽으로 압축한다. 4→ ReportLab으로 PNG 10장을 PDF로 묶은 뒤 `pdftoppm`으로 전 페이지를 재렌더하고 몽타주와 원본 크기 페이지를 모두 확인한다.
- **판단 질문**: 참고 PNG를 그대로 배경으로 사용하지 않았다 — 기존 행사 문구가 남고 재사용 권리가 불명확한 정보까지 섞인다. 안내 문장까지 ImageGen으로 생성하지도 않았다 — 한글 오탈자·글리프 깨짐·화면마다 다른 서식이 생길 수 있어 실제 배포용 가이드에는 부적합하다.
- **재사용 규칙**: 스타일 참고 이미지가 있는 안내 PDF는 생성형 도구로 ‘글자 없는 공통 배경’만 확보하고, 모든 텍스트·표·화면 도식은 코드와 로컬 한글 폰트로 만든 뒤 PDF 전 페이지를 다시 렌더해 검수한다.

### 로그인된 실제 모바일 화면을 개인정보 없이 안내 PDF에 넣는 법 (2026-08-13)
- **접근법**: 1→ 사용자가 로그인해 둔 Chrome 탭을 claim하고 `setViewportSize({width:390,height:844})`로 모바일 화면을 만든다. 2→ 출석 상태 버튼처럼 DB 쓰기가 가능한 UI는 건드리지 않고, 탭 전환·학생 이름·반 바꾸기처럼 읽기/로컬 선택만 쓰며 출석 체크·학생 이력·전체 출석부·통계·반 선택 화면을 캡처한다. 3→ `/Users/sunghoon/Desktop/ai개발/tmp/pdfs/attendance-guide-redesign/anonymize_mobile_screens.py`에서 교사명·학생명·아바타 글자·차트 축 이름을 흰색 또는 원래 배경색으로 완전히 덮고 가명을 다시 그린다. 4→ 가명 처리된 PNG만 PDF 빌더에 넣고 `pdftoppm`으로 전 페이지를 재렌더하여 확대 검수한다. 5→ 원시 개인정보 캡처는 산출물 검증 후 삭제한다.
- **판단 질문**: 페이지 DOM을 직접 바꿔 캡처하지 않았다 — 브라우저 제어의 읽기 전용 평가 원칙을 깨고 앱 상태를 예상치 못하게 바꿀 수 있다. 생성형 이미지 편집에도 맡기지 않았다 — 실제 UI의 숫자·버튼·표 위치가 달라질 수 있고, 원본 개인정보를 외부 생성 서비스로 전송하게 된다. 대신 로컬 Pillow 오버레이로 치환 범위를 좌표 단위로 통제했다.
- **재사용 규칙**: 로그인 뒤 실제 화면을 문서에 넣을 때는 `읽기 전용 탐색 → 원본 캡처 → 로컬 가명 치환 → 가명본만 삽입 → 전 페이지 렌더 검수 → 원본 삭제` 순서를 고정하고, 개인정보가 있는 원본 이미지를 최종 파일이나 외부 편집 도구에 넘기지 않는다.

### Git 미연결 Vercel 프로젝트에서 만료된 CLI 인증을 복구해 배포하기 (2026-08-21)
- **접근법**: 1→ `npx vercel --prod`의 `Not authorized`를 확인한 뒤 운영 `/api/version`과 새 Git 커밋을 대조해 미배포를 확정한다. 2→ Vercel 대시보드 프로젝트 카드에 `Connect Git Repository`가 보이는지 확인해 `main` 푸시 자동 배포 가정을 폐기한다. 3→ `npx vercel login`을 실행하고 표시된 device URL을 같은 계정으로 로그인된 브라우저에서 승인한다. 4→ `highschool-app/.vercel/project.json` 연결을 유지한 채 `npx vercel --prod`를 재실행한다. 5→ 배포 출력의 `readyState=READY`, `npx vercel ls highschool-app`의 Production Ready, 운영 `/api/version.buildId`와 앱 커밋 SHA 일치를 모두 확인한다.
- **판단 질문**: 자동 배포를 기다리며 푸시를 반복하거나 빈 커밋을 만들지 않았다. 프로젝트가 Git에 연결되지 않았으므로 같은 결과만 반복한다. Vercel API 토큰을 새로 만들거나 Git 저장소 연결 권한을 바꾸지도 않았다. 기존 브라우저 로그인과 device authorization만으로 CLI 세션을 복구할 수 있고 권한 범위가 더 좁기 때문이다.
- **재사용 규칙**: Vercel 배포가 인증에서 막히면 `운영 buildId 대조 → 대시보드 Git 연결 여부 실측 → vercel login device 승인 → 기존 project.json으로 재배포 → Ready와 buildId 확인` 순서로 복구하고, 문서의 자동 배포 가정을 실제 프로젝트 카드보다 우선하지 않는다.
- **환경 경계 (2026-08-22 보강)**: 위 복구 절차는 **사용자 맥에서만** 통한다. Claude Code 웹/원격 세션(컨테이너)에서는 배포가 두 겹으로 막히므로 시도할 필요가 없다 — ① `~/.local/share/com.vercel.cli/config.json`에 인증이 없고 `npx vercel login`의 device 승인은 브라우저가 없어 불가능하다. ② 에이전트 프록시가 Vercel 호스트를 정책 거부한다(`curl "$HTTPS_PROXY/__agentproxy/status"`의 `recentRelayFailures`에 `api.vercel.com:443 → gateway answered 403 to CONNECT`가 남는다). 운영 `/api/version`도 같은 이유로 못 읽으니 buildId 대조도 불가하다. 이 저장소에는 `.github/workflows`·`vercel.json`·deploy hook이 없어 CI 우회로도 없다. **원격 세션의 배포 단계는 "검증·커밋·푸시까지 마치고 `npx vercel --prod` 명령을 사용자에게 넘기는 것"이 정상 종료다** — 프록시를 끄거나 TLS 검증을 우회하려 하지 말 것.

- **⚠ 이 항목의 전제는 2026-08-29에 바뀌었다**: `highschool-app` Vercel 프로젝트를 `k10k10k10-git/woori-high-apps`에 **연결했고 Root Directory를 `highschool-app`으로 지정**했다. 이제 `main` 푸시가 자동 배포하므로 위의 "Git 미연결" 판단과 수동 배포 절차는 기본 경로가 아니다. 바뀐 규칙 세 가지: ① 수동 배포는 **저장소 루트에서** `npx vercel --prod` — 앱 폴더 안에서 실행하면 Vercel이 `highschool-app/highschool-app`을 찾아 깨진다(`.vercel/` 링크도 루트로 옮겼다). ② Ignored Build Step `git diff --quiet HEAD^ HEAD -- .`가 걸려 있어 **`highschool-app/` 밖만 바뀐 푸시는 배포가 아예 안 잡힌다** — 문서만 고치고 `vercel ls`에 새 배포가 없다고 실패로 오판하지 말 것(exit 0 = 건너뜀). ③ 되돌리려면 `npx vercel git disconnect` + Root Directory를 `.`로 PATCH.
### `git add -A`가 gitignore되지 않은 산출물 폴더를 쓸어담아 개인정보를 커밋한 사고 (2026-08-28)
- **접근법**: 1→ 커밋 직후 `git log -1 --name-only --format="" | grep -vE '^(앱폴더1|앱폴더2)/'`로 **의도한 앱 폴더 밖에 무엇이 들어갔는지** 목록을 뽑는다(커밋 메시지를 믿지 말고 실제 파일 목록을 본다). 2→ 푸시 여부를 최우선으로 확정한다 — `git fetch -q origin && git branch -r --contains HEAD | grep -c origin`이 0이면 로컬에만 있으므로 히스토리 재작성 없이 고칠 수 있다. 3→ `git reset --soft HEAD~1`로 커밋만 풀고 변경 내용은 스테이징에 남긴다. 4→ `git restore --staged <의도 밖 경로들>`로 골라내고, `git diff --cached --name-only`로 남은 목록을 다시 확인한다. 5→ 근본 원인인 `.gitignore` 누락을 메운 뒤 **`git add -A`를 다시 실행해 실제로 차단되는지 검증**한다(규칙을 적었다고 믿지 않는다). 6→ 재커밋 후 `git diff --cached --name-only -z | while IFS= read -r -d '' f`로 스테이징된 **파일 내용**을 개인정보 정규식으로 전수 스캔한다. 7→ 푸시 후 `git ls-tree -r origin/main --name-only`로 원격에 그 경로가 없음을 확인한다.
- **판단 질문**: `git filter-branch`나 `git filter-repo`로 히스토리를 재작성하지 않았다 — 2단계에서 미푸시를 확정했으므로 `reset --soft`면 충분하고, 히스토리 재작성은 협업자의 클론을 깨뜨리는 훨씬 비싼 수단이다. `git rm --cached`로 파일만 빼지도 않았다 — 그러면 커밋 자체는 남아 히스토리에 개인정보가 그대로 박힌다. 그리고 `.gitignore`에 추가하는 것만으로 끝내지 않았다 — **이미 추적 중인 파일에는 gitignore가 효력이 없으므로**, 아직 추적 전인 이 경우에만 통한다는 점을 확인하고 `add -A` 재실행으로 실증했다.
- **재사용 규칙**: 산출물·백업 폴더는 "추적하지 않는다"가 아니라 **`.gitignore`에 명시해 차단한다** — 미추적 상태는 `git add -A` 한 번에 무너진다. 그리고 여러 파일을 옮기거나 이름을 바꾸는 작업에서는 `git add -A` 대신 대상 경로를 명시(`git add <경로>`)하고, 부득이 `-A`를 썼다면 커밋 직후 앱 폴더 밖 파일 목록을 반드시 눈으로 확인한다.

### 두 앱이 하나의 Firebase를 공유하는 구조를 증거 기반 한 장으로 설명하는 법 (2026-09-02, 문서 감사 보강 2026-09-05)
- **접근법**: ① 루트 `CLAUDE.md`·`.claude/HANDOFF.md`·`DB_OWNERSHIP.md`와 각 앱의 `CLAUDE.md`·`AGENTS.md`를 읽어 선언된 경계를 모은다. ② 기존 `graphify-out/graph.json`을 `python -m graphify query`로 조회하고, 결과가 가리킨 `highschool-app/src/features/portal/accessPolicy.ts`, `highschool-app/src/context/AuthContext.tsx`, `attendance-app/src/components/FirebaseDataLoader.tsx`, `attendance-app/src/store/AppContext.tsx`를 직접 열어 실제 인증·권한·데이터 흐름을 교차검증한다. ③ 라우트 수·소스 파일/줄 수·CI 파일·배포 URL의 HTTP 상태와 `/api/version.buildId`를 실측해 “선언됨/의도됨/관찰됨”을 구분한다. ④ “하나의 기록실(Firebase)에 출석 창구와 통합운영 창구가 있고, 각 서랍마다 쓰기 주인이 정해져 있다”는 하나의 비유로 앱·경로·권한·배포 흐름을 층별 SVG에 배치한다. ⑤ 데스크톱/모바일 SVG를 별도로 만들고 `xmllint`, 중복 ID 검사, 라이트·다크 Playwright 캡처와 육안 검수까지 완료한다.
- **판단 질문**: 코드 파일 수만 나열하거나 README를 그대로 요약하지 않았다 — 공유 DB 구조에서 중요한 것은 앱 개수가 아니라 누가 어느 경로를 읽고 쓰는지이기 때문이다. UI 역할표를 Firebase Rules와 같은 것으로 표현하지 않았다 — `accessPolicy.ts`의 세밀한 역할과 RTDB Rules의 거친 권한 버킷은 서로 다른 계층이며, 이 차이가 최소권한 위험의 근거다. 실제 로그인 화면을 무리하게 자동화하지도 않았다 — 인증 뒤 화면의 구성은 소스와 계약 테스트로 확인하고, 운영 상태는 공개 배포 URL과 buildId로만 검증했다.
- **재사용 규칙**: 공유 백엔드를 쓰는 멀티앱 구조를 설명할 때는 `운영 문서 → 코드 그래프 → 핵심 소스 → 런타임 실측` 순서로 증거를 모은 뒤, 앱별 화면 목록보다 `데이터 경로의 소유권·권한 판정·배포 경계`를 한 장의 흐름도로 먼저 보여준다.
- **2026-09-05 문서 감사 보강**: ① `git ls-files -co --exclude-standard`로 파일 목록 범위를 고정하고 생성물·개인정보·기존 사용자 변경을 구분한다. ② `graphify-out/graph.json`의 `built_at_commit`을 HEAD와 비교하고 검색된 함수·파일이 현재 존재하는지 다시 확인한다. ③ `accessPolicy.ts`·Firebase Rules·계약 테스트를 따로 읽어 화면 제한을 서버 권한 보장으로 오해하지 않는다. ④ `AGENTS.md`에는 현재 계약을 앞에 두고 과거 학습 기록은 날짜를 붙여 구분한다. 앱 개수·역할 수·테스트 수를 오래된 문서에서 그대로 복사하지 않으며, 문서 우선순위는 운영 안전 규칙과 구현 사실을 나눠 적용한다. ⑤ 전체 파일 인벤토리와 모든 실행 경로의 검증을 구분해 감사 범위·미확인 사항·미수정 결함을 기록한다.

### 로컬 명령 실행 웹앱의 HTTP 경계를 실행 없이 검증하는 법 (2026-09-05)
- **접근법**: ① `agent-os/server.js`를 `createAgentOsServer()` 팩터리와 직접 실행 진입점으로 분리해 테스트에서 임시 포트에 띄운다 → ② 실제 서버는 `127.0.0.1`에 명시적으로 바인딩하고 모든 요청의 Host를 `127.0.0.1`·`localhost`와 실제 수신 포트로 제한한다 → ③ `crypto.randomBytes()`로 만든 프로세스별 토큰을 UID별 `/tmp` 디렉터리에 `0700`·`0600`으로 원자 기록한다 → ④ 런처는 토큰을 임의 listener에 보내지 않고 `probe.js`가 무작위 challenge의 HMAC을 검증한 뒤에만, AppleScript가 토큰 파일을 직접 읽어 fragment로 브라우저에 넘긴다. 브라우저는 fragment를 즉시 지우고 토큰을 메모리에만 둔다 → ⑤ 기본 HTML에는 토큰을 넣지 않고 외부 스크립트만 허용하는 CSP를 건 뒤, Vercel·git·파일에서 온 문자열을 HTML에 넣을 때 모두 이스케이프한다 → ⑥ 모든 `/api/*`에 토큰을 요구하고 `POST /api/run`에서는 같은 Origin·`Sec-Fetch-Site`를 검사한다 → ⑦ 안전 스킬은 safe mode·plan·읽기 도구만 준다. 위험 스킬은 서버가 띄운 macOS 네이티브 확인창에서 사용자가 승인한 뒤 발급한 단기·일회용·스킬/프롬프트 결합 승인값을 소비할 때만 높은 권한으로 실행한다 → ⑧ 테스트 서버에는 확인·실행 스텁을 주입해 실제 창이나 명령 없이 거부 요청은 실행 0회, 정상 인증 요청은 스텁 1회, 서버 종료는 자신이 쓴 토큰 파일 삭제로 끝나는지 확인한다.
- **판단 질문**: 화면의 `confirm()`만 보안 경계로 남기지 않았다 — HTTP 클라이언트는 UI를 건너뛸 수 있다. loopback 바인딩만으로도 끝내지 않았다 — 사용자가 여는 로컬 브라우저는 외부 사이트의 요청 위조와 DNS rebinding 표적이 될 수 있어 Host·Origin·추측 불가능한 토큰이 함께 필요하다. 토큰을 홈 HTML이나 `open` 명령행에 넣지 않았다 — GET 응답 취약점과 다른 로컬 계정의 프로세스 목록에서 인증값이 노출될 수 있다. 포트의 아무 listener나 믿지 않았다 — stale 토큰 파일이 남아도 challenge-HMAC이 맞지 않으면 브라우저를 열지 않는다. 정상 경로도 실제 스킬 대신 스텁으로 검증해 `claude --dangerously-skip-permissions`를 실행하지 않았다.
- **재사용 규칙**: 로컬 웹 UI가 셸·에이전트 명령을 실행한다면 `loopback 바인딩 + 정확한 Host/Origin + 소유자 전용 런타임 토큰 + challenge-HMAC listener 검증 + argv 없는 브라우저 전달 + fragment 즉시 제거 + 안전/위험 실행 capability 분리 + 위험 작업 일회용 승인 + 외부 데이터 이스케이프`를 한 묶음으로 적용하고, 서버 팩터리에 실행 함수 스텁을 주입해 거부와 허용 경계를 모두 부작용 없이 고정한다.


### 외부 API 무응답이 보고서 전체를 막는 문제 (2026-09-05)
- **접근법**: `agent-os/http-json.test.js`의 loopback 스텁으로 무응답을 재현한다 → 소켓 idle timeout과 전체 요청 기한을 구분한다 → `agent-os/http-json.js`에서 전체 기한·본문 바이트 상한·중간 단절·오류 상태를 제한한다 → 느린 스트림과 초과 응답에서도 연결이 닫히는지 검증한다.
- **판단 질문**: 운영 Vercel과 실제 실행 API 대신 로컬 스텁을 써 인증·운영 부작용을 배제했다. 소켓 timeout만 추가하면 조금씩 도착하는 응답에 기한이 연장되므로 전체 타이머를 사용했다.
- **재사용 규칙**: 선택적 외부 조회는 전체 기한과 응답 바이트 상한을 적용하고, 네트워크·파싱·형태 오류 모두 해당 필드 없음으로 끝내어 나머지 보고서가 열리게 한다. 자식 프로세스는 `error` 뒤 `close`가 올 수 있으므로 완료 처리를 한 함수로 합치고, `agent-os/runtime.test.js`처럼 두 이벤트의 순서를 스텁으로 재현해 저장과 SSE 종료가 한 번인지 확인한다.

### Firebase 서버 계정 생성 직후 DB 인증 실패를 확인하는 순서 (2026-09-06)
- **접근법**: 현재 IAM 정책과 etag를 보호된 파일에 백업한다 → 승인된 계정·역할만 추가하고 기존 바인딩 보존을 대조한다 → Admin SDK 인증서로 Auth 조회와 RTDB 조회를 따로 실행한다 → Auth는 성공하고 RTDB만 401이면 역할·프로젝트·SDK scope를 확인한 뒤 전파 시간을 둔다. 이번에는 약 2분 뒤 같은 권한·키로 SDK와 REST 조회가 모두 성공했다.
- **판단 질문**: 즉시 Owner/Editor를 추가하거나 Rules를 열지 않았다. Admin 13의 cert는 RTDB에 필요한 scope를 포함했고, 승인된 역할은 이미 라이브 정책에 존재했다. 키 재발급과 데이터 쓰기도 연결 확인에 필요하지 않았다. [공식 IAM 전파 안내](https://docs.cloud.google.com/iam/docs/access-change-propagation)와 결과가 부합한다.
- **재사용 규칙**: 새 권한은 정책 대조와 실제 읽기 성공을 각각 확인한다. 키는 출력·argv 없이 `vercel env add FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON production --sensitive --yes`의 stdin으로 전달하고 Preview 미등록을 확인한다. 완료 후 로컬 키와 민감한 정책 스냅샷은 삭제하고 값 없는 영수증만 보존한다.

### Firebase CLI 인증을 승인된 일회성 이관에서 재사용할 때 (2026-09-06)
- **접근법**: 설치된 firebase-tools 15.10의 `lib/apiv2.js`와 `lib/auth.js`를 확인한다 → CLI와 같은 기존 프로젝트 계정의 `getAccessToken(refreshToken, [])`를 사용한다 → 만료 시각과 access token이 refresh token과 다른지 검사한다 → 값을 출력하지 않고 Admin SDK credential 인터페이스로 전달해 대상 노드를 먼저 읽는다. 실제 REST 200과 SDK 읽기 성공을 확인했다.
- **판단 질문**: 별도 scope를 임의 요청하거나 서버 키를 다시 만들지 않았다. 다른 scope로 요청하면 기존 OAuth grant와 맞지 않아 실패했고, CLI의 실패 fallback이 refresh token을 access token 필드로 반환할 수도 있었다. 키 재발급·권한 확대는 승인된 데이터 이관의 인증 확인에 필요하지 않았다.
- **재사용 규칙**: 사용자 승인 일회성 작업은 동작하는 CLI의 실제 인증 계약과 토큰 유효성을 먼저 확인한다. 토큰은 메모리에서만 사용하고, 앱 서버의 명시 서비스 계정 계약에 로컬 사용자 인증 fallback을 추가하지 않는다.

### 통합 앱의 보기 모드 프레임에서 운영 UI를 검증하는 법 (2026-09-06)
- **접근법**: 접근성 snapshot에는 업무 탭이 있는데 루트 CSS 조회가 비면 iframe 존재를 확인한다 → ego-browser의 최신 @ref로 탭을 누르거나 같은 출처 iframe.contentDocument에서 요소를 조회한다 → 외부 창 폭과 실제 앱 프레임의 innerWidth를 각각 측정한다.
- **판단 질문**: 바깥 창을 375px로 바꿨다는 이유로 모바일 검증 완료라고 하지 않았다. 저장된 PC 보기 때문에 실제 앱은 1280px 프레임이었고, ViewModeContext의 보기 설정을 임시 모바일로 전환한 뒤에야 실제 375px 화면을 검증할 수 있었다.
- **재사용 규칙**: 프레임/축소 보기 앱은 실제 콘텐츠 viewport를 기준으로 QA한다. 보기 설정을 복원하고 운영 쓰기 없이 필요한 건수·상태만 출력한다.

### 중단을 견디는 작업 폴더와 인증 CI 경계 (2026-09-08)
- **접근법**: `git worktree list`의 prunable 표식과 실제 디렉터리 존재를 대조한다 → 장기 작업은 `/Users/sunghoon/.codex/worktrees/`에 보존하고 검증한 변경을 작업 브랜치에 커밋한다 → PR에서는 운영 인증 정보를 제공하지 않고, 운영 버전 조회와 main 수동 인증 E2E를 구분한다.
- **판단 질문**: `/private/tmp`의 미커밋 수정은 재부팅·정리 뒤 복원할 수 없었다. PR 코드에 운영 Firebase 상태를 전달하면 인증 정보 유출과 앱 로그인 effect의 자동 쓰기가 가능하므로 기존 운영 URL을 PR 품질 증거로 쓰지 않는다.
- **재사용 규칙**: 재개는 디스크·Git·최신 운영 커밋부터 대조하고, 인증 E2E는 대상 커밋·자격정보·자동 쓰기 범위를 각각 검증한다.

### 운영 DB를 쓰지 않는 실제 관리 폼 검증 (2026-09-08)
- **접근법**: 실제 모달 컴포넌트·전역 CSS를 esbuild로 묶는다 → DB 모듈과 AppContext만 합성 메모리 구현으로 교체한다 → ego-browser에서 모바일 폭·200% 글자 크기·연결 실패·하단 스크롤을 확인한다 → axe 검사를 실제 dialog에 실행하고 최종 이미지와 JSON 결과만 보관한다.
- **판단 질문**: 합성 폼 검사를 인증된 전체 앱 E2E나 운영 저장 성공으로 보고하지 않는다. 브라우저 캡처 임시 경로는 다음 실행에서 덮어써질 수 있으므로 캡처 직후 명시한 최종 경로에 복사한다.
- **재사용 규칙**: 작업용 `tmp`의 합성 데이터에는 실명·운영 연결을 넣지 않고, 품질 보고에 검증 범위와 미확인 범위를 분리한다. 종료 시 해당 서버·브라우저 작업 공간과 작업용 임시 파일을 정리한다.

### 덮어쓴 학생 명단과 혼합 출석을 분리 복구하기 (2026-09-13)
- **접근법**: `outputs/student-recovery-20260913/inspect-source.mjs`로 연결 원본 시트와 `tmp/db-backups/person-id-20260811-2139/updates-v2.json`의 기존 personId를 대조한다 → 원래 학생·이동 학생의 출석 경로와 불명확한 날짜를 분리한다 → 불명확한 출석 정정은 사용자 결정 후 계획 검사·소유자 전용 사전 스냅샷·관련 반 잠금·최신값 대조·단발 원자 PATCH로 반영한다 → 해당 반 전체를 기대 결과와 대조하고 잠금 해제·비식별 영수증 저장·개인정보 스냅샷 삭제를 확인한다.
- **판단 질문**: SID나 personId 배정 감사 기록에는 이름·연락처 원본이 없으며 현재 시트도 과거 전체 스냅샷이 아니다. 확인되지 않은 출석을 임의로 복사하지 않고 사용자 요청 정정을 실제 출석 사실과 구별해 이력에 남겼다. 다른 학생의 사진을 복구 학생에게 넘기지 않았다. 결과 불명인 PATCH는 재전송하거나 잠금을 자동 해제하지 않는다.
- **재사용 규칙**: 데이터 복구는 명단의 동일인 근거와 출석의 판정 대상을 각각 확인한다. 지역 RTDB 호스트는 실제 설정과 정확히 대조하고, 민감 객체 비교 실패에는 원문 diff 대신 항목명만 출력한다.

### 공유 Firebase Rules를 좁히면서 공개 데모 계정을 퇴역시키기 (2026-09-23)
- **접근법**: `rg`로 두 앱의 `classes`·`attendance`·`teacherStaff` 루트 구독을 모두 찾는다 → 학기 중앙 역할만 연간 원장을 직접 읽게 하고 팀·현장 화면은 서버의 인증·명단 범위 필터로 전환한다 → UI 게이트를 정규화된 역할만이 아니라 Rules가 보는 원시 팀 배정 존재 여부와 맞춘다 → 합성 역할의 RTDB 에뮬레이터 계약, PR CI, 통합 앱 운영 `api/version`을 확인한다 → `attendance-app/database.rules.json`의 운영 전후 Rules를 `firebase database:get /.settings/rules`로 백업·대조한다 → 가상 데모 Hosting을 브라우저에서 확인한 후 예전 데모 `attendanceAdmins/{uid}` 한 경로를 백업·회수하고 Auth 계정을 비활성화한다.
- **판단 질문**: 화면에서 탭만 숨겨도 Firebase 루트 읽기 권한은 남는다. 공개 빌드에서 데모 이메일·비밀번호를 제거해도 과거 배포본의 자격정보는 사라지지 않으므로 실제 공유 Auth 계정과 관리자 역할까지 퇴역시켰다. 운영 학생 명단을 데모용으로 복사하거나 전체 DB를 다시 쓰지 않았다.
- **재사용 규칙**: 공유 RTDB의 상위 `.read`·`.write`를 바꾸기 전에는 모든 구독과 역할 저장 버킷을 대조하고, 서버 필터·화면 게이트·실제 Rules를 함께 검증한다. 공개 데모를 합성 자료로 바꿀 때는 새 Hosting 확인, 이전 역할 단건 스냅샷·회수, Auth 비활성화, 운영 Rules·버전 재조회를 한 출시 절차로 묶는다.

### 네이티브 새 탭 검사 실패와 실제 화면 회귀를 구분하기 (2026-10-13)
- **접근법**: GitHub Actions의 Playwright `trace.zip`에서 trusted 수정 클릭·기존 모달·별도 페이지의 목적지 요청을 각각 대조한다 → `highschool-app/e2e/new-staff-local.e2e.ts`의 새 탭 검사만 `ControlOrMeta + Shift` 전면 새 탭 입력으로 바꾼다 → 목적지 URL·기존 모달 유지·닫힘 및 내부 이동 0회·trusted modifiers·DB 쓰기 0건을 유지한다 → 로컬 네 가지 화면 환경의 관련 16건과 `MyPageModal.render.test.tsx` 20건을 확인하고 최종 커밋의 전체 CI를 다시 실행한다.
- **판단 질문**: 첫 CI에는 별도 페이지의 `/operations/accounts` 요청 200이 있었지만 `context.page` 이벤트가 오지 않았다. 이 관측만으로 제품 핸들러를 바꾸지 않았으며 정확한 Chromium 초기화 원인은 미확정이다. timeout 확대·skip·강제 `window.open`을 쓰지 않았고, `context.pages()` 역시 같은 초기화에 의존하므로 fallback으로 추가하지 않았다. 단독 Ctrl/Meta 처리는 기존 렌더 테스트로 별도 유지한다.
- **재사용 규칙**: 새 탭의 전면·배경 여부가 제품 계약에 없다면 실제 native 전면 새 탭으로 관측을 안정화할 수 있으나, 원래 창 보존·목적지·trusted 입력·무쓰기 검증을 유지하고 최종 전체 CI 성공 전에는 해결 완료로 보고하지 않는다.
### 필수 검사 이름을 보존하며 Actions 검사 범위를 줄이기 (2026-10-24, 2026-11-01 보강)
- **접근법**: 1→ 완료된 Actions run의 job·step 시간을 읽어 중복 비용을 분리한다. 2→ `scripts/ci-scope.mjs`에서 PR merge-base→head와 push before→after를 `git diff --no-renames -z`로 비교한다. 3→ 문서·기존 테스트·CSS Module만 좁게 허용하고 미분류·비교 실패는 전체 검사한다. 4→ `.github/workflows/highschool-quality.yml`의 기존 `verify`·`new-staff-ui` 이름은 유지하고 `always()`와 명시 실패로 분류 오류를 전파한다. 5→ 실제 Git rename·300개 초과 diff·whitespace 오류·PR/main 조건을 `npm run test:ci-scope`로 확인한다. 6→ 월이 바뀌면 당월 계정 사용량을 읽고, 저장소 실행 건수·계정 잔여량·예산 확인을 구분한다.
- **판단 질문**: workflow path 필터로 필수 검사를 통째로 생략하면 Pending으로 남을 수 있다. job 의존 실패를 조건부 skip으로만 처리하면 필수 검사가 성공처럼 보일 수 있어 명시 실패가 필요하다. 일반 TSX도 저장·권한을 호출할 수 있으므로 UI라는 이유로 검사를 줄이지 않는다. 보호 규칙 조회의 HTTP 403은 설정이 없다는 증거가 아니다. 계정 사용량 API의 404와 `user` scope 필요 안내, 저장소 실행 0건도 잔여량이나 초과 사용 허용 여부를 증명하지 않는다.
- **재사용 규칙**: CI 비용 절감은 `실측 시간 → 좁은 허용 목록 → 기존 check 이름·실패 전파 보존 → 전체 diff 회귀 → 로컬 검증` 순서로 처리하고, 게시 제한이 있으면 원격 CI로 검증하지 않는다.

### Xcode 라이브러리 오류와 설치된 Command Line Tools Git 구분하기 (2026-11-01)
- **접근법**: 1→ `/usr/bin/git`의 오류에서 Xcode `CoreDevice`/`Mercury`의 `_XPCTypeBool` 불일치를 확인한다. 2→ 이미 설치된 `/Library/Developer/CommandLineTools/usr/bin/git --version`을 실행한다. 3→ 정상일 때 해당 작업 명령에만 `PATH=/Library/Developer/CommandLineTools/usr/bin:$PATH`를 지정해 Git과 Git을 사용하는 회귀 검사를 실행한다.
- **판단 질문**: 시스템 `xcode-select` 변경·재설치가 현재 CI 문서 작업에 필요하지 않았다. 설치된 정상 바이너리를 명령 단위로 사용해 사용자 환경과 다른 작업을 보존했다. 이 방법은 도구 로딩 오류에만 적용하며 권한 거부나 게시 제한을 우회하는 수단이 아니다.
- **재사용 규칙**: Git 실행 실패는 도구 로딩 오류·접근 거부·저장소 오류를 구분하고, 로딩 오류에는 설치된 정상 도구를 작업 명령에만 지정한다.

### gh 다중 계정과 분해형(NFD) 한글 경로에서 PR 올리기 (2026-11-12)
- **접근법**: push 가 `Permission … denied to <다른 계정>` 403이면 `gh auth status`로 활성 계정을 본다 → 다른 세션이 쓰는 활성 계정을 바꾸지 않고 명령 단위 토큰으로 보낸다: `git -c credential.helper= -c 'credential.helper=!f() { echo username=k10k10k10-git; echo "password=$(gh auth token --user k10k10k10-git)"; }; f' push -u origin HEAD`, `GH_TOKEN=$(gh auth token --user k10k10k10-git) gh pr create …` → 앱의 Auto-fix 는 "gh 활성 계정이 연 PR"에만 켜지므로, 켤 때는 사용자 승인 뒤 `gh auth switch --hostname github.com --user k10k10k10-git` 하고 다른 세션에 되돌리는 명령을 알린다. 이 맥의 워크트리 경로는 NFD(분해형 한글)라 Write/Edit 도구가 NFC로 입력한 `…/고등부/…` 경로를 거부한다 → 셸에서 상대 경로로 파일을 쓰거나 `pwd`가 돌려준 경로를 그대로 쓴다.
- **판단 질문**: `gh auth switch`를 먼저 하지 않았다 — 같은 맥의 다른 저장소 세션(wooriteens-web)이 그 계정으로 push 중이면 403으로 깨진다. 원격 주소나 git 전역 설정을 바꾸지 않았다. 경로 문제를 피하려고 다른 폴더에서 작업하지 않았다.
- **재사용 규칙**: 여러 GitHub 계정이 로그인된 맥에서는 활성 계정을 공유 자원으로 보고 명령 단위 토큰을 쓰며, 전환은 사용자 승인 뒤에만 하고 되돌리는 명령을 남긴다.
- **보강 (2026-11-21)**: NFD 경로는 `git worktree remove <절대경로>`도 깨뜨린다 — 셸이 넘긴 NFC 경로를 등록된 NFD 경로와 다른 자리로 보고 `is not a working tree`로 거절한다(`.git/worktrees/<이름>/gitdir`이 NFD). 경로 대신 **자리 이름(경로 마지막 부분)**으로 `git worktree remove <이름>`이라고 하면 된다. 상주 세션 여럿이 한 계정을 함께 쓸 때는 위 명령 단위 토큰을 작은 실행 파일로 감싸 두고 모두 그것만 쓰게 하면 `gh auth switch`가 필요 없다.

### 우리틴즈 DB 안에서 도는 사본(pg_cron)의 질의가 느릴 때 — 플래너 오추정과 OR 조건 (2026-11-12)
- **접근법**: 1→ 같은 해·같은 크기의 가상 자료(학생 650명·출석 28,600행)로 함수만 따로 재서 느린 단계를 찾는다(`\timing` 으로 내보내기와 계획을 나눠 잼). 2→ 느린 질의를 변수만 상수로 바꿔 `explain (analyze)` 한다. 0055 내보내기는 여러 번 쓰는 CTE(`stu`)를 플래너가 1행으로 짐작해 학생 × 출석을 중첩 반복(1,850만 번 비교, 6.4초)했다. 3→ 질의 글은 원본(`api.platform_export_high_legacy`)과 똑같이 두고 내부 함수 정의에만 `set enable_nestloop = off` 를 붙였다(0.3초, 결과는 시험으로 원본과 대조). 4→ `exists (... where path = p or (path >= p||'/' and path < p||'0'))` 처럼 같은 칸의 같음·범위를 OR 로 묶으면 색인을 못 탄다 → `exists(같음) or exists(범위)` 로 나눈다. 접두사 묶기는 `starts_with` 조인 대신 노드 키를 계산해 같음으로 묶는다(첫 쓰기 15초 → 3초).
- **판단 질문**: 0055 원본 함수를 고치지 않았다(운영에서 쓰는 공개 함수의 본문·지문이 바뀌고 되돌리기가 커진다). CTE 를 임시 표로 바꾸는 재작성도 하지 않았다 — 원본과 글자가 달라지면 "같은 질의"라는 보장을 시험으로만 지켜야 한다.
- **재사용 규칙**: plpgsql 함수가 크기에 비해 느리면 먼저 변수만 상수로 바꾼 `explain (analyze)` 에서 `rows=1` 짐작과 `Rows Removed by Join Filter` 를 본다. 같은 칸의 같음·범위 OR 는 두 exists 로 나눈다.

### Supabase SQL 편집기 자동화로 마이그레이션 리허설·적용할 때의 함정 보강 (2026-11-12)
- **접근법**: 1→ 리허설은 `begin; 적용 본문(begin/commit 줄 뺌); 점검을 임시 표에 모음; 되돌리기 본문; 점검; do $$ raise exception 'REHEARSAL %', (모은 json) $$;` 한 덩어리로 보낸다 — 같은 파일을 먼저 로컬 같은 번호 DB(pg_cron 은 가짜 `cron` 스키마)에서 돌려 본다. 2→ 임시 표를 만들면 확인창이 "Run without RLS / Run and enable RLS" 두 단추로 뜬다 → 본문을 바꾸지 않는 "Run without RLS" 를 누른다. 3→ Run 단추를 눌러도 결과 창이 7초 넘게 "Click Run to execute" 면 한 번 더 누른다. 4→ 끝나면 따로 상태 조회(번호·함수 수·잎 수)로 아무것도 남지 않았음을 확인한다.
- **판단 질문**: 막힌 계획의 `updates` 는 SQL NULL 이 아니라 JSON null(`'null'::jsonb`)로 오므로 `coalesce(p->'updates', '{}')` 가 막지 못한다(리허설이 `jsonb_object_keys on a scalar` 로 멈췄다) → `jsonb_typeof(...) = 'object'` 로 가린다. ego-browser 작업 공간이 라운드 사이에 사용자 소유로 넘어가 있으면(`EGO_TASK_SPACE_NAME_IN_USE`) 가져오지 않고 새 이름으로 만들었다.
- **재사용 규칙**: 운영 리허설 SQL 은 항상 로컬 같은 번호 DB 에서 먼저 끝까지 돌려 `REHEARSAL` 결과가 나오는지 확인한 뒤 보낸다.

### 여러 세션이 같은 로컬 시험 Postgres 와 마이그레이션 번호를 함께 쓸 때 (2026-11-12)
- **접근법**: 1→ `npm run test:platform-db` 가 실패하면 같은 시험 파일을 `origin/main` 작업 폴더에서 돌려 실패 목록을 `comm` 으로 견준다(0073 뒤 main 자체에서 15건이 이미 실패). 2→ 내 변경으로만 생긴 실패는 메시지를 읽는다: 새 keep 함수는 `platform-dbsafety-db.test.cjs` 의 `KEEP_ADDED`, 학생을 참조하는 새 표는 0053 합치기의 `core.student_reference_counts` 가 알아야 한다(모르면 외래 키를 두지 않고 `core.student_merges` 로 따라가게 했다). 3→ 시간 한도(20초) 초과는 다른 세션이 같은 서버를 쓸 때 생긴다 → 큰 가상 자료 넣기는 주일별로 나눠 넣고, 성능 단언은 넉넉한 회귀 신호로 둔다. 4→ 번호는 형제 메모에 먼저 적고 시작한다(이번에 다른 세션이 0077~0081 을 먼저 운영에 적용 → 0074 는 그 뒤 적용, 되돌리기는 뒤 번호부터).
- **판단 질문**: main 에서도 깨지는 시험을 이 작업에서 고치지 않았다(0073 의 권한 통합 결정에 맞춰 기대값을 바꾸는 일은 그 담당의 범위). 한 번 실패한 무관 시험(attundo, 고등부 앱 렌더 4개)은 따로 다시 돌려 통과를 확인했다.
- **재사용 규칙**: DB 시험 실패는 "main 에서도 깨지나"부터 가른다. 같은 서버를 쓰는 시험의 큰 자료는 한 문장 수천 행 이하로 나눠 넣는다.

### 외부 스킬 설치와 개발 서버를 함께 다룰 때 (2026-11-10)
- **접근법**: 1→ 안내된 `npx skills add …` 대신 GitHub 저장소를 tarball 로 격리 폴더에 받아 SKILL.md·스크립트를 끝까지 읽음 2→ 스크립트에서 `child_process`·외부 전송·지정 폴더 밖 쓰기를 grep 으로 확인 3→ 스킬 폴더만 `~/.claude/skills/<이름>` 에 복사(외부 CLI 실행 없음) 4→ 화면을 확인하는 동안에는 `next dev` 를 띄운 채 `npm run build` 를 돌리지 않는다 — 같은 `.next` 를 덮어써 dev 서버가 `Cannot find module './vendor-chunks/…'`·정적 파일 404 로 망가진다. 망가지면 서버를 끄고 `.next` 를 지운 뒤 다시 띄운다.
- **판단 질문**: npx 설치 도구는 내려받은 코드를 바로 실행하므로 쓰지 않았다. Lucian UX/UI 요소는 대부분 340×390 크기의 시연 장면(가짜 진행 단계 포함)이라 운영 화면에 그대로 넣지 않고, 같은 토큰으로 기존 부품을 다듬었다. 상태가 있는 아이콘(업로드·검색·링크)은 메뉴처럼 실제 상태가 없는 곳에 쓰지 않았다.
- **재사용 규칙**: 외부 스킬은 "받아서 읽고 → 실행 경로 확인 → 폴더 복사"로 설치하고, dev 서버로 확인하는 동안의 빌드는 서버를 끈 뒤에 한다.

### 플랫폼 이관 PR을 병합한 뒤 자동 검사가 줄줄이 실패할 때 (2026-11-12)
- **접근법**: 1→ `gh pr checks <번호>`와 `gh run list --branch main`으로 실패한 작업 이름을 모은다 2→ 각 실패를 `gh run view <id> --log-failed | grep -iE "error|fail"`로 첫 오류 줄까지 좁힌다 3→ 로컬에서 같은 시험 하나만 다시 돌려 재현한다(`npx playwright test --config=... -g "<시험 이름>" --project=<하나>`) 4→ 빈 화면이면 실패 결과의 `trace.zip`을 풀어 `grep -o 'pageError[^}]*'`로 브라우저 예외를 읽는다 5→ 원인별로 고치고 전체 묶음을 로컬에서 끝까지 돌린 뒤 PR에 올린다.
- **판단 질문**: 이관 PR(#123)에서 "변경 분류" 단계가 `git diff --check`(파일 끝 빈 줄)로 실패하자 뒤따르는 품질 검사들이 **실행조차 안 돼** 다른 회귀(합성 하네스의 `process is not defined`, 활동 기록 계약의 import 허용 목록)가 가려져 있었다. 첫 실패만 고치고 끝내지 않고, 분류가 통과한 뒤 새로 드러나는 실패까지 다시 봤다. Firebase 에뮬레이터에 묶인 출석부 브라우저 하네스는 시험을 지우거나 건너뛰게 하지 않고, 실행 시간만 묶은 뒤(`timeout-minutes`) 개편을 별도 작업으로 넘겼다 — 40분 넘게 돌며 Actions 시간을 쓰던 실행 2개는 취소했다.
- **재사용 규칙**: SDK·플랫폼을 바꾸는 PR은 병합 전에 `git diff --check origin/main`과 Vite·Node로 앱 코드를 직접 싣는 하네스(`e2e/fixtures/*/start.mjs`, `scripts/test-*-rules.mjs`)를 로컬에서 한 번씩 돌린다. Next.js가 빌드 때 바꿔 주는 `process.env.NEXT_PUBLIC_*`는 Vite 하네스에서 `define`으로 채워야 한다.

### git 이 Xcode 오류로 멈췄을 때 — 다른 git 을 감싸다 원본을 덮어쓴 사고 (2026-11-12)
- **접근법**: 1→ `/usr/bin/git` 이 `xcodebuild -find git` 단계에서 죽으면(macOS 업데이트 뒤 Xcode 와 프레임워크가 안 맞음) 명령마다 `DEVELOPER_DIR=/Library/Developer/CommandLineTools` 를 붙여 Command Line Tools 의 git 을 쓴다 2→ 사용자 터미널은 `sudo xcode-select -s /Library/Developer/CommandLineTools`(사용자가 직접) 또는 Xcode 업데이트로 고친다.
- **판단 질문**: `ln -sf <Xcode git> ~/bin/git` 으로 링크를 만든 뒤 `cat > ~/bin/git` 로 감싸는 스크립트를 썼더니 **링크를 따라가 Xcode 안의 원본 git 바이너리가 그 스크립트로 덮였고**, 스크립트가 자기 자신을 exec 해 끝없이 돌았다(Xcode 의 libexec/git-core/git·git-upload-pack 등도 같은 파일을 가리키는 링크라 성한 사본이 없었고, Time Machine 로컬 스냅숏도 없었다). Command Line Tools git 으로 넘기는 스크립트로 바꿔 멈춤만 풀었고, 원본 복구는 Xcode 재설치·업데이트 몫으로 남았다.
- **재사용 규칙**: 감싸는 스크립트를 쓸 자리는 `rm -f` 로 비운 뒤 새 파일로 만든다 — **기존 링크에 `>` 로 쓰지 않는다**. 시스템·앱 번들 안의 실행 파일을 바꾸는 명령은 쓰기 전에 `ls -la` 로 링크인지 확인한다.
- **보강 (2026-11-12, 0073 작업)**: 같은 증상(`xcode-select: Failed to locate 'git'`)에서 `/Applications/Xcode.app/Contents/Developer/usr/bin/git` 을 **절대 경로로 직접** 부르면 정상 동작했다(`git version 2.50.1`). 감싸는 스크립트나 링크 없이 명령마다 `G=/Applications/Xcode.app/Contents/Developer/usr/bin/git; $G status` 처럼 변수로 쓴다.

### 앱을 다시 열었더니 세션 임시 폴더가 비고, 로컬 Postgres 가 "Unix-domain socket path ... too long" 으로 안 뜰 때 (2026-11-13)
- **접근법**: 1→ `ls <scratchpad>`로 worktree·Postgres.app·대시보드 스크립트가 모두 사라졌는지 본다(`/private/tmp` 아래라 재시작 때 지워진다. 커밋·원격 브랜치·저장소 밖 메모 폴더만 남는다). 2→ worktree 는 `git worktree add -b <새 브랜치> <scratchpad>/wt-x origin/main` + `ln -s <원래 저장소>/node_modules` 로 다시 만든다. 지워진 worktree 가 아직 그 브랜치를 잡고 있다고 나오므로 같은 브랜치 이름은 쓰지 않는다(`git worktree prune`은 다른 세션 기록까지 건드려 쓰지 않았다). 3→ Postgres.app dmg 는 내려받기 승인을 다시 받고 `codesign --verify --deep --strict` 확인 뒤 풀어서 `pg_ctl -o "-c listen_addresses=127.0.0.1 -p 5432 -c unix_socket_directories= ..."` 로 띄운다 — `-k <scratchpad 경로>`는 경로가 103바이트를 넘어 FATAL 로 꺼진다. 4→ 55445→5432 전달기(`net.createServer` 한 줄 스크립트)를 백그라운드로 다시 띄우고 `psql -p 55445` 로 확인한다. 5→ 대시보드 SQL 스크립트는 이 세션 대화 기록(jsonl)에서 이전 내용을 찾아 다시 쓴다.
- **판단 질문**: 로컬 시험 없이 스테이징에만 확인하는 길은 기각 — 0084 DB 에 0086 만 얹는(운영과 같은 순서) 시험과 되돌리기 시험은 로컬에서만 안전하게 반복할 수 있다. 소켓 경로를 짧은 `/tmp/x` 로 옮기는 것도 기각 — 다른 세션 Postgres 와 겹칠 수 있고 TCP 만으로 시험 도구(harness.cjs)가 충분하다.
- **재사용 규칙**: 재시작 뒤에는 "임시 폴더에 있던 것은 전부 없다"고 보고 worktree·DB·스크립트를 새로 만들고, 같은 이름 브랜치·같은 TaskSpace 이름 재사용 여부를 먼저 확인한다.

### 휴대전화 맨 위 줄에서 가운데 글자를 정확히 가운데로 둘 때 — 줄바꿈되는 flex 에서 기준 폭을 박지 않기 (2026-11-19)
- **접근법**: 1→ Playwright(WebKit `devices['iPhone 14']`·Chromium `isMobile`)로 가운데 요소 중심 − 화면 폭/2 를 재서 어긋남(17.5px)과 원인(왼쪽 테마 120px ↔ 오른쪽 로그아웃 85px)을 숫자로 잡는다 2→ 오른쪽에 `flex: 0 1 120px` 을 주자 360px 에서 로그아웃이 다음 줄로 내려갔다 — `flex-wrap` 의 줄 나누기는 줄어들기 전 기준 폭(flex-basis·min-width)으로 정한다 3→ 양옆에 `flex: 1 1 0; min-width: max-content`, 가운데에 `flex: 0 0 auto` 를 주면 줄 나누기는 내용 폭으로(예전과 같음), 남는 자리는 양옆이 똑같이 나눠 가운데가 정확히 맞는다(자리가 모자라면 한쪽이 내용 폭에 걸려 조금 벗어날 뿐 줄바꿈하지 않음) 4→ 폭 360·375·390·430 × 글자 100·150·200% 에서 겹침·화면 밖을 다시 잰다.
- **판단 질문**: 사용자가 말한 대로 테마 아이콘을 줄이지 않았다 — 누르는 대상 40px 규칙(`tests/tap-targets.test.cjs`)에 걸린다. 3칸 격자(`1fr auto 1fr`)도 기각 — 글자가 커지면 줄바꿈을 못 해 겹치거나(예전 사고) 화면 밖으로 나간다.
- **재사용 규칙**: 줄바꿈되는 flex 줄에서 양옆 폭을 맞출 때는 기준 폭을 박지 말고 `flex: 1 1 0` + `min-width: max-content` 로 남는 자리만 나눈다.
- **보강(같은 날)**: 창을 열 때 제목(`tabIndex -1`)에 준 초점은 크롬에서는 `:focus-visible` 이 아니지만 아이폰 사파리는 테두리를 그린다(제목이 입력 칸처럼 보임) — 누르는 대상이 아닌 제목에만 `outline:none` 을 준다. 사용자가 말한 "옆으로 넘기면 유격"은 크롬·WebKit 어느 쪽에서도 문서 넘침으로 재현되지 않았고, 대신 구역마다 좌우 여백이 12/16/8px 로 달랐다 — 재현이 안 되면 잴 수 있는 차이(여백)를 먼저 맞추고 실제 기기 확인을 남긴다.

### 셸에서 "조건이 맞을 때만 병합" 사슬이 here-doc 뒤 줄바꿈에서 끊겨 조건과 상관없이 병합됨 (2026-11-20)
- **접근법**: 1→ `git fetch` 후 `M=$(git rev-parse --short origin/main)` 로 지금 main 을 읽는다. 2→ 검사 기준과 다르면 **그 명령에서 바로 끝낸다**: `if [ "$M" != "<검사 기준>" ]; then echo "main moved"; exit 1; fi` 를 한 줄로 두고, 병합(`gh pr merge`)은 반드시 그 뒤 **같은 셸 블록 안에서** 실행한다. 3→ 사슬 중간에 here-doc(`python3 - <<'EOF' … EOF`)이 있으면 `EOF` 줄 뒤의 다음 줄은 `&&` 로 이어지지 않는 **새 명령**이다 — 조건·here-doc·병합을 서로 다른 Bash 호출로 나누는 것이 가장 안전하다. 4→ 이미 잘못 병합됐으면 숨기지 말고 병합된 main 을 `npm run check -- <병합 전 기준>` 으로 바로 검사하고(바뀐 파일이 DB 를 건드리면 전체 검사가 돈다), 결과를 PR 본문에 "병합 뒤 기록"으로 적는다.
- **판단 질문**: 되돌리기 PR 은 만들지 않았다 — 병합된 main 의 전체 검사(DB 451개 포함)가 통과했고, 함께 들어온 변경(#134·#145)과 바뀐 파일이 겹치지 않았기 때문. 검사가 실패했다면 OPERATIONS.md "되돌리기" 순서(이전 배포로 → 되돌리기 PR)를 따랐을 것. 브랜치를 main 위로 다시 올리는 강제 푸시는 자동 모드에서 거절되므로 `git merge origin/main` 으로 합쳐 보통 푸시로 올렸다(검사 스크립트도 이 방법을 안내한다).
- **재사용 규칙**: 되돌리기 어려운 명령(병합·배포)의 전제 조건은 here-doc 이 없는 별도 호출에서 `exit 1` 로 멈추게 하고, 병합은 그 다음 호출에서만 한다.

### zsh 에서 `for x in $목록` 이 단어로 나뉘지 않아 "변경 없음" 비교가 늘 참이 됨 (2026-11-21)
- **접근법**: 파일 목록을 변수에 담아 하나씩 `git diff --quiet A B -- "$x"`로 비교했더니 모든 커밋이 "바꾼 파일 1개 중 1개 같음"으로 나왔다 → 개수가 전부 1인 것을 이상하게 보고 의심했다 → zsh 는 bash 와 달리 따옴표 없는 `$f`를 단어로 나누지 않아, 줄바꿈이 든 목록 전체가 경로 하나로 넘어갔다. 그런 경로와 맞는 파일이 없으니 `git diff --quiet`는 차이 0으로 성공했다 → `bash -c '… while IFS= read -r x; do …; done < <(git diff-tree --no-commit-id --name-only -r "$c")'`로 다시 돌리니 실제 차이가 나왔다.
- **판단 질문**: 첫 결과("전부 같음")를 믿고 worktree 를 지우지 않았다. 개수가 모두 1이라는 것 자체가 신호였다. `setopt sh_word_split`로 셸 설정을 바꾸지 않았다 — 다른 명령에 영향을 주므로, 그 한 번만 bash 로 돌렸다. "같음"으로 판정하는 비교에는 파일이 실제로 있는지(`git cat-file -e <rev>:"$x"`)도 함께 확인했다.
- **재사용 규칙**: 이 맥의 Bash 도구 셸은 zsh 다 — 목록을 하나씩 도는 반복은 `while IFS= read -r` + bash 로 쓰고, "차이 없음"을 근거로 무언가를 지우기 전에는 비교한 대상 수가 그럴듯한지 먼저 본다.

### 맥에서 음성메모(m4a)를 밖으로 보내지 않고 받아쓰기 — 명령줄 도구는 권한 창에서 죽고, 메인 스레드를 막으면 결과가 안 옴 (2026-11-22)
- **접근법**: whisper·ffmpeg 가 없어서 macOS 내장 `SFSpeechRecognizer`(ko-KR, `requiresOnDeviceRecognition = true`)로 작은 Swift 도구를 만들었다 → ① 그냥 실행하니 SIGABRT, 충돌 기록(`~/Library/Logs/DiagnosticReports/*.ips`)의 namespace 가 TCC 였다. 권한 판정이 이 도구를 띄운 앱(Claude 앱) 기준이라 그 앱의 Info.plist 에 `NSSpeechRecognitionUsageDescription`이 없어서 죽은 것이다 → `.app` 묶음(Info.plist 에 그 키·`CFBundleExecutable`)으로 만들고 `codesign -s - --force` 뒤 `open -n -W X.app --args <입력> <결과파일>`로 따로 띄우니 권한 창이 그 앱 이름으로 떴다(결과는 stdout 이 아니라 파일로) ② 권한 허용(상태 3) 뒤에도 15분 동안 결과가 0이었다. 인식 콜백은 메인 큐로 오는데 메인 스레드를 `DispatchSemaphore.wait`로 막아 둔 교착이었다 → 세마포어를 빼고 `RunLoop.main.run()` + 콜백 안에서 `exit(0)`으로 바꾸니 7분짜리 파일이 몇 분 안에 끝났다.
- **판단 질문**: whisper 설치·모델 내려받기(수백 MB~GB)는 하지 않았다 — 내려받기는 사용자 허락이 필요하고, 기기 안 인식으로 충분한지 먼저 볼 수 있었다. 클라우드 받아쓰기 서비스는 쓰지 않았다 — 교회 대화라 실명이 섞인다. 진행이 안 보일 때 오래 기다리지 말라고 결과 파일에 START/AUTH/PARTIAL/FINAL 단계 표시를 쓰게 했다(이것으로 ②가 "권한 대기"가 아니라 "권한 뒤 멈춤"임을 갈랐다).
- **재사용 규칙**: 권한이 필요한 macOS API(음성·마이크·카메라·사진)를 명령줄에서 쓸 때는 처음부터 `.app` 묶음 + `open -n -W`로 띄우고 결과는 파일로 받는다. 콜백을 기다릴 때는 메인 스레드를 막지 말고 `RunLoop.main.run()`. 두 사람 대화·잡음이 섞인 녹음은 받아쓰기 품질이 낮다 → 뽑은 내용은 "추정"으로 표시한다.

### 브라우저 테스트가 고치기 전 화면을 보고 통과함 — 합성 서버는 시작할 때 한 번만 묶는다 (2026-12-27)
- **접근법**: 1→ 수련회 이동 메뉴를 고친 뒤 새 스탭 브라우저 테스트가 통과했는데, 다음 단계 코드로 서버를 새로 띄우니 같은 메뉴에서 `toBeInViewport` 가 실패했다. 2→ `highschool-app/e2e/fixtures/new-staff/start.mjs` 는 시작할 때 화면을 한 번 묶고 바뀐 파일을 다시 읽지 않는다. 앞의 통과는 옛 코드의 결과였다. 3→ 서버를 내가 띄운 pid 로 끄고 다시 띄운 뒤 실패한 항목부터 돌렸다. 4→ 전후 그림도 같은 이유로 중간 빌드가 섞일 수 있어, "전"은 `git worktree add --detach <폴더> <배포된 커밋>` 으로 따로 만들어 찍었다.
- **판단 질문**: 서버에 감시 기능을 붙이지 않았다 — 테스트 도중 다시 묶이면 결과가 흔들린다. 고친 이동 메뉴는 옆으로 밀기 대신 줄바꿈으로 두었다. "권한 필요" 글자가 붙으면 마지막 목적지가 화면 밖에 숨기 때문이다.
- **재사용 규칙**: 코드를 바꿨으면 4179 합성 서버를 다시 띄운 뒤 브라우저 테스트를 돌리고, 이미 떠 있는 서버로 얻은 통과는 근거로 쓰지 않는다.

### 휴대폰 입력칸 높이가 규칙은 있는데 적용되지 않음 — 같은 무게의 뒤쪽 기본 규칙이 이김 (2026-12-27)
- **접근법**: 1→ `highschool-app/src/app/globals.css` 에 `@media (pointer: coarse)` 안의 `.input { min-height: 44px }` 가 있는데 실제 화면은 36px 이었다. 2→ 미디어 쿼리는 우선순위를 올리지 않으므로, 파일에서 더 아래에 있는 기본 `.input` 규칙이 이긴 것이다. 3→ 터치 규칙을 기본 규칙 뒤로 옮기고, 검사도 "규칙이 있다"가 아니라 "마지막 기본 규칙보다 뒤에 있다"를 보도록 바꿨다.
- **판단 질문**: `!important` 로 이기게 하지 않았다. 화면별로 크기를 정한 곳까지 함께 덮기 때문이다.
- **재사용 규칙**: 미디어 쿼리로 덮는 값은 기본 규칙보다 뒤에 두고, 글자 찾기 검사만 믿지 말고 휴대폰 화면에서 실제 높이를 잰다.

### 화면에서 '고치기'를 없앨 때 함께 사라지는 것 — 펼쳐 읽던 길과 할 일 숫자 (2026-12-31)
- **접근법**: 1→ 바나바팀 새친구 화면을 보기만으로 바꾸며 저장 함수와 고치기 창을 지웠다. 2→ 가상 자료로 띄워 보니 고치기 창이 긴 메모를 끝까지 읽는 유일한 길이었다. 읽기만 하는 한 사람 창을 따로 두었다. 3→ 마이페이지의 '처리할 새친구' 숫자는 더 줄어들지 않는 숫자가 되어, 숫자를 빼고 새 업무 자리로 가는 링크로 바꿨다. 4→ 새 안내의 `text-sky-900` 은 `highschool-app/src/app/theme-compat.css` 의 다크 재매핑에 없어 어두운 화면에서 읽히지 않았다. 목록에 있는 `text-sky-800` 으로 바꿨다.
- **판단 질문**: 기록과 읽기 권한은 건드리지 않았다. 다른 화면(인물 통합검색·학생 앱)이 같은 기록을 읽는다. 다크 재매핑 목록에 900 을 더하지도 않았다. 안내 하나 때문에 모든 화면의 색 규칙을 늘리게 된다.
- **재사용 규칙**: 기능을 끌 때는 "이 창이 하던 다른 일(전체 읽기·복사·연락)"과 "이 숫자를 할 일로 읽는 자리"를 먼저 찾는다. 가상 화면 시험이 떨어지면 고치기 전 `main` 사본에서도 같은 시험을 세 번 돌려, 내 변경 때문인지 이 컴퓨터의 브라우저 차이인지 가른 뒤 고친다.

### 전체 색 교체에서 "남은 옛 색 0건"을 믿을 수 있게 만들기 — 빈 화면도 0건이다 (2027-01-01)
- **접근법**: 1→ `highschool-app/src/app/{globals,palette,theme-compat}.css` 의 토큰과 TSX·인쇄 HTML에 박힌 색값을 한꺼번에 바꿨다. 2→ 합성 자료를 주는 로컬 가짜 DB에 앱을 붙여 모든 주소·탭·창을 열고, 요소마다 계산된 색의 색상각과 글자 대비를 쟀다. 3→ 첫 결과 "초록 0·낮은 대비 0"은 거짓이었다. 가짜 DB가 죽어 화면이 비어 있었다. 4→ 서버가 죽으면 멈추게 하고, 일부러 초록 글자를 넣어 잡히는지 확인한 뒤 다시 돌려 `palette.css` 에 없던 `lime` 배지를 찾았다. 5→ 마지막에 그림을 모아 눈으로 봤더니, 색은 맞지만 로고가 아닌 마이페이지 아이콘이 나왔다.
- **판단 질문**: 대비가 낮은 글자를 전부 고치지 않았다. 바꾸기 전 `main` 빌드도 같은 각본으로 재서 이번에 나빠진 것만 고쳤다. 데이터에 저장된 옛 기본 강조색도 DB를 고치지 않고 읽을 때 새 기본값으로 본다(`forms.ts`).
- **재사용 규칙**: "0건"을 보고하기 전에 일부러 틀린 값을 넣어 검사가 잡는지 본다. 색 검사는 숫자와 모음 그림을 둘 다 본다. PC 화면의 본문은 iframe 안에 있으니 그 안을 잰다.
