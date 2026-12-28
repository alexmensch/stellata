// Disjoint sets over strings, each named by its root.

export class UnionFind {
  private parent = new Map<string, string>();

  /** `rootsBefore(a, b)`: whether root `a` names a merged set over `b`; the first argument of `union` does by default. */
  constructor(private readonly rootsBefore: (a: string, b: string) => boolean = () => true) {}

  find(x: string): string {
    let root = x;
    while (true) {
      const p = this.parent.get(root);
      if (p === undefined || p === root) break;
      root = p;
    }
    let cur = x;
    while (cur !== root) {
      const p = this.parent.get(cur)!;
      this.parent.set(cur, root);
      cur = p;
    }
    return root;
  }

  union(a: string, b: string): void {
    this.add(a);
    this.add(b);
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra === rb) return;
    if (this.rootsBefore(ra, rb)) this.parent.set(rb, ra);
    else this.parent.set(ra, rb);
  }

  add(x: string): void {
    if (!this.parent.has(x)) this.parent.set(x, x);
  }

  has(x: string): boolean {
    return this.parent.has(x);
  }

  nodes(): IterableIterator<string> {
    return this.parent.keys();
  }
}
