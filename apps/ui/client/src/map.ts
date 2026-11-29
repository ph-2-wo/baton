// URL の形の出典: https://developers.google.com/maps/documentation/embed/embedding-map
//       https://developers.google.com/maps/documentation/urls/get-started
//       https://developer.apple.com/documentation/mapkit/unified-map-urls
import type { Part } from "../../../../shared/model/card";
import type { MapTravelMode } from "../../../../shared/model/limits";
import { text } from "./text";

export type MapPart = Extract<Part, { part: "map" }>;

// 空白は %20 にする（Embed API・Maps URLs・Apple のどれも受ける）。
const query = (pairs: [string, string | undefined][]) =>
  pairs
    .filter((p): p is [string, string] => p[1] !== undefined)
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join("&");

// Apple の mode は bicycling を cycling と呼ぶ。
// 他の 3 つは Google と同じ。
const APPLE_MODE: Record<MapTravelMode, string> = {
  walking: "walking",
  driving: "driving",
  transit: "transit",
  bicycling: "cycling",
};

// Embed API の directions では、行き方の手段の引数名は travelmode ではなく mode。
export function embedSrc(
  p: MapPart,
  key: string | null | undefined,
): string | null {
  if (!key) {
    return null;
  }
  const base = `https://www.google.com/maps/embed/v1/${p.mode}?`;
  if (p.mode === "place") {
    return (
      base +
      query([
        ["key", key],
        ["q", p.q],
      ])
    );
  }
  return (
    base +
    query([
      ["key", key],
      ["origin", p.origin],
      ["destination", p.destination],
      ["mode", p.travelmode],
    ])
  );
}

export function googleMapsUrl(p: MapPart): string {
  if (p.mode === "place") {
    return `https://www.google.com/maps/search/?${query([
      ["api", "1"],
      ["query", p.q],
    ])}`;
  }
  return `https://www.google.com/maps/dir/?${query([
    ["api", "1"],
    ["origin", p.origin],
    ["destination", p.destination],
    ["travelmode", p.travelmode],
  ])}`;
}

// place は、店名も受けるよう、/place でなく、POI も住所も受ける /search の query で探す。
export function appleMapsUrl(p: MapPart): string {
  if (p.mode === "place") {
    return `https://maps.apple.com/search?${query([["query", p.q]])}`;
  }
  return `https://maps.apple.com/directions?${query([
    ["source", p.origin],
    ["destination", p.destination],
    ["mode", p.travelmode && APPLE_MODE[p.travelmode]],
  ])}`;
}

export const mapName = (p: MapPart) =>
  p.mode === "place"
    ? p.q
    : text("map.route", { origin: p.origin, destination: p.destination });
