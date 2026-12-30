"use client";

// 새친구 지난 기록(보기만). 접수·1·2주차·메모·등록·반 배정은 2026-12-30 결정으로 우리틴즈 출석부에서만 한다.
// 이 앱은 semesters/*/newFriends·semestersPrivate/*/newFriendsPrivate 에 더 쓰지 않는다 — 여기 적으면 우리틴즈로 넘어가지 않아 잃어버린다.

import { useId, useMemo, useRef, useState } from "react";
import { X } from "@phosphor-icons/react";
import OverlayShell from "@/components/OverlayShell";
import { useSemesterCanEdit } from "@/features/semester/EditContext";
import {
  deriveNewFriendRosterProgress,
  formatClassLabel,
  formatKoreanPhone,
  formatNewFriendGrade,
  matchesNewFriendSearch,
  newFriendRegisteredDate,
} from "@/features/semester/newFriend";
import type { NewFriend, NewFriendPrivate } from "@/features/semester/types";

interface Props {
  friends: NewFriend[];
  getPrivateValue: (friend: NewFriend) => NewFriendPrivate | undefined;
  getRecordKey: (friend: NewFriend) => string;
}

function RosterDone({ friend }: { friend: NewFriend }) {
  return deriveNewFriendRosterProgress(friend) === "완료"
    ? <span className="inline-flex shrink-0 whitespace-nowrap rounded-full bg-teal-100 px-2.5 py-1 text-[length:var(--role-meta)] font-semibold text-teal-700">출석부 반영</span>
    : null;
}

