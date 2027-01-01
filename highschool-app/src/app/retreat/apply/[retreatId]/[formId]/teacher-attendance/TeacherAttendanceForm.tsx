"use client";

import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, CalendarBlank, Check, MapPin } from "@phosphor-icons/react";
import { APPLICATION_NAME_LIMIT, DECISIONS, isApplicationName } from "@/features/retreatApplication/application";
import { formatApplicationDates } from "@/features/retreatApplication/dates";
import { applicationAccent, type PublishedRetreatFormDetails } from "@/features/retreatApplication/forms";
import {
  encryptInsuranceNumber, formatResidentNumber, residentNumberPattern, type InsuranceCiphertext, type InsurancePublicKey,
} from "@/features/retreatApplication/insuranceCrypto";
import {
  hasTeacherPartialAttendance, isCarpoolSeatCount, maxCarpoolSeats, partialScheduleLimit, readTeacherAttendanceAnswers,
  teacherAttendanceStatuses, teacherCarpoolChoiceRequired, teacherCarpoolSeatsRequired,
  teacherPartialAttendanceRequired, teacherPartialDates, teacherTravelOptions,
} from "@/features/retreatApplication/teacherAttendance";
import { useSubmitLock } from "@/lib/useSubmitLock";
import Choices, { Required } from "../../../ApplicationChoices";
import styles from "../../../application.module.css";

type Screen = "intro" | 0 | 1 | 2 | "done";
type Details = Pick<PublishedRetreatFormDetails,
  "retreatName" | "title" | "titleAccent" | "titleAccentColor" | "scripture" | "dates" | "venue" | "address">;

const steps = ["기본 정보·참석", "보험·기타", "제출 확인"] as const;
const statuses = teacherAttendanceStatuses.filter(status => status !== "불참");
const attendanceLabels = ["전체 참석", "부분 참석"];
const carpoolLabels = ["가능합니다", "불가능합니다"];
const consentLabels = ["동의합니다.", "동의하지 않습니다."];
const exampleNumber = "000000-0000000";
const icon = { "aria-hidden": true, size: 19 } as const;
const emptyDraft = {
  name: "", status: "", partialDate: "", departureTime: "", travel: "", departurePlace: "",
  childrenCount: "", consent: "", carpoolAvailable: "", carpoolSeats: "",
};

function VehicleNotice() {
  return <div className={styles.notice}>
    <strong>수련회 차량 이용 안내</strong>
    <p>교회 드림센터에는 주차할 수 없습니다.<br />
      버스로 함께 가는 선생님들께서는 대중교통을 이용해 주세요.</p>
  </div>;
}

