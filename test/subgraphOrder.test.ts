import { describe, expect, it } from "vitest";
import { withSubgraphOrder } from "../apps/ui/client/src/subgraphOrder";

const lines = (...ls: string[]) => ls.join("\n");

describe("withSubgraphOrder", () => {
  it("reverses the subgraphs that sit side by side under the same parent", () => {
    const code = lines(
      "flowchart TD",
      "  subgraph X[now]",
      "    A --> B",
      "  end",
      "  subgraph Y[after]",
      "    D --> E",
      "  end",
      "  subgraph Z[later]",
      "    G --> H",
      "  end",
    );
    expect(withSubgraphOrder(code)).toBe(
      lines(
        "flowchart TD",
        "  subgraph Z[later]",
        "    G --> H",
        "  end",
        "  subgraph Y[after]",
        "    D --> E",
        "  end",
        "  subgraph X[now]",
        "    A --> B",
        "  end",
      ),
    );
  });

  it("keeps the lines outside the subgraphs where they are", () => {
    const code = lines(
      "graph TD",
      "  S --> A",
      "  subgraph X",
      "    A",
      "  end",
      "  S --> D",
      "  subgraph Y",
      "    D",
      "  end",
      "  classDef mine fill:#fff",
    );
    expect(withSubgraphOrder(code)).toBe(
      lines(
        "graph TD",
        "  S --> A",
        "  subgraph Y",
        "    D",
        "  end",
        "  S --> D",
        "  subgraph X",
        "    A",
        "  end",
        "  classDef mine fill:#fff",
      ),
    );
  });

  it("reverses the subgraphs inside a subgraph, and keeps each one's own lines in order", () => {
    const code = lines(
      "flowchart TD",
      "  subgraph P",
      "    subgraph X",
      "      A --> B",
      "    end",
      "    subgraph Y",
      "      D --> E",
      "    end",
      "  end",
    );
    expect(withSubgraphOrder(code)).toBe(
      lines(
        "flowchart TD",
        "  subgraph P",
        "    subgraph Y",
        "      D --> E",
        "    end",
        "    subgraph X",
        "      A --> B",
        "    end",
        "  end",
      ),
    );
  });

  it("reverses the subgraphs in a diagram of any direction", () => {
    for (const dir of ["LR", "RL", "BT", "TB"]) {
      const code = lines(
        `flowchart ${dir}`,
        "  subgraph X",
        "    A",
        "  end",
        "  subgraph Y",
        "    D",
        "  end",
      );
      expect(withSubgraphOrder(code)).toBe(
        lines(
          `flowchart ${dir}`,
          "  subgraph Y",
          "    D",
          "  end",
          "  subgraph X",
          "    A",
          "  end",
        ),
      );
    }
  });

  it("reads past frontmatter, comments and blank lines, and keeps them in place", () => {
    const code = lines(
      "---",
      "title: t",
      "---",
      "%% a comment",
      "flowchart TD",
      "",
      "  subgraph X",
      "    A[end] --> B",
      "  end",
      "",
      "  subgraph Y",
      "    D",
      "  end",
    );
    expect(withSubgraphOrder(code)).toBe(
      lines(
        "---",
        "title: t",
        "---",
        "%% a comment",
        "flowchart TD",
        "",
        "  subgraph Y",
        "    D",
        "  end",
        "",
        "  subgraph X",
        "    A[end] --> B",
        "  end",
      ),
    );
  });

  it("leaves a diagram with one subgraph or none as it is", () => {
    for (const code of [
      "flowchart TD\n  A --> B\n  D --> E",
      "flowchart TD\n  subgraph X\n    A --> B\n  end\n  D --> E",
    ]) {
      expect(withSubgraphOrder(code)).toBe(code);
    }
  });

  it("leaves a diagram that is not a flowchart as it is", () => {
    const code = "sequenceDiagram\n  A->>B: hi\n  B-->>A: end";
    expect(withSubgraphOrder(code)).toBe(code);
  });

  it("leaves a diagram whose subgraph and end do not pair up as it is", () => {
    for (const code of [
      "flowchart TD\n  subgraph X\n    A\n  end\n  subgraph Y\n    D",
      "flowchart TD\n  subgraph X\n    A\n  end\n  end\n  subgraph Y\n    D\n  end",
      "flowchart TD\n  subgraph X\n    A\n  end;\n  subgraph Y\n    D\n  end",
      "---\ntitle: t\nflowchart TD\n  subgraph X\n    A\n  end\n  subgraph Y\n    D\n  end",
    ]) {
      expect(withSubgraphOrder(code)).toBe(code);
    }
  });
});
