import PhotoSwipe from "photoswipe";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ZoomOpen } from "./Mermaid";

const newGallery = (...[items, index]: Parameters<ZoomOpen>) =>
  new PhotoSwipe({
    dataSource: items.map(({ src, alt, width, height, figure }) => ({
      src,
      alt,
      width,
      height,
      figure,
    })),
    index,
    bgOpacity: 1,
  });

export function useZoomViewer(key: string | undefined) {
  const [zoom, setZoom] = useState(false);
  const galleryRef = useRef<PhotoSwipe | null>(null);
  const openZoom = useCallback<ZoomOpen>((items, index) => {
    if (galleryRef.current) {
      return;
    }
    const pswp = newGallery(items, index);
    const finish = () => {
      if (galleryRef.current === pswp) {
        galleryRef.current = null;
      }
      setZoom(false);
    };
    galleryRef.current = pswp;
    pswp.on("destroy", finish);
    pswp.on("contentAppend", ({ content }) => {
      if (content.data.figure) {
        content.element?.classList.add("pswp__img--figure");
      }
    });
    setZoom(true);
    try {
      pswp.init();
    } catch (e) {
      console.error("photoswipe", e);
      finish();
    }
  }, []);
  useEffect(() => () => galleryRef.current?.destroy(), [key]);
  return { zoom, openZoom };
}
