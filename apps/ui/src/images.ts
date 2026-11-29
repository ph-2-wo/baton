import { imageKey } from "../../../shared/image";
import { IMAGE_ID_PATTERN } from "../../../shared/model/limits";
import { decodeSegment } from "../../../shared/model/parse";
import type { UiApp, UiContext } from "./bindings";
import { IMAGE_CACHE, RELAY_CACHE } from "./headers";
import { renderMessage } from "./message";
import { text } from "./text";
import { html } from "./page";
import { RELAY_PATH, importRelayKey, readRelayPath } from "./relay";
import { fetchExternalImage, type Outbound } from "./relay-fetch";

async function findImage(c: UiContext) {
  const [, , rawSession = "", id = ""] = new URL(c.req.url).pathname.split(
    "/",
    4,
  );
  const sessionId = decodeSegment(rawSession);
  if (sessionId === undefined || !IMAGE_ID_PATTERN.test(id)) {
    return null;
  }
  return c.env.MEDIA.get(imageKey(sessionId, id));
}

export function registerImages(app: UiApp) {
  app.all("/images/:session_id/:image_id", async (c) => {
    if (c.req.method !== "GET") {
      return html(c, 405, renderMessage(text("serverPage.viewOnly")), {
        allow: "GET",
      });
    }
    const image = await findImage(c);
    if (image === null) {
      return html(c, 404, renderMessage(text("serverPage.imageNotFound")));
    }
    return new Response(image.body, {
      headers: {
        "content-type": image.contentType,
        "cache-control": IMAGE_CACHE,
      },
    });
  });
}

export function registerImageRelay(app: UiApp, outbound: Outbound) {
  app.all(RELAY_PATH, async (c) => {
    if (c.req.method !== "GET") {
      return html(c, 405, renderMessage(text("serverPage.viewOnly")), {
        allow: "GET",
      });
    }
    const key = await importRelayKey(c.env.IMAGE_RELAY_KEY);
    const url = await readRelayPath(
      key,
      c.req.param("signature"),
      c.req.param("encoded"),
    );
    const image =
      url === undefined ? undefined : await fetchExternalImage(url, outbound);
    if (image === undefined) {
      return html(c, 404, renderMessage(text("serverPage.imageNotFound")));
    }
    return new Response(image.bytes, {
      headers: { "content-type": image.type, "cache-control": RELAY_CACHE },
    });
  });
}