export default function TeacherAttendanceForm({ retreatId, formId, details, open, posterSrc, insuranceKey }: {
  retreatId: string; formId: string; details: Details; open: boolean; posterSrc?: string; insuranceKey?: InsurancePublicKey;
}) {
  const { busy, run } = useSubmitLock();
  const [screen, setScreen] = useState<Screen>("intro");
  const [draft, setDraft] = useState(emptyDraft);
  const [insuranceNumber, setInsuranceNumber] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");
  const responseId = useRef<string | null>(null);
  const pendingInsurance = useRef<InsuranceCiphertext | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const focusOnChange = useRef(false);
  const partial = draft.status === "부분참";
  const showDeparturePlace = partial && !!draft.travel;
  const selfDrive = partial && draft.travel === "자차 이용";
  const offersCarpool = selfDrive && draft.carpoolAvailable === "yes";
  const seatCount = Number(draft.carpoolSeats);
  const departurePlaceLabel = draft.travel === "카풀 필요" ? "카풀 출발지" : "자차 출발지";
  const consent = insuranceKey ? draft.consent : "no";
  const insuranceAgreed = consent === "yes";
  const dates = teacherPartialDates(details.dates);
  const dateLabels = dates.map((date, index) =>
    formatApplicationDates(date, "with-weekday") + (index === 0 ? " 오후 이후" : " 오전 이후"));
  const accent = details.titleAccent ?? "";
  const accentStart = accent ? details.title.indexOf(accent) : -1;
  const accentColor = applicationAccent(details.titleAccentColor);
  const answers = readTeacherAttendanceAnswers({
    name: draft.name, status: draft.status, partialDate: partial ? draft.partialDate : "",
    departureTime: partial ? draft.departureTime : "", travel: partial ? draft.travel : "",
    departurePlace: showDeparturePlace ? draft.departurePlace : "",
    childrenCount: draft.childrenCount, insuranceConsent: consent ? insuranceAgreed : null,
    ...(selfDrive && draft.carpoolAvailable ? { carpoolAvailable: offersCarpool } : {}),
    ...(offersCarpool ? { carpoolSeats: seatCount } : {}),
  });

  useEffect(() => {
    if (!focusOnChange.current) return;
    focusOnChange.current = false;
    window.scrollTo({ top: 0, behavior: "instant" });
    heading.current?.focus({ preventScroll: true });
  }, [screen]);

  function go(next: Screen) {
    setError("");
    focusOnChange.current = true;
    setScreen(next);
  }

  function change(field: keyof typeof emptyDraft, value: string) {
    setDraft(current => ({ ...current, [field]: value }));
  }

  function changeInsuranceNumber(number: string) {
    if (number === insuranceNumber) return;
    pendingInsurance.current = null;
    setInsuranceNumber(number);
  }

  function next(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (screen === 0) {
      if (!isApplicationName(draft.name.trim()) || !statuses.some(status => status === draft.status)) {
        setError("성함을 입력하고 참석 여부를 선택해 주세요.");
      } else if (partial && !hasTeacherPartialAttendance(draft)) {
        setError(teacherPartialAttendanceRequired);
      } else if (selfDrive && !draft.carpoolAvailable) {
        setError(teacherCarpoolChoiceRequired);
      } else if (offersCarpool && !isCarpoolSeatCount(seatCount)) {
        setError(teacherCarpoolSeatsRequired);
      } else {
        go(1);
      }
      return;
    }
    if (insuranceAgreed && !residentNumberPattern.test(insuranceNumber)) {
      setError("주민등록번호를 13자리로 입력해 주세요.");
      return;
    }
    if (!answers) {
      setError("부분 참석 정보, 자녀 참석 인원과 보험 동의를 확인해 주세요.");
      return;
    }
    if (screen === 1) {
      go(2);
      return;
    }
    void run(async () => {
      setError("");
      try {
        const id = responseId.current ??= crypto.randomUUID();
        let insurance: InsuranceCiphertext | undefined;
        if (insuranceAgreed && insuranceKey) {
          try {
            insurance = pendingInsurance.current ??= await encryptInsuranceNumber(insuranceNumber, insuranceKey, {
              retreatId, formId, id, kind: "teacher",
            });
          } catch {
            setError("보험 번호를 암호화하지 못했습니다. 브라우저를 확인하고 다시 시도해 주세요.");
            return;
          }
        }
        const response = await fetch("/api/retreat-applications/teacher-attendance", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id, retreatId, formId, answers, ...(insurance ? { insurance } : {}) }),
        });
        const result = await response.json();
        if (response.ok && result?.submitted === true) {
          changeInsuranceNumber("");
          setDraft(emptyDraft);
          setSubmitted(true);
          go("done");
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

  const review = [
    ["성함", draft.name.trim()],
    ["참석 여부", attendanceLabels[statuses.findIndex(status => status === draft.status)]],
    ...(partial ? [
      ["부분 참석 날짜", dateLabels[dates.indexOf(draft.partialDate)] ?? formatApplicationDates(draft.partialDate, "with-weekday")],
      ["출발 시간", draft.departureTime.trim()],
      ["이동 수단", draft.travel],
      [departurePlaceLabel, showDeparturePlace ? draft.departurePlace.trim() : ""],
      ...(selfDrive ? [["카풀 운영 가능 여부", carpoolLabels[DECISIONS.findIndex(choice => choice === draft.carpoolAvailable)]]] : []),
      ...(offersCarpool ? [["탑승 가능 인원", `${seatCount}명`]] : []),
    ] : []),
    ["자녀 참석", answers && "childrenCount" in answers && answers.childrenCount ? answers.childrenCount + "명" : ""],
    ["여행자보험 개인정보 동의", consentLabels[DECISIONS.findIndex(choice => choice === consent)]],
  ];

  return <div className={styles.page} data-teacher-attendance="" data-custom-accent={accentColor ? "" : undefined}
    style={accentColor ? { "--accent": accentColor } as CSSProperties : undefined}>
    <div className={styles.column} data-screen={typeof screen === "number" ? "form" : screen}>
      <header className={styles.masthead}><span>분당우리교회 고등부</span><span>교사 참석 확인</span></header>
      <main>
        {screen === "intro" && <>
          <section className={styles.hero} aria-labelledby="teacher-retreat-title">
            {details.retreatName && <p className={styles.eventName}>{details.retreatName}</p>}
            <h1 className={styles.heroTitle} id="teacher-retreat-title" ref={heading} tabIndex={-1}>
              {accentStart < 0 ? details.title : <>
                {details.title.slice(0, accentStart)}<strong>{accent}</strong>{details.title.slice(accentStart + accent.length)}
              </>}
            </h1>
            <blockquote className={styles.verse + " whitespace-pre-wrap"}>{details.scripture}</blockquote>
          </section>
          <dl className={styles.facts}>
            <div><dt><CalendarBlank {...icon} /> 일정</dt><dd>{formatApplicationDates(details.dates, "with-weekday")}</dd></div>
            <div><dt><MapPin {...icon} /> 장소</dt><dd>{details.venue}<small>{details.address}</small></dd></div>
          </dl>
          <section className={styles.feeInfo} aria-label="포스터 및 차량 이용 안내">
            <VehicleNotice />
            {posterSrc && (
              // eslint-disable-next-line @next/next/no-img-element -- 업로드한 포스터를 원본 비율로 표시한다.
              <img className={styles.poster} src={posterSrc} alt="수련회 포스터" decoding="async"
                onError={event => { event.currentTarget.hidden = true; }} />
            )}
          </section>
          {open && !submitted ? <>
            <div className={styles.guideEnd} aria-hidden="true" />
            <div className={styles.startActions}>
              <button type="button" className={styles.primary} onClick={() => go(0)}>
                교사 참석 확인 작성하기 <ArrowRight {...icon} />
              </button>
            </div>
          </> : <p className={styles.notice} role="status">
            {submitted ? "참석 응답을 제출했습니다." : "교사 참석 응답 접수가 마감되었습니다."}
          </p>}
        </>}

        {typeof screen === "number" && <>
          <button type="button" className={styles.returnLink} disabled={busy} onClick={() => go("intro")}>
            <ArrowLeft {...icon} size={16} /> 수련회 안내
          </button>
          <div className={styles.formHeading}>
            <p>{details.retreatName ?? details.title}</p>
            <h1 ref={heading} tabIndex={-1} aria-describedby="teacher-step-title">교사 참석 확인</h1>
          </div>
          <ol className={styles.progress} aria-label="작성 단계">
            {steps.map((step, index) => <li key={step} aria-current={index === screen ? "step" : undefined}
              data-complete={index < screen}>{step}</li>)}
          </ol>
          <form className={styles.form} onSubmit={next} aria-labelledby="teacher-step-title">
            <h2 id="teacher-step-title" className="sr-only">{steps[screen]}</h2>
            <fieldset disabled={busy} className={styles.field}>
              {screen === 0 && <div className={styles.fields}>
                <div className={styles.field}>
                  <label htmlFor="teacher-name">성함<Required /></label>
                  <input className={styles.control} id="teacher-name" autoComplete="name" placeholder="예시교사"
                    value={draft.name} onChange={event => change("name", event.target.value)} maxLength={APPLICATION_NAME_LIMIT} required />
                </div>
                <Choices id="attendance" label="참석 여부" values={statuses} labels={attendanceLabels}
                  value={draft.status} onChange={value => change("status", value)} />
                {partial && <>
                  {dates.length > 0 ? <Choices id="partial-date" label="부분 참석 날짜" values={dates} labels={dateLabels}
                    value={draft.partialDate} onChange={value => change("partialDate", value)} />
                    : <div className={styles.field}>
                      <label htmlFor="partial-date">부분 참석 날짜<Required /></label>
                      <input className={styles.control} id="partial-date" type="date" value={draft.partialDate} required
                        onChange={event => change("partialDate", event.target.value)} />
                    </div>}
                  <div className={styles.field}>
                    <label htmlFor="departure-time">부분 참석 시 출발 시간<Required /></label>
                    <textarea className={styles.control} id="departure-time" rows={2} maxLength={partialScheduleLimit} required
                      placeholder="예: 금요일 저녁 8시" value={draft.departureTime}
                      onChange={event => change("departureTime", event.target.value)} />
                  </div>
                  <Choices id="travel" label="부분 참석 시 이동 수단" values={teacherTravelOptions}
                    value={draft.travel} onChange={value => change("travel", value)} />
                  {showDeparturePlace && <div className={styles.field}>
                    <label htmlFor="departure-place">{departurePlaceLabel} (카풀 확인)<Required /></label>
                    <textarea className={styles.control} id="departure-place" rows={2} maxLength={partialScheduleLimit} required
                      value={draft.departurePlace} onChange={event => change("departurePlace", event.target.value)} />
                  </div>}
                  {selfDrive && <Choices id="carpool-available" label="카풀 운영 가능 여부" values={DECISIONS} labels={carpoolLabels}
                    value={draft.carpoolAvailable} onChange={value => change("carpoolAvailable", value)} />}
                  {offersCarpool && <div className={styles.field}>
                    <label htmlFor="carpool-seats">탑승 가능 인원 (운전자 제외)<Required /></label>
                    <input className={styles.control} id="carpool-seats" type="number" inputMode="numeric" min={1}
                      max={maxCarpoolSeats} step={1} required value={draft.carpoolSeats}
                      onChange={event => change("carpoolSeats", event.target.value)} />
                  </div>}
                </>}
              </div>}
              {screen === 1 && <div className={styles.fields}>
                <div className={styles.field}>
                  <label htmlFor="children">자녀 참석 여부 <span className={styles.optional}>선택</span></label>
                  <p className={styles.hint} id="children-hint">자녀가 참석하는 경우 인원을 적어 주세요.</p>
                  <input className={styles.control} id="children" inputMode="numeric" placeholder="예: 2명"
                    maxLength={5} aria-describedby="children-hint" value={draft.childrenCount}
                    onChange={event => change("childrenCount", event.target.value)} />
                </div>
                {insuranceKey ? <>
                  <div className={styles.field}>
                    <label htmlFor="insurance-number">여행자보험 주민등록번호{insuranceAgreed && <Required />}</label>
                    <p className={styles.hint} id="insurance-hint">번호 13자리를 입력해 주세요. 하이픈은 자동으로 들어갑니다.</p>
                    <input className={styles.control} id="insurance-number" inputMode="numeric" autoComplete="off"
                      maxLength={14} required={insuranceAgreed} disabled={consent === "no"} pattern="[0-9]{6}-[0-9]{7}"
                      placeholder={exampleNumber} aria-describedby="insurance-hint" value={insuranceNumber}
                      onChange={event => changeInsuranceNumber(formatResidentNumber(event.target.value, false))} />
                  </div>
                  <p id="insurance-consent-notice" className={styles.notice}>
                    <strong>개인정보 수집 동의 안내</strong><br />
                    여행자보험 가입을 위해 이름과 주민등록번호를 {insuranceKey.insurer ?? "보험사"}에 일괄 제출합니다.
                    교회 보관 종료일은 {new Date(insuranceKey.retainedUntil).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul" })}입니다.<br />
                    동의하지 않으면 여행자보험 신청 없이 참석 응답을 제출할 수 있습니다.
                  </p>
                  <Choices id="consent" label="여행자보험 개인정보 수집 및 이용 동의" descriptionId="insurance-consent-notice"
                    values={DECISIONS} labels={consentLabels} value={consent} onChange={value => {
                      if (value === "no") changeInsuranceNumber("");
                      change("consent", value);
                    }} />
                </> : <p className={styles.notice}>현재 여행자보험 신청을 받지 않습니다. 수련회 참석 응답은 제출할 수 있습니다.</p>}
              </div>}
              {screen === 2 && <div className={styles.fields}>
                <dl className={styles.review}>
                  {review.filter(([, value]) => value).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
                </dl>
                <VehicleNotice />
              </div>}
            </fieldset>
            {error && <p className={styles.error} role="alert">{error}</p>}
            <div className={styles.actions}>
              {screen !== 0 && <button type="button" className={styles.secondary} disabled={busy} onClick={() => go(screen === 1 ? 0 : 1)}>
                <ArrowLeft {...icon} /> 이전
              </button>}
              <button type="submit" className={styles.primary} disabled={busy}>
                {screen === 2 ? (busy ? "제출 중…" : "제출하기") : "다음"} <ArrowRight {...icon} />
              </button>
            </div>
          </form>
        </>}

        {screen === "done" && <section className={styles.done}>
          <span className={styles.checkMark}><Check {...icon} size={27} weight="bold" /></span>
          <h1 ref={heading} tabIndex={-1}>참석 응답을 제출했습니다.</h1>
          <button type="button" className={styles.secondary} onClick={() => go("intro")}>
            <ArrowLeft {...icon} /> 수련회 안내로 돌아가기
          </button>
        </section>}
      </main>
    </div>
  </div>;
}
