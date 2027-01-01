import { useContext, useState, type SyntheticEvent } from "react";
import { useParams } from "react-router";
import { itemAt } from "../../../../shared/diff";
import type { ImageRef } from "../../../../shared/model/card";
import { imageUrl as urlOf } from "./api";
import { fillColumns } from "./columns";
import { ZoomContext, type ZoomItem } from "./Mermaid";
import { LANG, useText } from "./text";
import { ZoomHint } from "./ZoomHint";

function useImageUrl() {
  const { sessionId = "" } = useParams();
  return (im: ImageRef) =>
    im.image_id === undefined ? im.source_url : urlOf(sessionId, im.image_id);
}
// 押した画像が読めていれば、遅い画像のために全画面を開くのを遅らせないよう、他の画像は短く待つ。
const OTHERS_WAIT_MS = 1500;
const OWN_WAIT_MS = 10_000;

function measure(
  src: string,
  limitMs: number,
): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    const img = new Image();
    const timer = setTimeout(() => {
      resolve(null);
    }, limitMs);
    const done = (size: { width: number; height: number } | null) => {
      clearTimeout(timer);
      resolve(size);
    };
    img.addEventListener("load", () => {
      done(
        img.naturalWidth
          ? { width: img.naturalWidth, height: img.naturalHeight }
          : null,
      );
    });
    img.addEventListener("error", () => {
      done(null);
    });
    img.src = src;
  });
}

// 列の振り分けは縦横比で決まるので、読み込んだ画像の縦横比で組み直す。
function useRatios() {
  const [ratios, setRatios] = useState<Record<string, number>>({});
  const loaded = (src: string) => (e: SyntheticEvent<HTMLImageElement>) => {
    const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
    if (!w) {
      return;
    }
    setRatios((r) => (r[src] === h / w ? r : { ...r, [src]: h / w }));
  };
  return { ratios, loaded };
}

export function Images({ images }: { images: ImageRef[] }) {
  const t = useText();
  const zoom = useContext(ZoomContext);
  const imageUrl = useImageUrl();
  const { ratios, loaded } = useRatios();
  // まだ読み込んでいない画像（loading="lazy"）は大きさが分からないので、全画面に渡す前に測る。
  const open = async (i: number) => {
    const sizes = await Promise.all(
      images.map((im, j) =>
        measure(imageUrl(im), j === i ? OWN_WAIT_MS : OTHERS_WAIT_MS),
      ),
    );
    if (!sizes[i]) {
      return;
    }
    const items: ZoomItem[] = [];
    let index = 0;
    for (const [j, im] of images.entries()) {
      const size = sizes[j];
      if (!size) {
        continue;
      }
      if (j === i) {
        index = items.length;
      }
      items.push({
        src: imageUrl(im),
        alt: im.caption ?? t("images.alt", { n: j + 1 }),
        ...size,
      });
    }
    zoom(items, index);
  };
  const figure = (i: number) => {
    const im = itemAt(images, i);
    return (
      <figure
        key={i}
        data-own-press
        onClick={() => {
          void open(i);
        }}
      >
        <img
          src={imageUrl(im)}
          alt={im.caption ?? t("images.alt", { n: i + 1 })}
          lang={im.caption === undefined ? LANG : undefined}
          loading="lazy"
          draggable={false}
          onLoad={loaded(imageUrl(im))}
        />
        <div className="imfoot">
          {im.caption !== undefined && <figcaption>{im.caption}</figcaption>}
          <ZoomHint label={t("images.zoom")} />
        </div>
      </figure>
    );
  };
  if (images.length === 1) {
    return <div className="imgs one">{figure(0)}</div>;
  }
  const cols = fillColumns(images.map((im) => ratios[imageUrl(im)] ?? 1));
  return (
    <div className="imgs">
      {cols.map((items, c) => (
        // eslint-disable-next-line @eslint-react/no-array-index-key -- 2つの列の左・右は位置で決まり、増えも減りもしない。
        <div key={c} className="col">
          {items.map(figure)}
        </div>
      ))}
    </div>
  );
}
