import { IguardMeal, IguardMovement, IguardPost, IguardScheduleBlock, IguardSeating, IguardSegment } from "./types";

type RawRecord<T> = Record<string, Omit<T, "id">>;

export type IguardStructureSource = {
  schedule?: RawRecord<IguardScheduleBlock>;
  segments?: RawRecord<IguardSegment>;
  posts?: RawRecord<IguardPost>;
  movements?: RawRecord<IguardMovement>;
  seating?: RawRecord<IguardSeating>;
  meals?: RawRecord<IguardMeal>;
  guide?: string[];
};

type CloneNode = Exclude<keyof IguardStructureSource, "guide">;

export function buildStructureClonePayload(
  source: IguardStructureSource,
  makeId: (node: CloneNode) => string,
): Record<string, unknown> {
  const nodes: Record<CloneNode, Record<string, unknown>> = {
    schedule: {}, segments: {}, posts: {}, movements: {}, seating: {}, meals: {},
  };
  const blockIds = new Map<string, string>();
  const segmentIds = new Map<string, string>();
  const postIds = new Map<string, string>();

  Object.entries(source.schedule || {}).forEach(([oldId, block]) => {
    const id = makeId("schedule");
    blockIds.set(oldId, id);
    nodes.schedule[id] = {
      day: block.day,
      start: block.start,
      ...(block.end ? { end: block.end } : {}),
      label: block.label,
      ...(block.detail ? { detail: block.detail } : {}),
      ...(block.meal ? { meal: true } : {}),
      ...(block.noMovement ? { noMovement: true } : {}),
      source: "cloned",
    };
  });

  Object.entries(source.segments || {}).forEach(([oldId, segment]) => {
    const blockId = blockIds.get(segment.blockId);
    if (!blockId) return;
    const id = makeId("segments");
    segmentIds.set(oldId, id);
    nodes.segments[id] = {
      blockId,
      order: segment.order,
      label: segment.label,
      ...(segment.zone ? { zone: segment.zone } : {}),
      source: "cloned",
    };
  });

  Object.entries(source.posts || {}).forEach(([oldId, post]) => {
    const id = makeId("posts");
    postIds.set(oldId, id);
    nodes.posts[id] = {
      name: post.name,
      ...(post.area ? { area: post.area } : {}),
      source: "cloned",
    };
  });

  const nextSlot = new Map<string, number>();
  Object.values(source.movements || {}).forEach(movement => {
    if (!movement.segmentId) return;
    const segmentId = segmentIds.get(movement.segmentId);
    const postId = postIds.get(movement.postId);
    const blockId = blockIds.get(movement.blockId);
    if (!segmentId || !postId || !blockId) return;
    const base = `${segmentId}__${postId}`;
    const actor = movement.actor?.trim() || null;
    const slot = (nextSlot.get(base) || 0) + 1;
    nextSlot.set(base, slot);
    const assignee = actor ? `actor${slot}` : `tbd${slot}`;
    nodes.movements[`${base}__${assignee}`] = {
      segmentId,
      blockId,
      postId,
      staffId: null,
      slot,
      ...(actor ? { actor } : {}),
      ...(movement.round ? { round: movement.round } : {}),
      ...(movement.detail ? { detail: movement.detail } : {}),
      source: "cloned",
    };
  });

  Object.values(source.seating || {}).forEach(seating => {
    const id = makeId("seating");
    nodes.seating[id] = {
      label: seating.label,
      day: seating.day,
      order: seating.order,
      ...(seating.avoidPairs ? { avoidPairs: seating.avoidPairs } : {}),
      ...(seating.layoutPattern ? { layoutPattern: seating.layoutPattern } : {}),
      ...(seating.zoneWeights ? { zoneWeights: seating.zoneWeights } : {}),
      zones: (seating.zones || []).map(zone => ({ name: zone.name, groupIds: [] })),
      source: "cloned",
    };
  });

  Object.values(source.meals || {}).forEach(meal => {
    const id = makeId("meals");
    nodes.meals[id] = {
      label: meal.label,
      day: meal.day,
      slot: meal.slot,
      entries: [],
      source: "cloned",
    };
  });

  const payload: Record<string, unknown> = Object.fromEntries(Object.entries(nodes).filter(([, records]) => Object.keys(records).length > 0));
  const guide = Array.isArray(source.guide) ? source.guide.filter(item => typeof item === "string") : [];
  if (guide.length > 0) payload.guide = guide;
  return payload;
}
