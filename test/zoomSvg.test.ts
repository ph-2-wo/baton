import { describe, expect, it } from "vitest";
import { sizedSvg, svgUrl } from "../apps/ui/client/src/zoomSvg";

const mermaidRoot =
  '<svg id="mmd-1" width="100%" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 120" style="max-width: 300px;" role="graphics-document">';

describe("sizedSvg", () => {
  it("replaces the relative width with the viewBox size and drops the max-width", () => {
    const out = sizedSvg(`${mermaidRoot}<g/></svg>`, 300, 120);
    expect(out).toContain('<svg width="300" height="120"');
    expect(out).not.toContain('width="100%"');
    expect(out).not.toContain("max-width");
    expect(out).toContain('viewBox="0 0 300 120"');
    expect(out.endsWith("<g/></svg>")).toBe(true);
  });

  it("adds the namespace an image needs when the root has none", () => {
    expect(sizedSvg('<svg viewBox="0 0 1 1"><g/></svg>', 10, 20)).toBe(
      '<svg width="10" height="20" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><g/></svg>',
    );
  });

  it("leaves nested svg elements alone", () => {
    const out = sizedSvg(
      '<svg xmlns="http://www.w3.org/2000/svg"><svg width="5" height="5"/></svg>',
      9,
      9,
    );
    expect(out).toContain('<svg width="5" height="5"/>');
  });
});

describe("svgUrl", () => {
  it("returns a data: URL that the screen's CSP allows for images", () => {
    expect(
      svgUrl('<svg viewBox="0 0 1 1"><text>図</text></svg>', 10, 20),
    ).toMatch(/^data:image\/svg\+xml;/u);
  });
});
