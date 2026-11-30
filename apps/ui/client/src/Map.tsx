import { ExternalLink } from "lucide-react";
import {
  appleMapsUrl,
  embedSrc,
  googleMapsUrl,
  mapName,
  type MapPart,
} from "./mapUrls";
import { LANG, useText } from "./text";

const embedKey = () =>
  document
    .querySelector('meta[name="maps-embed-key"]')
    ?.getAttribute("content")
    ?.trim() ?? null;

function MapLink({ href, name }: { href: string; name: string }) {
  const t = useText();
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={t("map.openWith", { name })}
    >
      {name}
      <ExternalLink strokeWidth={1.8} aria-hidden="true" />
    </a>
  );
}

export function MapView({ p }: { p: MapPart }) {
  const t = useText();
  const src = embedSrc(p, embedKey());
  return (
    <div className="mapp">
      {src !== null && (
        // eslint-disable-next-line @eslint-react/dom-no-missing-iframe-sandbox -- Google の Maps Embed API の iframe で、CSP の frame-src で https://www.google.com だけを許している（apps/ui/src/headers.ts）。
        <iframe
          className="mapf"
          title={mapName(p)}
          src={src}
          referrerPolicy="strict-origin-when-cross-origin"
          loading="lazy"
          allowFullScreen
        />
      )}
      <div className="mapl" lang={LANG}>
        <MapLink href={googleMapsUrl(p)} name={t("map.google")} />
        <MapLink href={appleMapsUrl(p)} name={t("map.apple")} />
      </div>
    </div>
  );
}
