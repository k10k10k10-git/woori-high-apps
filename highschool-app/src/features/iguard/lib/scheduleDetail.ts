import { isValidTime, normalizeTime } from "./cueSheet";

export type ScheduleDetailGroup = { id: number; time: string; tasks: string };

export type ScheduleDetailDraft = {
  text: string;
  groups: ScheduleDetailGroup[];
};

const TIME_HEADER = /^(\*\s*)?(\d{1,2}:\d{2})(?:\s+(.*))?$/;

export function readScheduleDetail(text = ""): ScheduleDetailDraft {
  const lines = text.split(/\r\n?|\n/);
  const headers = lines.map(line => TIME_HEADER.exec(line.trim()));
  const hasMarkedTime = headers.some(header => header?.[1] && isValidTime(header[2]));
  const groups: ScheduleDetailGroup[] = [];
  let time = "";
  let tasks: string[] = [];

  function addGroup() {
    const body = tasks.join("\n").trimEnd();
    if (time || body) groups.push({ id: groups.length, time, tasks: body });
  }

  for (const [index, line] of lines.entries()) {
    const header = headers[index];
    if (header && isValidTime(header[2]) && (header[1] || !hasMarkedTime)) {
      addGroup();
      time = normalizeTime(header[2]);
      tasks = header[3] ? [header[3]] : [];
    } else {
      tasks.push(line);
    }
  }
  addGroup();
  if (groups.length === 0) groups.push({ id: 0, time: "", tasks: "" });
  return { text, groups };
}

function toDetailText(groups: ScheduleDetailGroup[]): string {
  return groups.map(({ time, tasks }) => {
    const normalized = normalizeTime(time);
    return [normalized && `* ${normalized}`, tasks.trimEnd()].filter(Boolean).join("\n");
  }).filter(Boolean).join("\n");
}

export function editScheduleDetail(draft: ScheduleDetailDraft, groups: ScheduleDetailGroup[]): ScheduleDetailDraft {
  const text = toDetailText(groups);
  return { groups, text: text === toDetailText(draft.groups) ? draft.text : text };
}

export function scheduleDetailError(draft: ScheduleDetailDraft): string | null {
  return draft.groups.some(group => !isValidTime(group.time.trim()))
    ? "내용의 시간은 13:50처럼 입력해주세요. 시간이 없는 할 일은 시간 칸을 비워두세요."
    : null;
}