function NewFriendRecord({ friend, priv, onClose }: { friend: NewFriend; priv?: NewFriendPrivate; onClose: () => void }) {
  const fields: Array<[label: string, value: string | undefined]> = [
    ["등록일", newFriendRegisteredDate(friend)],
    ["부서 / 학년", `${friend.part} / ${formatNewFriendGrade(friend.grade)}`],
    ["성별", friend.gender],
    ["학교", friend.school],
    ["생년월일", priv?.birth],
    ["본인 연락처", formatKoreanPhone(priv?.phone)],
    ["보호자 연락처", formatKoreanPhone(priv?.parentPhone)],
    ["주소", priv?.address],
    ["바나바 담당", friend.owner],
    ["1주차", friend.week1Date],
    ["2주차", friend.week2Date],
    ["등록 결정", friend.decision],
    ["인도자", friend.inviter],
    ["신급", friend.faithStep],
    ["배정 반", formatClassLabel(friend.assignedClassKey)],
    ["교회 내 지인", priv?.churchFriend],
  ];
  const notes: Array<[label: string, value: string | undefined]> = [
    ["비고", priv?.teamMemo],
    ["가족사항", priv?.familyNotes],
    ["교역자 심방·특이사항", priv?.pastoralNotes],
  ];
  return (
    <OverlayShell label={`${friend.name} 지난 기록`} onClose={onClose} variant="fullscreen-mobile" panelClassName="flex flex-col">
      <div className="overlay-panel-header flex items-start justify-between gap-3">
        <h3 className="text-lg font-bold text-slate-900">{friend.name} 지난 기록</h3>
        <button type="button" onClick={onClose} className="compact-icon-control rounded-lg text-slate-400 hover:bg-slate-100" aria-label="닫기"><X aria-hidden="true" size={17} weight="bold" /></button>
      </div>
      <div className="overlay-panel-body">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-4 lg:grid-cols-3">
          {fields.map(([label, value]) => (
            <div key={label} className="min-w-0">
              <dt className="text-xs font-semibold text-slate-500">{label}</dt>
              <dd className="mt-1 break-words text-sm text-slate-900">{value || "-"}</dd>
            </div>
          ))}
          {notes.map(([label, value]) => (
            <div key={label} className="col-span-full min-w-0">
              <dt className="text-xs font-semibold text-slate-500">{label}</dt>
              <dd className="mt-1 whitespace-pre-wrap break-words text-sm leading-6 text-slate-900">{value || "-"}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="overlay-panel-footer flex justify-end">
        <button type="button" className="btn-secondary" onClick={onClose}>닫기</button>
      </div>
    </OverlayShell>
  );
}

export default function NewFriendsTab({ friends, getPrivateValue, getRecordKey }: Props) {
  // 이 값은 이제 '고칠 수 있는지'가 아니라 연락처·메모를 볼 수 있는지만 정한다(구독도 같은 값으로 연다).
  const canSeePrivate = useSemesterCanEdit();
  const [searchQuery, setSearchQuery] = useState("");
  const [opened, setOpened] = useState<NewFriend | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchInputId = useId();
  const rows = useMemo(() => friends
    .map((friend, index) => ({ friend, number: index + 1 }))
    .filter(({ friend }) => matchesNewFriendSearch(friend, searchQuery, canSeePrivate ? getPrivateValue(friend) : undefined)),
  [friends, searchQuery, canSeePrivate, getPrivateValue]);
  const isSearching = searchQuery.trim().length > 0;

  function clearSearch() {
    setSearchQuery("");
    searchInputRef.current?.focus();
  }

  return (
    <div className="card card-body">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="w-full sm:max-w-xl">
          <label className="mb-1.5 block text-xs font-semibold text-slate-600" htmlFor={searchInputId}>새친구 검색</label>
          <div className="flex items-center gap-2">
            <input
              ref={searchInputRef}
              id={searchInputId}
              type="search"
              className="input min-w-0"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder={canSeePrivate ? "이름, 학교, 바나바 담당, 연락처" : "이름, 학교, 바나바 담당"}
              autoComplete="off"
            />
            {searchQuery && <button type="button" className="btn-secondary shrink-0" onClick={clearSearch} aria-label="새친구 검색 초기화">초기화</button>}
          </div>
        </div>
        <p role="status" className="shrink-0 text-xs tabular-nums text-slate-500">
          {isSearching ? <>검색 결과 <strong className="text-slate-900">{rows.length}명</strong> / 전체 {friends.length}명</> : <>전체 <strong className="text-slate-900">{friends.length}명</strong></>}
        </p>
      </div>
      {isSearching && rows.length === 0 && (
        <div className="mt-4 rounded-xl border border-dashed border-slate-200 px-4 py-10 text-center">
          <p className="text-sm font-semibold text-slate-700">검색 결과가 없습니다.</p>
          <p className="mt-1 text-xs text-slate-500">이름이나 검색 조건을 바꾸거나 전체 목록을 확인해 주세요.</p>
          <button type="button" className="btn-secondary mt-4" onClick={clearSearch}>전체 목록 보기</button>
        </div>
      )}

      {(!isSearching || rows.length > 0) && <>
        <div className="mt-4 space-y-3 sm:hidden" aria-label="새친구 지난 기록 모바일 목록">
          {rows.map(({ friend, number }) => {
            const priv = getPrivateValue(friend);
            return (
              <article key={`mobile:${getRecordKey(friend)}`} className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[length:var(--role-meta)] font-semibold tabular-nums text-slate-400">No. {number} · 등록일 {newFriendRegisteredDate(friend)}</p>
                    <button type="button" className="mt-0.5 text-left" onClick={() => setOpened(friend)} disabled={!canSeePrivate}>
                      <strong className="text-base text-slate-900">{friend.name}</strong>
                    </button>
                    <p className="mt-1 text-xs text-slate-500">{friend.school || "학교 미입력"}</p>
                  </div>
                  <RosterDone friend={friend} />
                </div>
                <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-xs">
                  <div><dt className="text-slate-400">부서 / 학년</dt><dd className="mt-1 font-medium text-slate-700">{friend.part} / {formatNewFriendGrade(friend.grade)}</dd></div>
                  <div><dt className="text-slate-400">바나바 담당</dt><dd className="mt-1 font-medium text-slate-700">{friend.owner || "미배정"}</dd></div>
                  <div><dt className="text-slate-400">1주차</dt><dd className="mt-1 tabular-nums text-slate-700">{friend.week1Date || "-"}</dd></div>
                  <div><dt className="text-slate-400">2주차</dt><dd className="mt-1 tabular-nums text-slate-700">{friend.week2Date || "-"}</dd></div>
                  <div><dt className="text-slate-400">등록 결정</dt><dd className="mt-1 font-medium text-slate-700">{friend.decision}</dd></div>
                  <div><dt className="text-slate-400">배정 반</dt><dd className="mt-1 font-medium text-slate-700">{formatClassLabel(friend.assignedClassKey)}</dd></div>
                </dl>
                {canSeePrivate && (
                  <div className="mt-4 rounded-lg bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-600">
                    <span className="block">본인 {formatKoreanPhone(priv?.phone) || "-"}</span>
                    <span className="block text-slate-400">보호자 {formatKoreanPhone(priv?.parentPhone) || "-"}</span>
                  </div>
                )}
              </article>
            );
          })}
          {friends.length === 0 && <div className="rounded-xl border border-dashed border-slate-200 py-10 text-center text-sm text-slate-400">지난 기록이 없습니다.</div>}
        </div>

        <div className="mt-4 hidden max-h-[68vh] overflow-auto rounded-xl border border-slate-200 sm:block">
          <table className="w-full min-w-[1230px] border-collapse text-left text-xs">
            <caption className="sr-only">새친구별 등록일, 담당자, 2주 과정, 등록 결정, 배정 반과 출석부 반영 지난 기록</caption>
            <thead className="sticky top-0 z-10 bg-slate-50 text-[length:var(--role-meta)] font-semibold text-slate-500 shadow-[0_1px_0_#e2e8f0]">
              <tr>
                <th className="w-12 px-3 py-3 text-center">No.</th>
                <th className="min-w-28 px-3 py-3">등록일</th>
                <th className="min-w-28 px-3 py-3">이름</th>
                <th className="min-w-32 px-3 py-3">학교</th>
                <th className="min-w-24 px-3 py-3">부서 / 학년</th>
                <th className="min-w-24 px-3 py-3">바나바 담당</th>
                <th className="min-w-24 px-3 py-3">1주차</th>
                <th className="min-w-24 px-3 py-3">2주차</th>
                <th className="min-w-24 px-3 py-3">등록 결정</th>
                <th className="min-w-20 px-3 py-3">배정 반</th>
                {canSeePrivate && <th className="min-w-48 px-3 py-3">연락처 <span className="font-normal text-slate-400">(본인 / 보호자)</span></th>}
                <th className="min-w-28 px-3 py-3">출석부</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {rows.map(({ friend, number }) => {
                const priv = getPrivateValue(friend);
                return (
                  <tr key={getRecordKey(friend)} className="transition-colors hover:bg-slate-50/80">
                    <td className="px-3 py-3 text-center tabular-nums text-slate-400">{number}</td>
                    <td className="whitespace-nowrap px-3 py-3 tabular-nums text-slate-600">{newFriendRegisteredDate(friend)}</td>
                    <td className="px-3 py-3">
                      <button type="button" className={`block text-left ${canSeePrivate ? "hover:text-emerald-700 hover:underline" : "cursor-default"}`} onClick={() => setOpened(friend)} disabled={!canSeePrivate}>
                        <strong className="block text-sm text-slate-900">{friend.name}</strong>
                      </button>
                    </td>
                    <td className="max-w-40 truncate px-3 py-3 text-slate-600">{friend.school || "-"}</td>
                    <td className="whitespace-nowrap px-3 py-3 text-slate-600">{friend.part} · {formatNewFriendGrade(friend.grade)}</td>
                    <td className="px-3 py-3 text-slate-600">{friend.owner || "미배정"}</td>
                    <td className="whitespace-nowrap px-3 py-3 tabular-nums text-slate-600">{friend.week1Date || "-"}</td>
                    <td className="whitespace-nowrap px-3 py-3 tabular-nums text-slate-600">{friend.week2Date || "-"}</td>
                    <td className="px-3 py-3"><span className="rounded-md bg-slate-100 px-2 py-1 font-medium text-slate-700">{friend.decision}</span></td>
                    <td className="whitespace-nowrap px-3 py-3 font-medium text-slate-700">{formatClassLabel(friend.assignedClassKey)}</td>
                    {canSeePrivate && <td className="px-3 py-3 leading-5 text-slate-600"><span className="block">본인 {formatKoreanPhone(priv?.phone) || "-"}</span><span className="block text-slate-400">보호자 {formatKoreanPhone(priv?.parentPhone) || "-"}</span></td>}
                    <td className="px-3 py-3"><RosterDone friend={friend} /></td>
                  </tr>
                );
              })}
              {friends.length === 0 && <tr><td colSpan={canSeePrivate ? 12 : 11} className="py-14 text-center text-sm text-slate-400">지난 기록이 없습니다.</td></tr>}
            </tbody>
          </table>
        </div>
      </>}

      {opened && <NewFriendRecord friend={opened} priv={getPrivateValue(opened)} onClose={() => setOpened(null)} />}
    </div>
  );
}
