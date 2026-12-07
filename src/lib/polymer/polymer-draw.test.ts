import { describe, expect, it } from "vitest";
import { POLYMERS } from "./polymer-data";
import { drawRepeatUnit } from "./polymer-draw";

interface Seg {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

const num = (tag: string, name: string) =>
  Number(new RegExp(`\\s${name}="(-?[0-9.]+)"`).exec(tag)?.[1]);

/** Everything the picture is made of, read back from the SVG text. */
function parse(svg: string) {
  const lines: Seg[] = [...svg.matchAll(/<line\b[^>]*\/>/g)].map((m) => ({
    x1: num(m[0], "x1"),
    y1: num(m[0], "y1"),
    x2: num(m[0], "x2"),
    y2: num(m[0], "y2"),
  }));
  const texts = [...svg.matchAll(/<text\b([^>]*)>([^<]*)<\/text>/g)].map((m) => {
    const x = num(m[1] ?? "", "x");
    const fs = num(m[1] ?? "", "font-size");
    return {
      content: m[2] ?? "",
      subscript: (m[1] ?? "").includes("polymer-subscript"),
      left: x,
      right: x + 0.78 * fs * Math.max(1, (m[2] ?? "").length),
    };
  });
  const view = /viewBox="(-?[0-9.]+) (-?[0-9.]+) ([0-9.]+) ([0-9.]+)"/.exec(svg);
  const brackets = [...svg.matchAll(/<path class="polymer-bracket"[^>]*d="([^"]+)"/g)].map(
    (m) => m[1],
  );
  return { lines, texts, view: view ? view.slice(1).map(Number) : [], brackets };
}

describe("drawRepeatUnit — every reference polymer", () => {
  for (const p of POLYMERS) {
    it(`${p.id}: brackets cross exactly their own bond and clear everything else`, () => {
      const r = drawRepeatUnit(p.repeatUnit);
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      const { leftBracketX: L, rightBracketX: R, top, bottom } = r.geometry;
      const { lines, texts, brackets, view } = parse(r.svg);

      expect(L).toBeLessThan(R);
      expect(bottom).toBeGreaterThan(top);
      expect(brackets).toHaveLength(2);

      // Exactly one bond crosses each bracket, and no bond crosses both.
      const crossing = (x: number) =>
        lines.filter((l) => Math.min(l.x1, l.x2) < x - 1e-6 && Math.max(l.x1, l.x2) > x + 1e-6);
      const left = crossing(L);
      const right = crossing(R);
      expect(left).toHaveLength(1);
      expect(right).toHaveLength(1);
      expect(left[0]).not.toBe(right[0]);

      // The crossing happens inside the bracket's vertical extent.
      for (const [seg, x] of [
        [left[0], L],
        [right[0], R],
      ] as const) {
        const t = (x - seg!.x1) / (seg!.x2 - seg!.x1);
        const y = seg!.y1 + t * (seg!.y2 - seg!.y1);
        expect(y).toBeGreaterThan(top);
        expect(y).toBeLessThan(bottom);
      }

      // Every other bond lies strictly between the brackets, with room to spare.
      for (const l of lines) {
        if (l === left[0] || l === right[0]) continue;
        for (const x of [l.x1, l.x2]) {
          expect(x).toBeGreaterThan(L + 3);
          expect(x).toBeLessThan(R - 3);
        }
      }
      // So does every atom label.
      for (const t of texts.filter((t) => !t.subscript)) {
        expect(t.left).toBeGreaterThan(L + 3);
        expect(t.right).toBeLessThan(R - 3);
      }

      // One italic "n" to the right of the right bracket, no stereo noise, all inside the viewBox.
      const sub = texts.filter((t) => t.subscript);
      expect(sub).toHaveLength(1);
      expect(sub[0]?.content).toBe("n");
      expect(sub[0]?.left).toBeGreaterThan(R);
      expect(r.svg).not.toContain("unknown chirality");
      expect(texts.some((t) => t.content === "?")).toBe(false);
      const [vx = 0, vy = 0, vw = 0, vh = 0] = view;
      expect(vx).toBeLessThan(L);
      expect(vx + vw).toBeGreaterThan(sub[0]?.right ?? 0);
      expect(vy).toBeLessThan(top);
      expect(vy + vh).toBeGreaterThan(bottom);
    });
  }
});

describe("drawRepeatUnit — details", () => {
  it("is deterministic", () => {
    const a = drawRepeatUnit("*CC(c1ccccc1)*");
    const b = drawRepeatUnit("*CC(c1ccccc1)*");
    expect(a).toEqual(b);
  });

  it("keeps the hydrogen count of the atom next to a * (nylon N stays NH, not NH2)", () => {
    const r = drawRepeatUnit("*NCCCCCC(=O)*");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const labels = parse(r.svg).texts.map((t) => t.content);
    expect(labels).toContain("N");
    expect(labels).toContain("H");
    expect(labels).not.toContain("2");
  });

  it("draws the * bond longer when a side group is wider than a normal bond", () => {
    const r = drawRepeatUnit("*CC(c1ccccc1)*");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const { lines } = parse(r.svg);
    const { leftBracketX: L, rightBracketX: R } = r.geometry;
    // Both brackets are outside the phenyl ring, so the ring (6 atoms) sits fully between them.
    const ring = lines.filter((l) => Math.min(l.x1, l.x2) > L && Math.max(l.x1, l.x2) < R);
    expect(ring.length).toBeGreaterThanOrEqual(6);
  });

  it("accepts a custom subscript and scales with bondLength", () => {
    const a = drawRepeatUnit("*CC*", { subscript: "100" });
    const b = drawRepeatUnit("*CC*", { subscript: "100", bondLength: 48 });
    expect(a.ok && b.ok).toBe(true);
    if (!a.ok || !b.ok) return;
    expect(parse(a.svg).texts.find((t) => t.subscript)?.content).toBe("100");
    expect(b.width).toBeCloseTo(a.width * 2, 1);
    expect(b.height).toBeCloseTo(a.height * 2, 1);
  });

  it("handles two * on the same atom", () => {
    const r = drawRepeatUnit("*C*");
    expect(r.ok).toBe(true);
  });

  it("refuses bad input instead of drawing something wrong", () => {
    expect(drawRepeatUnit("CCO").ok).toBe(false);
    expect(drawRepeatUnit("*CC").ok).toBe(false);
    expect(drawRepeatUnit("*CC*", { subscript: "<script>" }).ok).toBe(false);
    expect(drawRepeatUnit("*CC*", { subscript: "" }).ok).toBe(false);
    expect(drawRepeatUnit("*CC*", { id: "1 bad" }).ok).toBe(false);
    expect(drawRepeatUnit("*CC*", { bondLength: 0 }).ok).toBe(false);
    expect(drawRepeatUnit("").ok).toBe(false);
  });

  it("scopes the embedded CSS to the given id", () => {
    const r = drawRepeatUnit("*CC*", { id: "unit-a" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.svg).toContain('id="unit-a"');
    expect(r.svg).toContain("#unit-a");
  });
});
