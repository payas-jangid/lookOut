/**
 * Disjoint Set Union (Union-Find) with path halving and union by size.
 */
export class DisjointSet<T extends string = string> {
  private readonly parent = new Map<T, T>();
  private readonly sizeMap = new Map<T, number>();

  add(item: T): void {
    if (this.parent.has(item)) return;
    this.parent.set(item, item);
    this.sizeMap.set(item, 1);
  }

  has(item: T): boolean {
    return this.parent.has(item);
  }

  find(item: T): T {
    if (!this.parent.has(item)) {
      this.add(item);
      return item;
    }

    let current = item;
    while (this.parent.get(current) !== current) {
      const p = this.parent.get(current)!;
      const gp = this.parent.get(p)!;
      this.parent.set(current, gp);
      current = p;
    }
    return current;
  }

  union(a: T, b: T): T {
    const rootA = this.find(a);
    const rootB = this.find(b);
    if (rootA === rootB) return rootA;

    const sizeA = this.sizeMap.get(rootA) ?? 1;
    const sizeB = this.sizeMap.get(rootB) ?? 1;

    // Tie-break equal sizes deterministically by lexicographical key order
    const keepA = sizeA > sizeB || (sizeA === sizeB && rootA.localeCompare(rootB) <= 0);
    const [winner, loser] = keepA ? [rootA, rootB] : [rootB, rootA];

    this.parent.set(loser, winner);
    this.sizeMap.set(winner, sizeA + sizeB);
    this.sizeMap.delete(loser);
    return winner;
  }

  connected(a: T, b: T): boolean {
    if (!this.parent.has(a) || !this.parent.has(b)) return false;
    return this.find(a) === this.find(b);
  }

  componentSize(item: T): number {
    if (!this.parent.has(item)) return 0;
    return this.sizeMap.get(this.find(item)) ?? 1;
  }

  groups(): Map<T, T[]> {
    const result = new Map<T, T[]>();
    for (const item of this.parent.keys()) {
      const root = this.find(item);
      let members = result.get(root);
      if (!members) {
        members = [];
        result.set(root, members);
      }
      members.push(item);
    }
    return result;
  }
}
