import { describe, expect, it } from "vitest";
import { itemAt } from "../shared/diff";
import { withToneClasses, withToneMarks } from "../apps/ui/client/src/tone";

const classDefs = (code: string) =>
  code.split("\n").filter((l) => /^\s*classDef /u.test(l));

describe("withToneClasses", () => {
  it("adds the classDef of the four tones after the body when a node has a tone", () => {
    const code = 'flowchart TD\n  A["a"] --> B["b"]:::problem\n';
    const out = withToneClasses(code, false);
    expect(
      out.startsWith('flowchart TD\n  A["a"] --> B["b"]:::problem\n'),
    ).toBe(true);
    expect(classDefs(out).map((l) => l.trim().split(" ", 2)[1])).toEqual([
      "problem",
      "key",
      "ok",
      "unknown",
    ]);
    expect(classDefs(out)[0]).toMatch(/stroke-width:3px/u);
    expect(classDefs(out)[3]).toMatch(/stroke-dasharray/u);
  });

  it("uses other colors in the dark theme", () => {
    const code = "flowchart LR\n  A:::ok --> B";
    expect(classDefs(withToneClasses(code, true))).not.toEqual(
      classDefs(withToneClasses(code, false)),
    );
  });

  it("leaves a diagram without a tone as it is", () => {
    for (const code of [
      "sequenceDiagram\n  A->>B: hi",
      "flowchart LR\n  A:::okay --> B",
      "flowchart LR\n  A:::mine --> B\n  classDef mine fill:#fff",
    ]) {
      expect(withToneClasses(code, false)).toBe(code);
    }
  });

  it("puts its classDef after one the agent wrote with the same name", () => {
    const code = "flowchart LR\n  A:::key --> B\n  classDef key fill:#000";
    const defs = classDefs(withToneClasses(code, false)).filter((l) =>
      l.trim().startsWith("classDef key "),
    );
    expect(defs).toHaveLength(2);
    expect(itemAt(defs, 0).trim()).toBe("classDef key fill:#000");
  });
});

// 関数 node が返す文字列は、Mermaid が render する flowchart の node の g 要素と同じ構造にする。
const node = (tone: string, tx: number, ty: number, x = -76, y = -24) =>
  `<g class="node default ${tone}" id="n-${tone}" data-look="neo" transform="translate(${tx}, ${ty})"><rect rx="8" ry="8" class="basic label-container" style="" x="${x}" y="${y}" width="${-2 * x}" height="${-2 * y}"></rect><g class="label"></g></g>`;
const diagram = (nodes: string, viewBox = "4 4 168 416", maxWidth = 168) =>
  `<svg id="m" width="100%" xmlns="http://www.w3.org/2000/svg" style="max-width: ${maxWidth}px;" viewBox="${viewBox}"><g class="nodes">${nodes}</g></svg>`;

const marksOf = (svg: string) => svg.split('<g class="tone-mark">').slice(1);
const viewBoxOf = (svg: string) => /viewBox="([^"]+)"/u.exec(svg)?.[1];

describe("withToneMarks", () => {
  it("puts one mark in the top-left corner of each node that has a tone, inside the node group", () => {
    const svg = diagram(node("problem", 88, 124) + node("key", 88, 212));
    const out = withToneMarks(svg, false);
    expect(marksOf(out)).toHaveLength(2);
    expect(marksOf(out)[0]).toContain('<circle cx="-74" cy="-22" r="10"');
    expect(out).toMatch(
      /<g class="node default problem"[^>]*><rect[^>]*><\/rect><g class="tone-mark">/u,
    );
  });

  it("draws a different shape for each of the four tones", () => {
    const shapes = ["problem", "key", "ok", "unknown"].map((t) =>
      itemAt(
        marksOf(withToneMarks(diagram(node(t, 88, 124)), false)),
        0,
      ).replaceAll(/ style="[^"]*"/gu, ""),
    );
    expect(new Set(shapes).size).toBe(4);
    // 順に、lucide の triangle-alert・star・circle-check・circle-question-mark。
    expect(shapes[0]).toContain("m21.73 18-8-14");
    expect(shapes[1]).toContain("M11.525 2.295");
    expect(shapes[2]).toContain("m16 9-5.5 5.5L8 12");
    expect(shapes[3]).toContain("M9.09 9a3 3 0");
  });

  it("colors the mark with the stroke color of the tone, differently in light and dark", () => {
    const svg = diagram(node("key", 88, 124));
    expect(marksOf(withToneMarks(svg, false))[0]).toContain(
      "stroke:#94580f !important",
    );
    expect(marksOf(withToneMarks(svg, true))[0]).toContain(
      "stroke:#e2a95c !important",
    );
  });

  it("keeps mermaid's css and the dotted frame of unknown off the mark", () => {
    const mark = marksOf(
      withToneMarks(diagram(node("unknown", 88, 124)), false),
    )[0];
    expect(mark).toContain("fill:none !important");
    expect(mark).toContain("stroke-dasharray:none !important");
  });

  it("leaves a node without a tone and a diagram without any as they are", () => {
    const plain = diagram(
      node("default", 88, 124).replace("node default default", "node default"),
    );
    expect(withToneMarks(plain, false)).toBe(plain);
    const other = diagram(node("okay", 88, 124));
    expect(withToneMarks(other, false)).toBe(other);
  });

  it("finds the tone among other classes on the node, and the later tone wins", () => {
    const withOther = marksOf(
      withToneMarks(diagram(node("problem foo", 88, 124)), false),
    );
    expect(withOther).toHaveLength(1);
    expect(withOther[0]).toContain("m21.73 18-8-14");
    const two = marksOf(
      withToneMarks(diagram(node("problem ok", 88, 124)), false),
    );
    expect(two).toHaveLength(1);
    expect(two[0]).toContain("m16 9-5.5 5.5L8 12");
  });

  it("widens the viewBox and max-width where the mark sticks out of the figure", () => {
    const out = withToneMarks(diagram(node("key", 88, 212)), false);
    expect(viewBoxOf(out)).toBe("2 4 170 416");
    expect(out).toContain("max-width: 170px");
  });

  it("widens the viewBox upward for a node at the top of the figure", () => {
    const out = withToneMarks(
      diagram(node("problem", 88, 40), "-100 12 400 100", 400),
      false,
    );
    expect(viewBoxOf(out)).toBe("-100 6 400 106");
    expect(out).toContain("max-width: 400px");
  });

  it("does not change the viewBox when the marks fit", () => {
    const svg = diagram(node("ok", 88, 212), "-20 -20 300 500", 300);
    expect(viewBoxOf(withToneMarks(svg, false))).toBe("-20 -20 300 500");
    expect(withToneMarks(svg, false)).toContain("max-width: 300px");
  });
});
