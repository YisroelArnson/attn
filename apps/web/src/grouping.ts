import type { AttnItem } from "./api.js";

export interface ItemGroup {
  key: string;
  project: string | null;
  items: AttnItem[];
}

/**
 * Items from the same agent session (same `url`) form a group; items without a url are groups of one.
 * Items within a group are newest first, and groups are ordered by their newest item.
 * `sortKey` decides what "newest" means (createdAt for the queue, pinnedAt for the pinned section).
 */
export function groupItems(items: AttnItem[], sortKey: (item: AttnItem) => number): ItemGroup[] {
  const byKey = new Map<string, AttnItem[]>();
  for (const item of items) {
    const key = item.url ? `url:${item.project ?? ""}::${item.url}` : `id:${item.id}`;
    const bucket = byKey.get(key);
    if (bucket) bucket.push(item);
    else byKey.set(key, [item]);
  }

  const groups: Array<ItemGroup & { newest: number }> = [];
  for (const [key, bucket] of byKey) {
    bucket.sort((a, b) => sortKey(b) - sortKey(a));
    groups.push({
      key,
      project: bucket.find((it) => it.project)?.project ?? null,
      items: bucket,
      newest: sortKey(bucket[0]!),
    });
  }
  groups.sort((a, b) => b.newest - a.newest);
  return groups.map(({ newest: _newest, ...group }) => group);
}
