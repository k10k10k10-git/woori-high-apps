export type AttendanceView = "grid" | "session";

/** 출석 탭을 처음 열 때의 보기. 미리 읽기와 화면이 같은 규칙을 써야 같은 자료를 읽는다. */
export function defaultAttendanceView(isMobileView: boolean, teamOverviewOnly: boolean): AttendanceView {
  return isMobileView && !teamOverviewOnly ? "session" : "grid";
}
