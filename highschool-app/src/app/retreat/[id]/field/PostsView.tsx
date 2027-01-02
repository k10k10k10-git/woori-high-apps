"use client";
import { useMemo, useState } from "react";
import { IguardPost } from "@/features/iguard/lib/types";
import { saveIguardPost, deleteIguardPost, updateIguardPostFields } from "@/features/iguard/lib/db";
import { useUI } from "@/context/UIContext";

export default function PostsView({ retreatId, posts }: { retreatId: string; posts: IguardPost[] }) {
  const { toast, uiConfirm } = useUI();
  const [name, setName] = useState("");
  const [area, setArea] = useState("");
  const [drafts, setDrafts] = useState<Record<string, { name: string; area: string }>>({});
  const [areaEditor, setAreaEditor] = useState<{ postId: string; custom: boolean } | null>(null);
  const postsByArea = useMemo(() => {
    const groups = new Map<string, IguardPost[]>();
    for (const post of posts) {
      const key = (post.area ?? "").trim();
      const group = groups.get(key);
      if (group) group.push(post);
      else groups.set(key, [post]);
    }
    return groups;
  }, [posts]);

  // drafts에는 사용자가 실제로 고친 항목만 담고, 나머지는 렌더 중 서버 값에서 파생한다.
  // 예전처럼 effect로 posts 전체를 draft에 복사하면 실시간 갱신이 입력 중인 값을 덮었다.
  const draftFor = (post: IguardPost) => drafts[post.id] ?? { name: post.name, area: post.area || "" };

  function changeArea(post: IguardPost, area: string) {
    setDrafts(current => ({
      ...current,
      [post.id]: { name: current[post.id]?.name ?? post.name, area },
    }));
  }

  const changedCount = useMemo(() => posts.filter(post => {
    const draft = drafts[post.id];
    return !!draft && (draft.name.trim() !== post.name || draft.area.trim() !== (post.area || ""));
  }).length, [drafts, posts]);

  async function add() {
    if (!name.trim()) return toast("상세구역 이름을 입력해주세요.", "warning");
    try { await saveIguardPost(retreatId, { name: name.trim(), area: area.trim() || undefined }); setName(""); }
    catch (e) { toast(`저장 오류: ${e instanceof Error ? e.message : String(e)}`, "error"); }
  }
  async function del(p: IguardPost) {
    if (!await uiConfirm(`"${p.name}" 상세구역을 삭제할까요?`)) return;
    try { await deleteIguardPost(retreatId, p.id); } catch (e) { toast(`삭제 오류: ${e}`, "error"); }
  }
  async function saveAll() {
    const changes: Record<string, Partial<Pick<IguardPost, "name" | "area">>> = {};
    for (const post of posts) {
      const draft = drafts[post.id];
      if (!draft) continue;
      if (!draft.name.trim()) return toast("포스트 이름은 비워둘 수 없습니다.", "warning");
      const fields: Partial<Pick<IguardPost, "name" | "area">> = {};
      if (draft.name.trim() !== post.name) fields.name = draft.name.trim();
      if (draft.area.trim() !== (post.area || "")) fields.area = draft.area.trim();
      if (Object.keys(fields).length > 0) changes[post.id] = fields;
    }
    try {
      await updateIguardPostFields(retreatId, changes);
      setAreaEditor(null);
      toast(`${Object.keys(changes).length}개 포스트를 저장했습니다.`, "success");
    } catch (error) { toast(`저장 오류: ${error instanceof Error ? error.message : String(error)}`, "error"); }
  }

  return (
    <div>
      <section className="card overflow-x-auto">
        <table aria-label="포스트 편집" className="w-full min-w-[380px] table-fixed border-collapse text-sm">
          <thead>
            <tr className="table-header border-b border-slate-200">
              <th scope="col" className="w-1/4 border-r border-slate-200 px-3 py-2 text-left">구역</th>
              <th scope="col" className="px-3 py-2 text-left">포스트</th>
              <th scope="col" className="w-28 px-2 py-2 text-center">관리</th>
            </tr>
          </thead>
          {[...postsByArea].map(([groupArea, groupPosts]) => (
            <tbody key={groupArea} className="border-b border-slate-200">
              {groupPosts.map((post, index) => {
                const draft = draftFor(post);
                const editingArea = areaEditor?.postId === post.id;
                const areaValue = draft.area.trim();
                const customArea = areaEditor?.custom || (areaValue !== "" && !postsByArea.has(areaValue));
                return (
                  <tr key={post.id} className="[box-shadow:none]! [&:not(:last-child)>td]:border-b [&>td]:border-slate-100">
                    {index === 0 && (
                      <th scope="rowgroup" rowSpan={groupPosts.length} className="border-r border-slate-200 px-3 py-3 text-left align-top font-semibold break-words">
                        {groupArea || "미지정"}
                      </th>
                    )}
                    <td className="px-3 py-2">
                      <input
                        aria-label={`${post.name} 이름`}
                        className="input min-h-10 w-full min-w-0 text-sm"
                        value={draft.name}
                        onChange={event => setDrafts(current => ({
                          ...current,
                          [post.id]: { ...draft, name: event.target.value },
                        }))}
                        placeholder="예: 강당 엘리베이터 앞"
                      />
                      {editingArea && (
                        <div className="mt-2 grid gap-2">
                          <select
                            autoFocus
                            aria-label={`${post.name} 구역`}
                            className="input min-h-10 w-full min-w-0 text-sm"
                            value={customArea ? "custom" : `area:${areaValue}`}
                            onChange={event => {
                              const value = event.target.value;
                              const custom = value === "custom";
                              setAreaEditor({ postId: post.id, custom });
                              if (!custom) changeArea(post, value.slice("area:".length));
                            }}
                          >
                            <option value="area:">미지정</option>
                            {[...postsByArea.keys()].filter(Boolean).map(option => (
                              <option key={option} value={`area:${option}`}>{option}</option>
                            ))}
                            <option value="custom">새 구역 직접 입력</option>
                          </select>
                          {customArea && (
                            <input
                              autoFocus
                              onFocus={event => event.currentTarget.select()}
                              aria-label={`${post.name} 새 구역 이름`}
                              className="input min-h-10 w-full min-w-0 text-sm"
                              value={draft.area}
                              onChange={event => changeArea(post, event.target.value)}
                              placeholder="새 구역 이름"
                            />
                          )}
                        </div>
                      )}
                    </td>
                    <td className="px-2 py-2 align-top">
                      <div className="flex justify-center gap-2 whitespace-nowrap">
                        <button
                          type="button"
                          aria-label={`${post.name} 구역 변경`}
                          aria-expanded={editingArea}
                          onClick={() => setAreaEditor(editingArea ? null : { postId: post.id, custom: false })}
                          className="min-h-10 text-xs text-slate-600 hover:underline"
                        >
                          구역 변경
                        </button>
                        <button onClick={() => del(post)} className="min-h-10 px-1 text-xs text-slate-400 hover:text-red-500">삭제</button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          ))}
          <tfoot className="bg-slate-50">
            <tr>
              <td className="px-3 py-3">
                <input className="input min-h-10 w-full min-w-0 text-sm" placeholder="새 구역" value={area}
                  onChange={e => setArea(e.target.value)} onKeyDown={e => e.key === "Enter" && add()} />
              </td>
              <td className="px-3 py-3">
                <input className="input min-h-10 w-full min-w-0 text-sm" placeholder="새 포스트 이름" value={name}
                  onChange={e => setName(e.target.value)} onKeyDown={e => e.key === "Enter" && add()} />
              </td>
              <td className="px-2 py-3 text-center">
                <button onClick={add} className="btn-secondary min-h-10 w-14 px-1 text-xs">추가</button>
              </td>
            </tr>
          </tfoot>
        </table>
      </section>
      <div className="sticky bottom-3 mt-3 flex justify-end">
        <button onClick={saveAll} disabled={changedCount === 0} className="btn-primary min-h-11 shadow-lg disabled:opacity-50">
          {changedCount > 0 ? `변경 ${changedCount}개 저장` : "모두 저장됨"}
        </button>
      </div>
    </div>
  );
}
