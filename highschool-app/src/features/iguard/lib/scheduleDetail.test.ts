import { describe, expect, it } from "vitest";
import { editScheduleDetail, readScheduleDetail, scheduleDetailError } from "./scheduleDetail";

describe("스탭 전체 큐싯의 시간별 진행 내용", () => {
  it("기존 시간 표기 아래의 할 일과 시간 앞 메모를 보존한다", () => {
    const text = "등록 전 준비\r\n* 13:50\r\n- 등록부스 설치\r\n- 초반 동선 대기\r\n* 14:15\r\n- 1차 인원보고";

    expect(readScheduleDetail(text)).toEqual({ text, groups: [
      { id: 0, time: "", tasks: "등록 전 준비" },
      { id: 1, time: "13:50", tasks: "- 등록부스 설치\n- 초반 동선 대기" },
      { id: 2, time: "14:15", tasks: "- 1차 인원보고" },
    ] });
  });

  it("시간과 할 일을 한 줄에 적은 기존 내용을 읽는다", () => {
    expect(readScheduleDetail("8:30 등록 준비\n동선 대기\n09:15 인원보고").groups).toEqual([
      { id: 0, time: "08:30", tasks: "등록 준비\n동선 대기" },
      { id: 1, time: "09:15", tasks: "인원보고" },
    ]);
  });

  it("빈 묶음을 추가할 때 이전 텍스트를 그대로 둔다", () => {
    const original = readScheduleDetail("8:30 등록 준비\r\n  동선 대기");
    const edit = editScheduleDetail(original, [...original.groups, { id: 1, time: "", tasks: "" }]);
    expect(edit.text).toBe(original.text);
  });

  it("같은 시간의 여러 줄을 시간 하나와 함께 호환되는 텍스트로 저장한다", () => {
    const groups = [
      { id: 0, time: "8:30", tasks: "등록 준비\n  장비 점검\n08:45 추가 확인" },
      { id: 1, time: "24:30", tasks: "야간 점검" },
    ];
    const edited = editScheduleDetail(readScheduleDetail(), groups);

    expect(edited.text).toBe("* 08:30\n등록 준비\n  장비 점검\n08:45 추가 확인\n* 24:30\n야간 점검");
    expect(readScheduleDetail(edited.text).groups).toEqual([{ ...groups[0], time: "08:30" }, groups[1]]);
    expect(scheduleDetailError(edited)).toBeNull();
  });

  it("시간 없이 할 일을 입력할 수 있고 잘못된 시간은 저장 전에 안내한다", () => {
    const original = readScheduleDetail("안내 물품 준비");
    expect(scheduleDetailError(original)).toBeNull();

    const edited = editScheduleDetail(original, [{ ...original.groups[0], time: "14:70" }]);
    expect(scheduleDetailError(edited)).toContain("13:50");
  });
});
