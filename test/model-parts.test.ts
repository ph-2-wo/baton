// 入力と結果を表で並べるのが自然なので、パーサーを単位にする。
import { describe, expect, it } from "vitest";
import { MAP_LIMITS, QUANTITY_LIMITS } from "../shared/model/limits";
import { parsedBase, field, withCards } from "./model-fixtures";

describe("parseRegisterRequest", () => {
  describe("cards", () => {
    describe("quantity", () => {
      const q = (extra: Record<string, unknown> = {}) => ({
        part: "quantity",
        view: "bars",
        items: [{ label: "p50", value: 241 }],
        ...extra,
      });
      const parts = (...p: unknown[]) => withCards([{ key: "len", parts: p }]);
      const item = (extra: Record<string, unknown>) =>
        parts(q({ items: [{ label: "a", value: 1, ...extra }] }));

      it("accepts bars of items with a tone, a unit and marks, and keeps them as given", () => {
        const part = {
          part: "quantity",
          view: "bars",
          unit: "字",
          items: [
            { label: "p50", value: 241 },
            { label: "最大", value: 1269.5, tone: "key" },
            { label: "空", value: 0, tone: "unknown" },
          ],
          marks: [{ label: "例のカード", value: 691 }],
        };
        expect(parts(part)).toEqual({
          ok: true,
          value: {
            ...parsedBase,
            cards: [{ key: "len", parts: [part] }],
          },
        });
        for (const tone of ["problem", "key", "ok", "unknown"]) {
          expect(field(item({ tone }))).toBe("ok");
        }
      });

      it("rejects a value that is not a number of 0 or more, naming the item", () => {
        expect(field(item({ value: "241" }))).toBe(
          "cards[0].parts[0].items[0].value",
        );
        expect(field(item({ value: null }))).toBe(
          "cards[0].parts[0].items[0].value",
        );
        expect(field(item({ value: -1 }))).toBe(
          "cards[0].parts[0].items[0].value",
        );
        expect(field(parts(q({ marks: [{ label: "m", value: "x" }] })))).toBe(
          "cards[0].parts[0].marks[0].value",
        );
      });

      it("rejects an unknown tone, view or field (an icon too), and a malformed label or unit", () => {
        expect(field(item({ tone: "red" }))).toBe(
          "cards[0].parts[0].items[0].tone",
        );
        expect(field(item({ color: "red" }))).toBe(
          "cards[0].parts[0].items[0].color",
        );
        expect(field(item({ icon: "star" }))).toBe(
          "cards[0].parts[0].items[0].icon",
        );
        expect(field(item({ label: "" }))).toBe(
          "cards[0].parts[0].items[0].label",
        );
        expect(field(item({ label: "a\nb" }))).toBe(
          "cards[0].parts[0].items[0].label",
        );
        expect(
          field(item({ label: "あ".repeat(QUANTITY_LIMITS.labelMax + 1) })),
        ).toBe("cards[0].parts[0].items[0].label");
        expect(field(parts(q({ view: "pie" })))).toBe("cards[0].parts[0].view");
        expect(field(parts(q({ view: undefined })))).toBe(
          "cards[0].parts[0].view",
        );
        expect(field(parts(q({ unit: "" })))).toBe("cards[0].parts[0].unit");
        expect(
          field(parts(q({ unit: "あ".repeat(QUANTITY_LIMITS.unitMax + 1) }))),
        ).toBe("cards[0].parts[0].unit");
        expect(field(parts(q({ title: "t" })))).toBe("cards[0].parts[0].title");
        expect(
          field(parts(q({ marks: [{ label: "m", value: 1, tone: "key" }] }))),
        ).toBe("cards[0].parts[0].marks[0].tone");
        expect(field(withCards([{ key: "len", ...q() }]))).toBe(
          "cards[0].part",
        );
      });

      it("requires 1 to the limit of items, and 1 to the limit of marks when they are given", () => {
        const items = (n: number) =>
          Array.from({ length: n }, (_, i) => ({ label: `k${i}`, value: i }));
        const marks = (n: number) =>
          Array.from({ length: n }, (_, i) => ({ label: `m${i}`, value: i }));
        expect(field(parts(q({ items: [] })))).toBe("cards[0].parts[0].items");
        expect(field(parts(q({ items: undefined })))).toBe(
          "cards[0].parts[0].items",
        );
        expect(field(parts(q({ items: items(QUANTITY_LIMITS.items) })))).toBe(
          "ok",
        );
        expect(
          field(parts(q({ items: items(QUANTITY_LIMITS.items + 1) }))),
        ).toBe("cards[0].parts[0].items");
        expect(field(parts(q({ marks: [] })))).toBe("cards[0].parts[0].marks");
        expect(field(parts(q({ marks: marks(QUANTITY_LIMITS.marks) })))).toBe(
          "ok",
        );
        expect(
          field(parts(q({ marks: marks(QUANTITY_LIMITS.marks + 1) }))),
        ).toBe("cards[0].parts[0].marks");
      });
    });

    describe("map", () => {
      const place = { part: "map", mode: "place", q: "東京タワー" };
      const route = {
        part: "map",
        mode: "directions",
        origin: "渋谷駅",
        destination: "東京タワー",
        travelmode: "transit",
      };
      const parts = (...p: unknown[]) => withCards([{ key: "go", parts: p }]);

      it("accepts a place and directions with or without a travel mode, and keeps them as given", () => {
        for (const part of [
          place,
          route,
          { ...route, travelmode: undefined },
          { part: "map", mode: "directions", origin: "A", destination: "B" },
        ]) {
          // eslint-disable-next-line unicorn/prefer-structured-clone -- 複製ではなく JSON に通した形が要る（structuredClone は undefined の項目を残すため）。
          const sent = JSON.parse(JSON.stringify(part));
          expect(parts(part)).toEqual({
            ok: true,
            value: {
              ...parsedBase,
              cards: [{ key: "go", parts: [sent] }],
            },
          });
        }
        for (const travelmode of [
          "walking",
          "driving",
          "transit",
          "bicycling",
        ]) {
          expect(field(parts({ ...route, travelmode }))).toBe("ok");
        }
      });

      it("rejects a mode that is missing or unknown, and a travel mode that is not one of the four", () => {
        expect(field(parts({ ...place, mode: "search" }))).toBe(
          "cards[0].parts[0].mode",
        );
        expect(field(parts({ ...place, mode: undefined }))).toBe(
          "cards[0].parts[0].mode",
        );
        expect(field(parts({ ...route, travelmode: "flying" }))).toBe(
          "cards[0].parts[0].travelmode",
        );
      });

      it("rejects a text that is missing, empty, over several lines or too long, naming the field", () => {
        expect(field(parts({ ...place, q: undefined }))).toBe(
          "cards[0].parts[0].q",
        );
        expect(field(parts({ ...place, q: "" }))).toBe("cards[0].parts[0].q");
        expect(field(parts({ ...place, q: "a\nb" }))).toBe(
          "cards[0].parts[0].q",
        );
        expect(
          field(parts({ ...place, q: "あ".repeat(MAP_LIMITS.textMax) })),
        ).toBe("ok");
        expect(
          field(parts({ ...place, q: "あ".repeat(MAP_LIMITS.textMax + 1) })),
        ).toBe("cards[0].parts[0].q");
        expect(field(parts({ ...route, origin: undefined }))).toBe(
          "cards[0].parts[0].origin",
        );
        expect(
          field(
            parts({
              ...route,
              destination: "あ".repeat(MAP_LIMITS.textMax + 1),
            }),
          ),
        ).toBe("cards[0].parts[0].destination");
      });

      it("rejects a field the mode does not have, an unknown field (a key too), and the old form", () => {
        expect(field(parts({ ...place, origin: "A" }))).toBe(
          "cards[0].parts[0].origin",
        );
        expect(field(parts({ ...route, q: "x" }))).toBe("cards[0].parts[0].q");
        expect(field(parts({ ...place, key: "AIza" }))).toBe(
          "cards[0].parts[0].key",
        );
        expect(field(parts({ ...place, title: "t" }))).toBe(
          "cards[0].parts[0].title",
        );
        expect(field(withCards([{ key: "go", ...place }]))).toBe(
          "cards[0].part",
        );
      });
    });
  });
});
