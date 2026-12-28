"use client";

import { useEffect, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { ArrowDown, ArrowLeft, ArrowRight, CalendarBlank, Check, MapPin } from "@phosphor-icons/react";
import {
  applicationDraft, applicationSteps, DECISIONS, GENDERS, GRADES, NOTES_MAX_LENGTH, PARTS,
  formatApplicationMobileInput, normalizeApplication, retreatApplication, retreatClassOptions, validateApplication,
  type ApplicationClassChoices, type ApplicationDraft, type ApplicationErrors, type ApplicationField,
} from "@/features/retreatApplication/application";
import { defaultTitleAccentColor, registrationPeriodFields, registrationRounds, type PublishedRetreatFormDetails } from "@/features/retreatApplication/forms";
import { formatApplicationDates } from "@/features/retreatApplication/dates";
import {
  encryptInsuranceNumber, formatResidentNumber, type InsuranceCiphertext, type InsurancePublicKey,
} from "@/features/retreatApplication/insuranceCrypto";
import styles from "./application.module.css";

type Intake = { retreatId: string; formId: string } | null;
type Contact = { name: string; phone: string };
type Screen = "intro" | "done" | number;
type TextField = "name" | "studentPhone" | "guardianPhone";

const insuranceChoices = ["신청합니다", "신청하지 않습니다"];
const defaultContact = { name: "양현서 목사", phone: "010-7727-9113" };
const wonFormat = new Intl.NumberFormat("ko-KR");
const exampleResidentNumber = "000000-0000000";
const iconProps = { "aria-hidden": true, size: 19 } as const;

function linearChannel(channel: number) {
  const value = channel / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

// 배경에 강조색을 8% 섞은 영역에서도 작은 글자의 대비를 4.5:1 이상 유지한다.
const accentLuminanceLimit = (linearChannel(231) + 0.05) / 4.5 - 0.05;

function applicationAccent(color?: string) {
  if (!color || color === defaultTitleAccentColor) return undefined;
  const weights = [0.2126, 0.7152, 0.0722];
  let channels = [1, 3, 5].map(index => Number.parseInt(color.slice(index, index + 2), 16));
  const luminance = () => channels.reduce((total, channel, i) => total + weights[i] * linearChannel(channel), 0);
  while (luminance() > accentLuminanceLimit) channels = channels.map(channel => Math.floor(channel * 0.9));
  return "#" + channels.map(channel => channel.toString(16).padStart(2, "0")).join("");
}

function Required() {
  return <span className={styles.required} aria-hidden="true"> *</span>;
}

function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? <p id={`${id}-error`} className={styles.error}>{message}</p> : null;
}

function Choices({ id, label, values, labels = values, value, onChange, error, descriptionId }: {
  id: string;
  label: string;
  values: readonly string[];
  labels?: readonly string[];
  value: string;
  onChange: (value: string) => void;
  error?: string;
  descriptionId?: string;
}) {
  return (
    <fieldset id={id} className={styles.field} data-invalid={!!error}
      aria-describedby={[descriptionId, error && `${id}-error`].filter(Boolean).join(" ") || undefined}>
      <legend>{label}<Required /></legend>
      <div className={styles.choices} style={{ gridTemplateColumns: `repeat(${values.length}, minmax(0, 1fr))` }}>
        {values.map((option, index) => (
          <label className={styles.choice} key={option}>
            <input name={id} type="radio" value={option} checked={value === option} required onChange={() => onChange(option)} />
            <span>{labels[index]}</span>
          </label>
        ))}
      </div>
      <FieldError id={id} message={error} />
    </fieldset>
  );
}

function InputField({ id, label, value, onChange, placeholder, hint, error, disabled, children }: {
  id: TextField;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  hint?: string;
  error?: string;
  disabled?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className={styles.field}>
      <label htmlFor={id}>{label}<Required /></label>
      {hint && <p className={styles.hint} id={`${id}-hint`}>{hint}</p>}
      <input className={styles.control} id={id} name={id} type={id === "name" ? "text" : "tel"}
        inputMode={id === "name" ? undefined : "numeric"}
        autoComplete={id === "name" ? "name" : "off"} maxLength={id === "name" ? 40 : 20}
        value={value} onChange={(event) => {
          const input = event.currentTarget;
          const formatted = id === "name" ? input.value : formatApplicationMobileInput(input.value);
          if (formatted !== input.value) {
            const prefix = input.value.slice(0, input.selectionStart ?? input.value.length);
            let caret = formatApplicationMobileInput(prefix).length;
            // Delete가 하이픈만 지운 경우 다음 숫자 앞으로 이동한다.
            if (formatted === value && formatted[caret] === "-" &&
                (event.nativeEvent as InputEvent).inputType === "deleteContentForward") caret += 1;
            input.value = formatted;
            input.setSelectionRange(caret, caret);
          }
          onChange(formatted);
        }} placeholder={placeholder}
        required disabled={disabled} aria-invalid={error ? true : undefined}
        aria-describedby={[hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ") || undefined} />
      {children}
      <FieldError id={id} message={error} />
    </div>
  );
}

function PaymentInstructions({ account }: { account?: string }) {
  return (
    <div className={styles.paymentInstructions}>
      <h3>회비 납부 방법</h3>
      <ol>
        {account && <li><strong>납부계좌</strong> {account}</li>}
        <li><strong>입금자명</strong> ‘부 - 학년 - 반 - 학생 이름’ 순서로 붙여 써서 이체해 주세요. 예시 <strong>111양현서</strong></li>
      </ol>
    </div>
  );
}

function RetreatInfo({ account, contact, details }: { account?: string; contact: Contact; details?: PublishedRetreatFormDetails }) {
  const structured = details && "firstRegistrationDeadline" in details ? details : undefined;
  return (
    <section className={styles.feeInfo} aria-labelledby="retreat-fee-title">
      <h2 id="retreat-fee-title">{structured ? "입금 및 회비" : "신청 및 회비"}</h2>
      {details && "paymentSchedule" in details ? <p className="whitespace-pre-wrap">{details.paymentSchedule}</p> : <dl className={styles.fees}>
        {details && "firstRegistrationDeadline" in details ? registrationRounds.map(({ label, deadline, fee }) => (
          <div key={label}>
            <dt>{label} 등록 <small>{formatApplicationDates(details[deadline.key], "with-weekday")} 마감</small></dt>
            <dd>{wonFormat.format(Number(details[fee.key]))}원</dd>
          </div>
        )) : details ? registrationPeriodFields.map(({ key, label }) => (
          <div key={key}>
            <dt className="shrink-0">{label}</dt><dd className={styles.registrationPeriod}>{details[key]}</dd>
          </div>
        )) : retreatApplication.fees.map((fee) => (
          <div key={fee.title}>
            <dt>{fee.title}<small>{formatApplicationDates(fee.dates, "with-weekday")}</small></dt><dd>{fee.amount}</dd>
          </div>
        ))}
      </dl>}
      <p><strong>신청서를 제출하고 회비를 입금해야 최종 접수가 완료됩니다.</strong></p>
      <PaymentInstructions account={account} />
      <div className={styles.feeNotes}>
        <p><strong>환불규정</strong> : 출발 4일 전(월요일)까지 100% 환불, 3일 전부터 취소시 50% 환불됩니다.</p>
        <p>수련회에 참여하고 싶지만 여러 상황으로 비용이 부담되는 경우 선생님과 교역자에게 연락주시기 바랍니다.</p>
        <p>
          그 외에 기타 문의 사항은 각 반 선생님 혹은 {contact.name}(<a href={`tel:${contact.phone.replaceAll("-", "")}`}>{contact.phone}</a>)에게 연락주세요.
        </p>
      </div>
    </section>
  );
}

export default function RetreatApplicationForm({ intake, contact = defaultContact, paymentAccount, details, insuranceKey, insuranceUnavailable, posterSrc, classChoices }: {
  intake: Intake;
  contact?: Contact;
  paymentAccount?: string;
  details?: PublishedRetreatFormDetails;
  insuranceKey?: InsurancePublicKey;
  insuranceUnavailable?: boolean;
  posterSrc?: string;
  classChoices?: ApplicationClassChoices | null;
}) {
  const event = details ?? retreatApplication;
  const eventName = details ? details.retreatName : retreatApplication.title;
  const title = details?.title ?? "Do you love me?";
  const accent = details ? details.titleAccent ?? "" : "love me?";
  const accentStart = accent ? title.indexOf(accent) : -1;
  const accentColor = applicationAccent(details?.titleAccentColor);
  const account = details?.paymentAccount ?? paymentAccount;
  const closed = !!details && !intake;
  const [screen, setScreen] = useState<Screen>("intro");
  const [atGuideEnd, setAtGuideEnd] = useState(false);
  const isReview = screen === applicationSteps.length - 1;
  const [draft, setDraft] = useState(applicationDraft);
  const [insuranceConsent, setInsuranceConsent] = useState("");
  const [insuranceNumber, setInsuranceNumber] = useState("");
  const insuranceDeclined = insuranceConsent === "no";
  const [errors, setErrors] = useState<ApplicationErrors>({});
  const [submissionError, setSubmissionError] = useState("");
  const [sending, setSending] = useState(false);
  const [payerName, setPayerName] = useState("");
  const requestId = useRef<string | null>(null);
  const pendingInsurance = useRef<InsuranceCiphertext | null>(null);
  const busy = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const guideEnd = useRef<HTMLDivElement>(null);
  const moveFocus = useRef(false);
  const invalidField = useRef<ApplicationField | undefined>(undefined);
  const classes = classChoices === undefined
    ? retreatClassOptions(draft.part, draft.grade).map(number => [number, `${number}반`] as const)
    : Object.entries(classChoices?.[`${draft.part}-${draft.grade}`] ?? {});
  const manualClass = !!classChoices && !!draft.part && !!draft.grade && classes.length === 0;
  const classError = classChoices === null ? "반 목록을 불러오지 못했습니다. 신청서를 새로 열어 주세요." : errors.classNo;

  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    heading.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: "instant" });
    if (invalidField.current) {
      const target = document.getElementById(invalidField.current);
      (target instanceof HTMLFieldSetElement ? target.querySelector("input") : target)?.focus();
      invalidField.current = undefined;
    }
  }, [screen]);

  useEffect(() => {
    const end = guideEnd.current;
    if (screen !== "intro" || !end) return;
    if (typeof IntersectionObserver === "undefined") {
      const frame = requestAnimationFrame(() => setAtGuideEnd(true));
      return () => cancelAnimationFrame(frame);
    }
    const observer = new IntersectionObserver(([entry]) => setAtGuideEnd(entry.intersectionRatio >= 0.99), { threshold: 0.99 });
    observer.observe(end);
    return () => observer.disconnect();
  }, [screen]);

  function go(next: Screen) {
    moveFocus.current = true;
    if (next === "intro") setAtGuideEnd(false);
    setScreen(next);
  }

  function advanceFromGuide() {
    if (atGuideEnd) return go(0);
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    guideEnd.current?.scrollIntoView({ block: "end", behavior: reduceMotion ? "instant" : "smooth" });
  }

  function changeInsuranceNumber(value: string) {
    if (value === insuranceNumber) return;
    pendingInsurance.current = null;
    setInsuranceNumber(value);
  }

  function change<K extends ApplicationField>(key: K, value: ApplicationDraft[K]) {
    setSubmissionError("");
    if (key === "insurance" && value !== "yes") {
      setInsuranceConsent("");
      changeInsuranceNumber("");
    }
    setErrors((current) => {
      const next = { ...current };
      delete next[key];
      if (key === "part" || key === "grade") delete next.classNo;
      return next;
    });
    setDraft((current) => {
      const next = { ...current, [key]: value };
      if ((key === "part" || key === "grade") && current[key] !== value) next.classNo = "";
      return next;
    });
  }

  function openFieldError(field: ApplicationField) {
    const targetStep = applicationSteps.findIndex(({ fields }) => fields.some((candidate) => candidate === field));
    if (targetStep !== screen) {
      invalidField.current = field;
      go(targetStep);
      return;
    }
    const target = document.getElementById(field);
    (target instanceof HTMLFieldSetElement ? target.querySelector("input") : target)?.focus();
  }

  async function next(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current || typeof screen !== "number") return;
    const answers = normalizeApplication(draft);
    const problems = validateApplication(answers, manualClass ? undefined : classes.map(([number]) => number));
    const fields: readonly ApplicationField[] = isReview
      ? applicationSteps.flatMap(({ fields }) => [...fields])
      : applicationSteps[screen].fields;
    const firstError = fields.find((field) => problems[field]);
    setErrors(Object.fromEntries(fields.filter((field) => problems[field]).map((field) => [field, problems[field]])));
    if (firstError) {
      openFieldError(firstError);
      return;
    }
    const consentInput = event.currentTarget.querySelector<HTMLInputElement>("#insurance-consent input");
    const numberInput = event.currentTarget.querySelector<HTMLInputElement>("#insurance-number");
    if (consentInput?.reportValidity() === false || numberInput?.reportValidity() === false) return;
    setDraft(answers);
    if (!isReview) {
      go(screen + 1);
      return;
    }
    if (!intake) {
      setDraft(applicationDraft);
      setInsuranceConsent("");
      changeInsuranceNumber("");
      go("done");
      return;
    }

    busy.current = true;
    setSending(true);
    setSubmissionError("");
    try {
      const id = requestId.current ??= crypto.randomUUID();
      const insurance = insuranceDeclined ? "no" : answers.insurance;
      let encryptedInsurance: InsuranceCiphertext | undefined;
      if (insuranceKey && insurance === "yes") {
        if (insuranceConsent !== "yes") {
          setSubmissionError("여행자보험 개인정보 동의를 확인해 주세요.");
          go(1);
          return;
        }
        try {
          encryptedInsurance = pendingInsurance.current ??= await encryptInsuranceNumber(insuranceNumber, insuranceKey, { ...intake, id });
        } catch {
          setSubmissionError("보험 번호를 암호화하지 못했습니다. 번호와 브라우저를 확인해 주세요.");
          go(1);
          return;
        }
      }
      const response = await fetch("/api/retreat-applications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id,
          answers: { ...answers, insurance },
          retreatId: intake.retreatId,
          formId: intake.formId,
          ...(encryptedInsurance ? { insurance: encryptedInsurance } : {}),
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        setSubmissionError(typeof result.error === "string" ? result.error : "잠시 후 다시 시도해 주세요.");
        return;
      }
      if (typeof result.receipt !== "string") throw new Error("신청서 제출 응답을 확인할 수 없습니다.");
      setPayerName(depositName);
      setDraft(applicationDraft);
      setInsuranceConsent("");
      changeInsuranceNumber("");
      go("done");
    } catch {
      setSubmissionError("접수 결과를 확인하지 못했습니다. 연결을 확인하고 다시 시도해 주세요.");
    } finally {
      busy.current = false;
      setSending(false);
    }
  }

  const studentHasNoPhone = draft.studentPhone === "없음";
  const insuranceRequest = draft.insurance === "yes" ? "신청" : "신청 안 함";
  const previewNotice = !intake && <p className={styles.preview}>미리보기 · 실제 개인정보 대신 예시를 사용해 주세요.</p>;
  const roomLabel = `${draft.part}부 ${draft.grade}학년 ${draft.classNo}반`;
  const depositName = `${draft.part}${draft.grade}${draft.classNo}${draft.name}`;

  return (
    <div className={styles.page} data-custom-accent={accentColor ? "" : undefined}
      style={accentColor ? { "--accent": accentColor } as CSSProperties : undefined}>
      <div className={styles.column} data-screen={typeof screen === "number" ? "form" : screen}>
        <header className={styles.masthead}>
          <span>분당우리교회 고등부</span>
          {!details && screen === "intro" && (
            <Link className={styles.previewLink} href="/retreat/apply?view=mobile">모바일로 보기</Link>
          )}
          <span>수련회 신청</span>
        </header>

        <main>
          {screen === "intro" && <>
            {posterSrc && (
              // eslint-disable-next-line @next/next/no-img-element -- 업로드한 포스터를 원본 비율로 표시한다.
              <img className={styles.poster} src={posterSrc} alt="수련회 포스터" decoding="async"
                onError={event => { event.currentTarget.hidden = true; }} />
            )}
            <section className={styles.hero} aria-labelledby="retreat-title">
              {eventName && <p className={styles.eventName}>{eventName}</p>}
              <h1 ref={heading} id="retreat-title" tabIndex={-1} className={styles.heroTitle}>
                {accentStart < 0 ? title : <>
                  {title.slice(0, accentStart)}
                  <strong>{accent}</strong>
                  {title.slice(accentStart + accent.length)}
                </>}
              </h1>
              {details ? <blockquote className={`${styles.verse} whitespace-pre-wrap`}>{details.scripture}</blockquote> : (
                <blockquote className={styles.verse}>
                  <p>“요한의 아들 시몬아 네가 나를 사랑하느냐”</p>
                  <cite>요한복음 21:17</cite>
                </blockquote>
              )}
            </section>

            <dl className={styles.facts}>
              <div>
                <dt><CalendarBlank {...iconProps} /> 일정</dt>
                <dd>{formatApplicationDates(event.dates, "with-weekday")}{!details && <small>2박 3일</small>}</dd>
              </div>
              <div>
                <dt><MapPin {...iconProps} /> 장소</dt>
                <dd>{event.venue}<small>{event.address}</small></dd>
              </div>
            </dl>

            {closed && <p className={styles.preview}>현재 신청을 받고 있지 않습니다.</p>}
            <RetreatInfo account={account} contact={contact} details={details} />
            {!closed && <>
              <div ref={guideEnd} className={styles.guideEnd} aria-hidden="true" />
              <div className={styles.startActions}>
                <button type="button" className={atGuideEnd ? styles.primary : `${styles.primary} ${styles.guideArrow}`}
                  aria-label={atGuideEnd ? undefined : "수련회 안내 끝으로 이동"} onClick={advanceFromGuide}>
                  {atGuideEnd
                    ? <>{intake ? "신청서 작성하기" : "신청서 미리보기"} <ArrowRight {...iconProps} /></>
                    : <ArrowDown {...iconProps} size={22} />}
                </button>
              </div>
            </>}
          </>}

          {typeof screen === "number" && <>
            <button type="button" className={styles.returnLink} disabled={sending}
              onClick={() => { setSubmissionError(""); go("intro"); }}>
              <ArrowLeft {...iconProps} size={16} /> 수련회 안내
            </button>
            <div className={styles.formHeading}>
              <p>{event.title}</p>
              <h1 ref={heading} tabIndex={-1} aria-describedby="application-step-title">수련회 신청서</h1>
            </div>
            <ol className={styles.progress} aria-label="신청 단계">
              {applicationSteps.map(({ title }, index) => (
                <li key={title} aria-current={index === screen ? "step" : undefined} data-complete={index < screen}>
                  {title}
                </li>
              ))}
            </ol>
            {previewNotice}

            <form className={styles.form} noValidate onSubmit={next} aria-labelledby="application-step-title">
              <h2 id="application-step-title" className="sr-only">{applicationSteps[screen].title}</h2>

              {screen === 0 && <div className={styles.fields}>
                <InputField id="name" label="학생 이름" value={draft.name} onChange={(value) => change("name", value)}
                  placeholder="성을 포함한 이름" error={errors.name} />
                <Choices id="gender" label="성별" values={GENDERS} value={draft.gender}
                  onChange={(value) => change("gender", value)} error={errors.gender} />
                <Choices id="part" label="부서" values={PARTS} labels={["1부", "2부"]} value={draft.part}
                  onChange={(value) => change("part", value)} error={errors.part} />
                <Choices id="grade" label="학년" values={GRADES} labels={["1학년", "2학년", "3학년"]} value={draft.grade}
                  onChange={(value) => change("grade", value)} error={errors.grade} />
                <div className={styles.field}>
                  <label htmlFor="classNo">반<Required /></label>
                  {manualClass ? <>
                    <p className={styles.hint} id="classNo-hint">출석부에 등록된 반이 아직 없어 반 번호를 직접 입력해 주세요.</p>
                    <input id="classNo" name="classNo" className={styles.control} inputMode="numeric" required maxLength={2}
                      placeholder="예: 4" value={draft.classNo} aria-invalid={classError ? true : undefined}
                      aria-describedby={classError ? "classNo-hint classNo-error" : "classNo-hint"}
                      onChange={event => change("classNo", event.target.value.normalize("NFKC").replace(/\D/g, "").slice(0, 2))} />
                  </> : <select id="classNo" name="classNo" className={styles.control} required value={draft.classNo}
                    disabled={!classes.length} aria-invalid={classError ? true : undefined}
                    aria-describedby={classError ? "classNo-error" : undefined}
                    onChange={event => change("classNo", event.target.value)}>
                    <option value="" disabled>{classChoices === null ? "반 목록 조회 오류"
                      : classes.length ? "소속 반을 선택해 주세요" : "부서와 학년을 먼저 선택해 주세요"}</option>
                    {classes.map(([number, label]) => <option key={number} value={number}>{label}</option>)}
                  </select>}
                  <FieldError id="classNo" message={classError} />
                </div>
                <InputField id="studentPhone" label="학생 연락처" value={draft.studentPhone}
                  onChange={(value) => change("studentPhone", value)} placeholder="010-0000-0000"
                  disabled={studentHasNoPhone} error={errors.studentPhone}>
                  <label className={styles.check}>
                    <input type="checkbox" checked={studentHasNoPhone}
                      onChange={(event) => change("studentPhone", event.target.checked ? "없음" : "")} />
                    학생 휴대전화 없음
                  </label>
                </InputField>
                <InputField id="guardianPhone" label="보호자 연락처" value={draft.guardianPhone}
                  onChange={(value) => change("guardianPhone", value)} placeholder="010-0000-0000"
                  hint="교회와 연락하기 편한 보호자 한 분의 번호를 입력해 주세요." error={errors.guardianPhone} />
              </div>}

              {screen === 1 && <div className={styles.fields}>
                <Choices id="insurance" label="여행자보험"
                  values={insuranceUnavailable ? ["no"] : DECISIONS} labels={insuranceUnavailable ? [insuranceChoices[1]] : insuranceChoices} value={draft.insurance}
                  onChange={(value) => change("insurance", value)} error={errors.insurance} />
                {insuranceUnavailable && <p className={styles.notice}>
                  현재 보험 번호를 받을 수 없습니다. ‘신청하지 않습니다’를 선택하면 수련회 신청을 계속할 수 있습니다.
                </p>}
                {draft.insurance === "yes" && !insuranceUnavailable && <>
                  <div className={styles.field}>
                    <label htmlFor="insurance-number">주민등록번호{intake && !insuranceKey
                      ? <span className={styles.optional}> 예시 입력</span>
                      : !insuranceDeclined && <Required />}</label>
                    <p className={styles.hint} id="insurance-number-hint">
                      {insuranceKey
                        ? "번호 13자리를 입력하고 동의 여부를 선택해 주세요. 하이픈은 자동으로 들어갑니다."
                        : `예시 번호 ${exampleResidentNumber}만 입력할 수 있습니다. 하이픈은 자동으로 들어갑니다.`}
                    </p>
                    <input id="insurance-number" className={styles.control}
                      type="text" inputMode="numeric" autoComplete="off" spellCheck={false} maxLength={14}
                      placeholder={exampleResidentNumber} pattern={insuranceKey ? "[0-9]{6}-[0-9]{7}" : intake ? undefined : "0{6}-0{7}"}
                      value={insuranceNumber} onChange={event => changeInsuranceNumber(formatResidentNumber(event.target.value, !insuranceKey))}
                      disabled={insuranceDeclined}
                      required={(!intake || !!insuranceKey) && !insuranceDeclined}
                      aria-describedby="insurance-number-hint" />
                  </div>
                  <p id="insurance-consent-notice" className={styles.notice}>
                    <strong>개인정보 수집 동의 안내</strong><br />
                    {insuranceKey
                      ? `여행자보험 가입을 위해 이름과 주민등록번호를 ${insuranceKey.insurer ?? "보험사"}에 일괄 제출합니다. 교회 보관 종료일은 ${new Date(insuranceKey.retainedUntil).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul" })}입니다.`
                      : intake
                      ? "여행자보험 신청 여부를 수련회 신청 응답에 기록합니다. 번호 입력칸은 형식 예시입니다."
                      : "주민등록번호를 정확하게 기입해야 여행자 보험 가입이 가능합니다."}<br />
                    동의하지 않으면 여행자보험 신청 없이 수련회 신청을 진행합니다.
                  </p>
                  <Choices id="insurance-consent" label={intake ? "개인정보 수집 및 이용 동의" : "주소, 개인정보 수집 및 이용 동의"}
                    descriptionId="insurance-consent-notice" values={DECISIONS}
                    labels={["동의합니다.", "동의하지 않습니다."]} value={insuranceConsent}
                    onChange={(value) => {
                      setInsuranceConsent(value);
                      if (value === "no") changeInsuranceNumber("");
                    }} />
                </>}
                {draft.insurance === "no" && <p className={styles.notice}>여행자보험 가입 없이 수련회 신청을 진행합니다.</p>}
                <div className={styles.field}>
                  <label htmlFor="notes">기타 사항 <span className={styles.optional}>선택</span></label>
                  <p className={styles.hint} id="notes-hint">행정팀이 알아야 할 정보를 적어주세요.</p>
                  <textarea id="notes" name="notes" className={styles.control} rows={4} maxLength={NOTES_MAX_LENGTH}
                    value={draft.notes} onChange={(event) => change("notes", event.target.value)}
                    aria-invalid={errors.notes ? true : undefined} aria-describedby={errors.notes ? "notes-hint notes-error" : "notes-hint"} />
                  <FieldError id="notes" message={errors.notes} />
                </div>
              </div>}

              {isReview && <div className={styles.fields}>
                <dl className={styles.review}>
                  <div><dt>학생</dt><dd>{draft.name} · {draft.gender} · {roomLabel}</dd></div>
                  <div><dt>학생 연락처</dt><dd>{draft.studentPhone}</dd></div>
                  <div><dt>보호자 연락처</dt><dd>{draft.guardianPhone}</dd></div>
                  <div><dt>여행자보험</dt><dd>{insuranceDeclined ? "개인정보 미동의 · 가입 불가" : insuranceRequest}</dd></div>
                  {draft.notes && <div><dt>기타 사항</dt><dd>{draft.notes}</dd></div>}
                </dl>
                <div className={styles.field}>
                  <label className={styles.check}>
                    <input id="consent" type="checkbox" name="consent" required checked={draft.consent}
                      aria-invalid={errors.consent ? true : undefined}
                      aria-describedby={errors.consent ? "consent-hint consent-error" : "consent-hint"}
                      onChange={(event) => change("consent", event.target.checked)} disabled={sending} />
                    신청 정보 수집 및 이용에 동의합니다<Required />
                  </label>
                  <p className={styles.hint} id="consent-hint">
                    학생 기본 정보와 연락처, 보험 신청 여부, 기타 사항은 신청 접수와 수련회 운영 및 연락에 사용합니다.
                    {" "}동의하지 않으면 온라인으로 제출할 수 없습니다.
                  </p>
                  <FieldError id="consent" message={errors.consent} />
                </div>
                <div className={styles.notice}>
                  <PaymentInstructions account={account} />
                  <p>회비 입금이 확인되면 최종 접수가 완료됩니다. 입금자명은 <strong>{depositName}</strong>입니다.</p>
                </div>
              </div>}

              {submissionError && <p className={styles.error} role="alert">{submissionError}</p>}
              <div className={styles.actions}>
                {screen > 0 && <button className={styles.secondary} type="button" disabled={sending} onClick={() => {
                  setSubmissionError("");
                  go(screen - 1);
                }}><ArrowLeft {...iconProps} size={16} /> 이전</button>}
                <button type="submit" className={styles.primary} disabled={sending || classChoices === null}>
                  {sending ? "제출 중…" : !isReview ? "다음" : intake ? "신청서 제출" : "제출 미리보기"}
                  <ArrowRight {...iconProps} />
                </button>
              </div>
            </form>
          </>}

          {screen === "done" && <section className={styles.done}>
            <span className={styles.checkMark}><Check {...iconProps} size={27} weight="bold" /></span>
            <h1 ref={heading} tabIndex={-1}>{intake ? "신청서를 제출했어요" : "제출 흐름을 확인했어요"}</h1>
            <p>{intake ? "회비 입금이 확인되면 최종 접수가 완료됩니다." : "미리보기에서 입력한 내용은 저장되지 않았습니다."}</p>
            {intake && payerName && <dl className={styles.review}>
              <div><dt>납부 계좌</dt><dd>{account}</dd></div>
              <div><dt>입금자명</dt><dd>{payerName}</dd></div>
            </dl>}
            <button type="button" className={styles.secondary} onClick={() => {
              requestId.current = null;
              setPayerName("");
              go("intro");
            }}><ArrowLeft {...iconProps} /> 수련회 안내로 돌아가기</button>
          </section>}
        </main>
      </div>
    </div>
  );
}
