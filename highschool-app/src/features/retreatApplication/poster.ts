export const posterTypes = ["image/jpeg", "image/png", "image/webp"] as const;
export const maxPosterBytes = 4_000_000;

export function retreatPosterUrl(retreatId: string, formId: string, posterId?: string) {
  const query = new URLSearchParams({ retreatId, formId });
  if (posterId) query.set("posterId", posterId);
  return `/api/retreat-applications/poster?${query}`;
}
