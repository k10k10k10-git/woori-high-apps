"use client";

import { useRef, useState, type FormEvent } from "react";
import { APPLICATION_NAME_LIMIT } from "@/features/retreatApplication/application";
import {
  partialScheduleLimit, readTeacherAttendanceAnswers, teacherAttendanceDepartments, teacherAttendanceStatuses,
} from "@/features/retreatApplication/teacherAttendance";
import { useSubmitLock } from "@/lib/useSubmitLock";
import styles from "../../../application.module.css";

export default function TeacherAttendanceForm({ retreatId, formId }: { retreatId: string; formId: string }) {
  const { busy, run } = useSubmitLock();
  const [attendance, setAttendance] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");
  const responseId = useRef<string | null>(null);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const answers = readTeacherAttendanceAnswers({
      name: fields.get("name"), bu: fields.get("bu"), status: fields.get("status"),
      partialSchedule: fields.get("partialSchedule") ?? "",
    });
    if (!answers) {
      setError("이름과 소속, 참석 여부를 확인해 주세요. 부분참이면 참석 일정을 입력해 주세요.");
      return;
    }
    void run(async () => {
      setError("");
      try {
        const id = responseId.current ??= crypto.randomUUID();
        const response = await fetch("/api/retreat-applications/teacher-attendance", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id, retreatId, formId, answers }),
        });
        const result = await response.json();
        if (response.ok && result?.submitted === true) {
          setSubmitted(true);
          return;
        }
        if (typeof result?.error === "string") {
          setError(result.error);
          return;
        }
      } catch { /* 입력을 유지해 같은 응답으로 다시 시도할 수 있게 한다. */ }
      setError("참석 응답을 제출하지 못했습니다. 잠시 후 다시 시도해 주세요.");
    });
  }

  if (submitted) return <p className={styles.notice} role="status">참석 응답을 제출했습니다.</p>;

  return <form className={styles.form} onSubmit={submit} aria-label="교사 참석 응답">
    <fieldset disabled={busy} className={styles.field}>
      <div className={styles.fields}>
        <div className={styles.field}>
          <label htmlFor="teacher-name">이름</label>
          <input className={styles.control} id="teacher-name" name="name" autoComplete="name" maxLength={APPLICATION_NAME_LIMIT} required />
        </div>
        <div className={styles.field}>
          <label htmlFor="teacher-department">소속</label>
          <select className={styles.control} id="teacher-department" name="bu" defaultValue="" required>
            <option value="" disabled>선택해 주세요</option>
            {teacherAttendanceDepartments.map(department => <option key={department}>{department}</option>)}
          </select>
        </div>
        <fieldset className={styles.field}>
          <legend>참석 여부</legend>
          <div className={`${styles.choices} grid-cols-3`}>
            {teacherAttendanceStatuses.map(status => <label className={styles.choice} key={status}>
              <input type="radio" name="status" value={status} checked={attendance === status}
                onChange={() => setAttendance(status)} required />
              <span>{status}</span>
            </label>)}
          </div>
        </fieldset>
        {attendance === "부분참" && <div className={styles.field}>
          <label htmlFor="teacher-partial-schedule">부분 참석 일정</label>
          <textarea className={styles.control} id="teacher-partial-schedule" name="partialSchedule" rows={2}
            maxLength={partialScheduleLimit} placeholder="예: 토요일 오전 10시부터 오후 5시까지" required />
        </div>}
      </div>
      {error && <p className={styles.error} role="alert">{error}</p>}
      <div className={styles.actions}>
        <button type="submit" className={styles.primary}>{busy ? "제출 중…" : "참석 응답 제출"}</button>
      </div>
    </fieldset>
  </form>;
}
