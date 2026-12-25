# 수련회 신청서와 응답 시트

수련회를 고르고 **행정 → 신청서**를 엽니다. 제목, 성구, 일정, 장소, 주소, 입금 일정, 입금 계좌를 작성하고 **생성**을 누릅니다. 각 신청서는 공유 링크가 다릅니다. 비공개 응답 시트가 준비되면 참가자가 제출할 수 있습니다. **접수 마감**을 누르면 새 제출을 막습니다.

응답은 먼저 해당 신청서의 비공개 원장에 저장됩니다. Google Apps Script가 5분마다 신청서별로 독립된 Google Sheets 파일을 만들고 신청 응답 탭을 원장과 맞춥니다. 이 탭은 동기화가 관리합니다. 별도 메모는 다른 탭에 작성하세요. 시트 연결과 소유 계정 권한은 운영 담당자가 관리합니다.

## 최초 연결

1. 문의처를 표시하려면 통합 앱 운영 환경에 `RETREAT_APPLICATION_CONTACT_NAME`과 `RETREAT_APPLICATION_CONTACT_PHONE`을 지정합니다.
2. 길이가 32자 이상인 임의 토큰을 생성하고 Vercel의 Production 비밀 환경 변수 `RETREAT_SHEETS_SYNC_TOKEN`에 저장합니다. 앱은 기존 서버 전용 Supabase 서비스 자격을 사용합니다.
3. 응답 파일을 소유할 Google 계정에서 비공개 Apps Script 프로젝트를 만듭니다. [동기화 코드](../scripts/google/retreat-response-sheets.gs)를 붙여 넣고, [매니페스트](../scripts/google/retreat-response-sheets.manifest.json)를 Apps Script의 `appsscript.json`에 적용합니다. 프로젝트 설정의 스크립트 속성 `RETREAT_SHEETS_SYNC_TOKEN`에 같은 토큰을 저장합니다.
4. 새 환경 변수와 앱 코드가 운영에 반영된 뒤 `installRetreatResponseSync`를 한 번 실행하고 Google에서 요청한 권한을 승인합니다. 웹 앱 배포나 공개 공유는 필요 없습니다. 시트 자동 생성 및 동기화는 트리거를 만든 계정으로 실행됩니다.
5. 스크립트의 실행 기록에서 동기화 성공을 확인합니다. Google Sheets 파일의 일반 액세스는 제한됨으로 두고, 참여자 데이터를 볼 행정 담당자만 별도로 공유하세요.

동기화가 실패해도 제출은 비공개 원장에 남아 다음 실행에 반영됩니다. 수련회를 삭제하면 다음 동기화에서 이 기능이 만든 시트의 응답을 비웁니다. 보유 기간 만료나 시트 사본 보관은 운영 담당자가 확인합니다.
