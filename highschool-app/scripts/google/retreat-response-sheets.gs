const SYNC_URL = "https://woorihigh-app.vercel.app/api/retreat-applications/sheets";
const FILE_KEY_PREFIX = "retreat-sheet:";

// 프로젝트 설정의 스크립트 속성에 RETREAT_SHEETS_SYNC_TOKEN을 저장한 후 한 번 실행한다.
function installRetreatResponseSync() {
  syncRetreatResponseSheets();
  const handler = "syncRetreatResponseSheets";
  if (!ScriptApp.getProjectTriggers().some(trigger => trigger.getHandlerFunction() === handler)) {
    ScriptApp.newTrigger(handler).timeBased().everyMinutes(5).create();
  }
}

function syncRetreatResponseSheets() {
  const properties = PropertiesService.getScriptProperties();
  const token = properties.getProperty("RETREAT_SHEETS_SYNC_TOKEN");
  if (!token) throw new Error("RETREAT_SHEETS_SYNC_TOKEN 스크립트 속성이 필요합니다.");
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return;
  const request = {
    headers: { Authorization: "Bearer " + token },
    followRedirects: false,
    muteHttpExceptions: true,
  };

  try {
    const result = UrlFetchApp.fetch(SYNC_URL, request);
    if (result.getResponseCode() !== 200) throw new Error("응답 조회 실패 (" + result.getResponseCode() + ")");
    const { headings, forms } = JSON.parse(result.getContentText());
    const liveKeys = new Set();
    let failures = 0;
    for (const form of forms) {
      const key = FILE_KEY_PREFIX + form.retreatId + ":" + form.formId;
      liveKeys.add(key);
      try {
        const savedId = properties.getProperty(key);
        const file = savedId ? SpreadsheetApp.openById(savedId) : SpreadsheetApp.create(form.title + " 응답");
        if (!savedId) properties.setProperty(key, file.getId());
        if (DriveApp.getFileById(file.getId()).getSharingAccess() !== DriveApp.Access.PRIVATE) {
          throw new Error("응답 파일이 비공개가 아닙니다.");
        }
        const sheet = file.getSheetByName("신청 응답") || file.getSheets()[0].setName("신청 응답");
        const rows = [headings, ...form.rows].map(row => row.map(value => /^[=+@\-\t\r]/.test(value) ? "'" + value : value));
        const previousRows = sheet.getLastRow();
        if (rows.length > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), rows.length - sheet.getMaxRows());
        sheet.getRange(1, 1, rows.length, headings.length).setNumberFormat("@").setValues(rows);
        if (previousRows > rows.length) sheet.getRange(rows.length + 1, 1, previousRows - rows.length, headings.length).clearContent();
        sheet.setFrozenRows(1);

        if (form.sheetId !== file.getId()) {
          const write = UrlFetchApp.fetch(SYNC_URL, {
            ...request, method: "post", contentType: "application/json",
            payload: JSON.stringify({ retreatId: form.retreatId, formId: form.formId, sheetId: file.getId() }),
          });
          if (write.getResponseCode() !== 200) throw new Error("응답 파일 연결 실패 (" + write.getResponseCode() + ")");
        }
      } catch {
        failures++;
      }
    }
    // 원본 신청서가 삭제되면 동기화가 만든 탭의 응답도 비운다.
    for (const [key, fileId] of Object.entries(properties.getProperties())) {
      if (!key.startsWith(FILE_KEY_PREFIX) || liveKeys.has(key)) continue;
      const stale = SpreadsheetApp.openById(fileId).getSheetByName("신청 응답");
      if (stale && stale.getLastRow() > 1) stale.getRange(2, 1, stale.getLastRow() - 1, headings.length).clearContent();
      properties.deleteProperty(key);
    }
    if (failures) throw new Error("동기화되지 않은 신청서: " + failures + "건");
  } finally {
    lock.releaseLock();
  }
}
