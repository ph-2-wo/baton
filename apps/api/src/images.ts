import { imageIds, type CardInput } from "../../../shared/model/card";
import { invalid } from "../../../shared/http";
import { imageKey, type ImageBucket } from "../../../shared/image";

// source_url は、apps/api が fetch しないので見ない。
export async function checkImages(
  bucket: ImageBucket,
  sessionId: string,
  cards: CardInput[],
): Promise<void> {
  const refs = cards.flatMap((c, i) =>
    c.parts.flatMap((p, j) =>
      p.part === "image"
        ? p.images.flatMap((im, k) =>
            im.image_id === undefined
              ? []
              : [
                  {
                    id: im.image_id,
                    field: `cards[${i}].parts[${j}].images[${k}].image_id`,
                  },
                ],
          )
        : [],
    ),
  );
  if (refs.length === 0) {
    return;
  }
  const ids = [...new Set(cards.flatMap(imageIds))];
  const found = await Promise.all(
    ids.map(
      async (id) => [id, await bucket.has(imageKey(sessionId, id))] as const,
    ),
  );
  const exists = new Map(found);
  const missing = refs.find((r) => !exists.get(r.id));
  if (missing) {
    throw invalid({
      field: missing.field,
      message: `${missing.field} is not an image uploaded in this session; get an upload URL with the image_upload_create tool, upload the file, and send the returned image_id`,
    });
  }
}
