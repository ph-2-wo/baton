import { assert, describe, expect, it } from "vitest";
import {
  appleMapsUrl,
  embedSrc,
  googleMapsUrl,
  mapName,
  type MapPart,
} from "../apps/ui/client/src/mapUrls";

const place: MapPart = { part: "map", mode: "place", q: "東京タワー & 芝公園" };
const route: MapPart = {
  part: "map",
  mode: "directions",
  origin: "渋谷駅",
  destination: "東京タワー",
  travelmode: "bicycling",
};
const routeAnyMode: MapPart = {
  part: "map",
  mode: "directions",
  origin: "A",
  destination: "B",
};
const srcOf = (part: MapPart) => {
  const src = embedSrc(part, "KEY");
  assert.isNotNull(src);
  return src;
};

describe("embedSrc", () => {
  it("builds a Maps Embed API URL for a place, escaping the text", () => {
    expect(embedSrc(place, "KEY")).toBe(
      "https://www.google.com/maps/embed/v1/place?key=KEY&q=%E6%9D%B1%E4%BA%AC%E3%82%BF%E3%83%AF%E3%83%BC%20%26%20%E8%8A%9D%E5%85%AC%E5%9C%92",
    );
  });

  it("builds a directions URL that names the travel mode as mode, and leaves it out when there is none", () => {
    const url = new URL(srcOf(route));
    expect(url.origin + url.pathname).toBe(
      "https://www.google.com/maps/embed/v1/directions",
    );
    expect(Object.fromEntries(url.searchParams)).toEqual({
      key: "KEY",
      origin: "渋谷駅",
      destination: "東京タワー",
      mode: "bicycling",
    });
    expect(
      Object.fromEntries(new URL(srcOf(routeAnyMode)).searchParams),
    ).toEqual({ key: "KEY", origin: "A", destination: "B" });
  });

  it("gives null when there is no key, so the screen shows the links only", () => {
    for (const key of [undefined, null, ""]) {
      expect(embedSrc(place, key)).toBeNull();
    }
  });
});

describe("googleMapsUrl", () => {
  it("opens a search for a place", () => {
    expect(googleMapsUrl({ part: "map", mode: "place", q: "a b" })).toBe(
      "https://www.google.com/maps/search/?api=1&query=a%20b",
    );
  });

  it("opens directions with travelmode, and leaves it out when there is none", () => {
    const url = new URL(googleMapsUrl(route));
    expect(url.origin + url.pathname).toBe("https://www.google.com/maps/dir/");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      api: "1",
      origin: "渋谷駅",
      destination: "東京タワー",
      travelmode: "bicycling",
    });
    expect(
      Object.fromEntries(new URL(googleMapsUrl(routeAnyMode)).searchParams),
    ).toEqual({ api: "1", origin: "A", destination: "B" });
  });
});

describe("appleMapsUrl", () => {
  it("opens a search for a place", () => {
    expect(appleMapsUrl({ part: "map", mode: "place", q: "a b" })).toBe(
      "https://maps.apple.com/search?query=a%20b",
    );
  });

  it("opens directions with source, destination and mode, calling bicycling cycling", () => {
    const url = new URL(appleMapsUrl(route));
    expect(url.origin + url.pathname).toBe("https://maps.apple.com/directions");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      source: "渋谷駅",
      destination: "東京タワー",
      mode: "cycling",
    });
    expect(
      Object.fromEntries(new URL(appleMapsUrl(routeAnyMode)).searchParams),
    ).toEqual({ source: "A", destination: "B" });
  });

  it("keeps the other travel modes as they are", () => {
    for (const travelmode of ["walking", "driving", "transit"] as const) {
      expect(
        new URL(appleMapsUrl({ ...route, travelmode })).searchParams.get(
          "mode",
        ),
      ).toBe(travelmode);
    }
  });
});

describe("escaping", () => {
  const tricky = "a&b#c?d+e 渋";
  const placeT: MapPart = { part: "map", mode: "place", q: tricky };
  const routeT: MapPart = {
    part: "map",
    mode: "directions",
    origin: tricky,
    destination: tricky,
  };
  it("keeps the text of a place", () => {
    expect(new URL(srcOf(placeT)).searchParams.get("q")).toBe(tricky);
    expect(new URL(googleMapsUrl(placeT)).searchParams.get("query")).toBe(
      tricky,
    );
    expect(new URL(appleMapsUrl(placeT)).searchParams.get("query")).toBe(
      tricky,
    );
  });
  it("keeps both ends of directions", () => {
    for (const url of [srcOf(routeT), googleMapsUrl(routeT)]) {
      const q = new URL(url).searchParams;
      expect([q.get("origin"), q.get("destination")]).toEqual([tricky, tricky]);
    }
    const a = new URL(appleMapsUrl(routeT)).searchParams;
    expect([a.get("source"), a.get("destination")]).toEqual([tricky, tricky]);
  });
});

describe("mapName", () => {
  it("names a place by its text and directions by both ends", () => {
    expect(mapName(place)).toBe("東京タワー & 芝公園");
    expect(mapName(route)).toBe("渋谷駅から東京タワー");
  });
});
