"use client";
import { X } from "@phosphor-icons/react";
import { useRef, useState } from "react";
import type { IguardStaff } from "@/features/iguard/lib/types";

// 스탭 명단·속성(나이·역할·본대여부·후발입소·프로그램팀·찬양팀·참석)은 모두
// 행정 사이트(teachers)가 단일 원천. 이가드는 읽기 전용 표시만 한다.
// (이전엔 이가드에서 staffMeta로 편집했으나 행정값이 우선이라 편집이 묻혀 혼란이 있었음.)

const dash = <span className="text-xs text-slate-300">-</span>;

const fields = [
  { key: "role", label: "역할별" },
  { key: "corps", label: "본대 여부" },
  { key: "programTeam", label: "프로그램팀" },
  { key: "worship", label: "찬양팀" },
  { key: "adminStatus", label: "참석" },
] as const;

type FilterField = (typeof fields)[number]["key"];

function fieldValue(staff: IguardStaff, key: FilterField) {
  return key === "worship" ? (staff.worship ? "찬양팀" : "찬양팀 아님") : (staff[key]?.trim() ?? "");
}

// 전체는 빈 값, 명단에서 비어 있는 항목은 별도 선택지로 둔다.
const optionPrefix = "value:";
const optionValue = (value: string) => `${optionPrefix}${value}`;
const selectedLabel = (selected: string) => selected.slice(optionPrefix.length) || "미입력";

export default function StaffView({ staff }: { retreatId: string; staff: IguardStaff[] }) {
  const [filters, setFilters] = useState<Partial<Record<FilterField, string>>>({});
  const filterInputs = useRef<Partial<Record<FilterField, HTMLSelectElement | null>>>({});
  const activeFilters = fields.filter(({ key }) => filters[key]);
  const visibleStaff = staff.filter(member => fields.every(({ key }) => {
    const selected = filters[key];
    return !selected || optionValue(fieldValue(member, key)) === selected;
  }));

  return (
    <div>
      <p className="mb-4 text-xs text-slate-500">조회 전용 · 교사·보조스탭에서 수정</p>
      {staff.length > 0 && (
        <div role="group" aria-label="스탭 필터" className="card mb-3 p-3">
          <div className="grid grid-cols-2 gap-3 min-[960px]:grid-cols-5">
            {fields.map(({ key, label }) => {
              const values = [...new Set(staff.map(member => fieldValue(member, key)))].sort((a, b) => a.localeCompare(b, "ko"));
              const selected = filters[key] ?? "";
              const options = values.map(value => ({ value: optionValue(value), label: value || "미입력" }));
              if (selected && !options.some(option => option.value === selected)) {
                options.push({ value: selected, label: selectedLabel(selected) });
              }
              return (
                <label key={key} className="grid min-w-0 gap-1 text-xs font-medium text-slate-700">
                  {label}
                  <select
                    ref={element => { filterInputs.current[key] = element; }}
                    className="input min-h-11 w-full min-w-0 text-sm"
                    value={selected}
                    onChange={event => setFilters(previous => ({ ...previous, [key]: event.target.value }))}
                  >
                    <option value="">전체</option>
                    {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                  </select>
                </label>
              );
            })}
          </div>
          <div className="mt-3 flex items-center gap-3">
            <button type="button" className="btn-secondary min-h-11" onClick={() => setFilters({})}>전체 보기</button>
            <span role="status" className="text-sm text-slate-600">표시 {visibleStaff.length}명 / 전체 {staff.length}명</span>
          </div>
          {activeFilters.length > 0 && (
            <div role="group" aria-label="적용한 필터" className="mt-3 flex flex-wrap gap-2">
              {activeFilters.map(({ key, label }) => {
                const value = selectedLabel(filters[key] ?? "");
                const chipLabel = key === "worship" ? value : `${label} · ${value}`;
                return (
                  <button
                    key={key}
                    type="button"
                    className="inline-flex min-h-11 min-w-11 max-w-full items-center gap-2 rounded-full bg-[var(--tone-accent-soft)] px-3 py-1 text-left text-[length:var(--role-meta)] font-semibold text-[color:var(--tone-accent-ink)] hover:underline"
                    aria-label={`${chipLabel} 해제`}
                    onClick={() => {
                      setFilters(previous => ({ ...previous, [key]: "" }));
                      filterInputs.current[key]?.focus();
                    }}
                  >
                    <span className="min-w-0 wrap-anywhere">{chipLabel}</span>
                    <X size={14} className="shrink-0" aria-hidden="true" />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
      {staff.length === 0 ? (
        <div className="card empty-note"><p>행정 사이트에 등록된 스탭이 없습니다.</p></div>
      ) : visibleStaff.length === 0 ? (
        <div className="card empty-note"><p>선택한 조건에 맞는 스탭이 없습니다.</p></div>
      ) : (
        <div className="card max-h-[72vh] overflow-auto">
          <table className="w-full min-w-[960px] text-sm">
            <thead className="sticky top-0 z-10 bg-slate-50 shadow-[0_1px_0_#e2e8f0]">
              <tr className="text-xs font-semibold text-slate-500">
                <th className="px-3 py-2 text-left w-10">#</th>
                <th className="px-3 py-2 text-left">이름</th>
                <th className="px-3 py-2 text-left w-20">또래</th>
                <th className="px-3 py-2 text-left w-28">역할</th>
                <th className="px-3 py-2 text-left w-28">본대 여부</th>
                <th className="px-3 py-2 text-left">후발 입소</th>
                <th className="px-3 py-2 text-left">프로그램팀</th>
                <th className="px-3 py-2 text-left w-20">찬양팀</th>
                <th className="px-3 py-2 text-left w-20">참석</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleStaff.map((s, index) => (
                <tr key={s.id} className="hover:bg-slate-50">
                  <td className="px-3 py-2.5 text-xs font-semibold text-slate-300">{index + 1}</td>
                  <td className="px-3 py-2.5 font-medium text-slate-800">{s.name}</td>
                  <td className="px-3 py-2.5 text-slate-700">{s.age || dash}</td>
                  <td className="px-3 py-2.5 text-slate-700">{s.role || dash}</td>
                  <td className="px-3 py-2.5 text-slate-700">{s.corps || dash}</td>
                  <td className="px-3 py-2.5 text-slate-700">{s.corps === "후발대" ? (s.lateArrival || dash) : dash}</td>
                  <td className="px-3 py-2.5 text-slate-700">{s.programTeam || dash}</td>
                  <td className="px-3 py-2.5">{s.worship ? <span className="text-xs text-emerald-700">✓ 찬양팀</span> : dash}</td>
                  <td className="px-3 py-2.5">
                    {s.adminStatus ? (
                      <span className={`inline-block rounded-full px-2 py-0.5 text-[length:var(--role-meta)] font-medium ${
                        s.adminStatus === "전참" ? "bg-emerald-50 text-emerald-700" :
                        s.adminStatus === "부분참" ? "bg-amber-50 text-amber-700" :
                        "bg-slate-100 text-slate-500"
                      }`}>{s.adminStatus}</span>
                    ) : dash}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
