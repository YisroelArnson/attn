import type { AttnItem, ListItemsFilter, QueueStore, UpdateItemInput } from "./types.js";

export class MemoryQueueStore implements QueueStore {
  private items = new Map<string, AttnItem>();
  private version = 1;

  constructor(seed: AttnItem[] = []) {
    for (const item of seed) {
      this.items.set(item.id, { ...item });
    }
  }

  async create(item: AttnItem): Promise<AttnItem> {
    const copy = { ...item };
    this.items.set(copy.id, copy);
    this.version++;
    return copy;
  }

  async get(id: string): Promise<AttnItem | null> {
    const item = this.items.get(id);
    return item ? { ...item } : null;
  }

  async list(filter: ListItemsFilter = {}): Promise<AttnItem[]> {
    const status = filter.status ?? "open";
    const limit = Math.min(Math.max(filter.limit ?? 100, 1), 200);
    let results = Array.from(this.items.values());

    if (status !== "all") {
      results = results.filter((i) => i.status === status);
    }
    if (filter.kind) {
      results = results.filter((i) => i.kind === filter.kind);
    }
    if (filter.project) {
      results = results.filter((i) => i.project === filter.project);
    }
    if (filter.agentId) {
      results = results.filter((i) => i.agentId === filter.agentId);
    }

    results.sort((a, b) => b.createdAt - a.createdAt || b.id.localeCompare(a.id));
    return results.slice(0, limit).map((i) => ({ ...i }));
  }

  async update(id: string, patch: UpdateItemInput, updatedAt: number): Promise<AttnItem | null> {
    const existing = this.items.get(id);
    if (!existing) return null;
    const next: AttnItem = {
      ...existing,
      ...(patch.status !== undefined ? { status: patch.status } : {}),
      ...(patch.seenAt !== undefined ? { seenAt: patch.seenAt } : {}),
      ...(patch.reply !== undefined ? { reply: patch.reply } : {}),
      updatedAt,
    };
    this.items.set(id, next);
    this.version++;
    return { ...next };
  }

  async delete(id: string): Promise<boolean> {
    const removed = this.items.delete(id);
    if (removed) this.version++;
    return removed;
  }

  async markAllDone(updatedAt: number): Promise<number> {
    let count = 0;
    for (const [id, item] of this.items) {
      if (item.status === "open") {
        this.items.set(id, { ...item, status: "done", updatedAt });
        count++;
      }
    }
    if (count > 0) this.version++;
    return count;
  }

  async getVersion(): Promise<string> {
    return `mem-${this.version}-${this.items.size}`;
  }
}
