export interface AhoCorasickMatch {
  readonly pattern: string;
  readonly start: number;
  readonly end: number;
}

interface TrieNode {
  readonly children: Map<string, number>;
  fail: number;
  readonly outputs: string[];
}

function isWordChar(ch: string | undefined): boolean {
  if (!ch) return false;
  const code = ch.charCodeAt(0);
  return (
    (code >= 48 && code <= 57) || // 0-9
    (code >= 65 && code <= 90) || // A-Z
    (code >= 97 && code <= 122) || // a-z
    code === 95 // _
  );
}

/**
 * Multi-pattern Aho-Corasick finite automaton with BFS failure links
 * and pre-propagated output lists for single-pass linear-time scanning.
 */
export class AhoCorasick {
  private readonly nodes: TrieNode[] = [{ children: new Map(), fail: 0, outputs: [] }];
  private compiled = false;

  constructor(patterns: readonly string[] = []) {
    for (const pattern of patterns) {
      this.addPattern(pattern);
    }
    this.compile();
  }

  addPattern(rawPattern: string): void {
    const normalized = rawPattern.trim().toLowerCase();
    if (!normalized) return;

    this.compiled = false;
    let state = 0;
    for (let i = 0; i < normalized.length; i++) {
      const ch = normalized[i]!;
      let next = this.nodes[state]!.children.get(ch);
      if (next === undefined) {
        next = this.nodes.length;
        this.nodes.push({ children: new Map(), fail: 0, outputs: [] });
        this.nodes[state]!.children.set(ch, next);
      }
      state = next;
    }

    const outputs = this.nodes[state]!.outputs;
    if (!outputs.includes(normalized)) {
      outputs.push(normalized);
    }
  }

  compile(): void {
    const queue: number[] = [];
    for (const childState of this.nodes[0]!.children.values()) {
      this.nodes[childState]!.fail = 0;
      queue.push(childState);
    }

    let head = 0;
    while (head < queue.length) {
      const current = queue[head++]!;
      const currentNode = this.nodes[current]!;

      for (const [ch, target] of currentNode.children.entries()) {
        queue.push(target);

        let fallback = currentNode.fail;
        while (fallback !== 0 && !this.nodes[fallback]!.children.has(ch)) {
          fallback = this.nodes[fallback]!.fail;
        }

        const failTarget = this.nodes[fallback]!.children.get(ch) ?? 0;
        this.nodes[target]!.fail = failTarget;

        // Inherit suffix outputs so scanning never needs inner failure-link loops
        for (const inherited of this.nodes[failTarget]!.outputs) {
          if (!this.nodes[target]!.outputs.includes(inherited)) {
            this.nodes[target]!.outputs.push(inherited);
          }
        }
      }
    }

    this.compiled = true;
  }

  search(text: string, options: { wholeWord?: boolean } = {}): AhoCorasickMatch[] {
    if (!this.compiled) {
      this.compile();
    }
    if (this.nodes.length <= 1 || text.length === 0) return [];

    const wholeWord = options.wholeWord ?? true;
    const lowered = text.toLowerCase();
    const matches: AhoCorasickMatch[] = [];

    let state = 0;
    for (let i = 0; i < lowered.length; i++) {
      const ch = lowered[i]!;
      while (state !== 0 && !this.nodes[state]!.children.has(ch)) {
        state = this.nodes[state]!.fail;
      }
      state = this.nodes[state]!.children.get(ch) ?? 0;

      const outputs = this.nodes[state]!.outputs;
      if (outputs.length === 0) continue;

      const end = i + 1;
      for (const pattern of outputs) {
        const start = end - pattern.length;
        if (wholeWord) {
          const leftOk = start === 0 || !isWordChar(lowered[start - 1]);
          const rightOk = end === lowered.length || !isWordChar(lowered[end]);
          if (!leftOk || !rightOk) continue;
        }
        matches.push({ pattern, start, end });
      }
    }

    return matches;
  }

  get stateCount(): number {
    return this.nodes.length;
  }
}
