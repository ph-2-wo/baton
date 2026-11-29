import { z } from "zod";
import { parseExternalImageUrl } from "../image";
import { TONES } from "../tone";
import type { ImageRef } from "./card";
import {
  anyValue,
  cardDiff,
  cardFile,
  cardText,
  cardTitle,
  textCardBody,
} from "./card-fields";
import {
  CARD_PARTS,
  IMAGE_ID_PATTERN,
  IMAGE_LIMITS,
  IMAGE_RELAY_LIMITS,
  MAP_LIMITS,
  MAP_MODES,
  MAP_TRAVEL_MODES,
  QUANTITY_LIMITS,
  QUANTITY_VIEWS,
} from "./limits";
import { firstOf, shortLine, strict, unknownField } from "./validation";

const PART_MOVED = new Map([
  ["title", "title is not accepted on a part; put it in the card's title"],
]);
const unknownPartField = {
  error: (iss: z.core.$ZodRawIssue) =>
    iss.code === "unrecognized_keys"
      ? (PART_MOVED.get(firstOf(iss.keys)) ?? unknownField(firstOf(iss.keys)))
      : undefined,
};

const IMAGE_PATH_ADVICE =
  "images[].path is not accepted; upload the image (the image_upload_create tool gives the upload URL) and send the returned image_id";
const IMAGE_URL_ADVICE =
  "images[].url is not accepted; to show an image on the web, send its address as source_url";

const IMAGE_FIELD_ADVICE = new Map([
  ["path", IMAGE_PATH_ADVICE],
  ["url", IMAGE_URL_ADVICE],
]);

const IMAGE_ID_MESSAGE = "{field} must be an image_id returned by the upload";
const SOURCE_URL_MESSAGE = `{field} must be an https URL of at most ${IMAGE_RELAY_LIMITS.urlMax} characters whose host is a host name, not an IP address, with no port and no login`;
const IMAGE_SOURCE_MESSAGE =
  "{field} must have exactly one of image_id (an uploaded image) and source_url (an image on the web)";

const imageRefSchema = strict(
  {
    image_id: z
      .string({ error: IMAGE_ID_MESSAGE })
      .regex(IMAGE_ID_PATTERN, { error: IMAGE_ID_MESSAGE })
      .optional(),
    source_url: z
      .string({ error: SOURCE_URL_MESSAGE })
      .refine((u) => parseExternalImageUrl(u) !== undefined, {
        error: SOURCE_URL_MESSAGE,
      })
      .optional(),
    caption: cardTitle,
  },
  "{field} must be an object",
  (key) => IMAGE_FIELD_ADVICE.get(key) ?? unknownField(key),
).transform((v, ctx): ImageRef => {
  const { image_id, source_url, caption } = v;
  if (image_id !== undefined && source_url === undefined) {
    return { image_id, caption };
  }
  if (image_id === undefined && source_url !== undefined) {
    return { source_url, caption };
  }
  ctx.issues.push({
    code: "custom",
    message: IMAGE_SOURCE_MESSAGE,
    input: v,
  });
  return z.NEVER;
});

const IMAGES_COUNT = `{field} must have 1 to ${IMAGE_LIMITS.perPart} images; split them into several image parts`;
const imagesSchema = z
  .array(z.unknown(), { error: IMAGES_COUNT })
  .min(1, { error: IMAGES_COUNT })
  .max(IMAGE_LIMITS.perPart, { error: IMAGES_COUNT })
  .pipe(z.array(imageRefSchema));

const quantityLabel = shortLine(
  QUANTITY_LIMITS.labelMax,
  `{field} must be a single line of at most ${QUANTITY_LIMITS.labelMax} characters`,
);
const quantityValue = z
  .number({ error: "{field} must be a number" })
  .min(0, { error: "{field} must be 0 or more; the bars start at 0" });

const quantityItemSchema = strict(
  {
    label: quantityLabel,
    value: quantityValue,
    tone: z
      .enum(TONES, { error: `{field} must be one of ${TONES.join(", ")}` })
      .optional(),
  },
  "{field} must be an object",
);

const quantityMarkSchema = strict(
  { label: quantityLabel, value: quantityValue },
  "{field} must be an object",
);

const QUANTITY_ITEMS_COUNT = `{field} must have 1 to ${QUANTITY_LIMITS.items} items; split them into several quantity parts`;
const QUANTITY_MARKS_COUNT = `{field} must have 1 to ${QUANTITY_LIMITS.marks} marks; omit it when there is none`;
const quantityItemsSchema = z
  .array(z.unknown(), { error: QUANTITY_ITEMS_COUNT })
  .min(1, { error: QUANTITY_ITEMS_COUNT })
  .max(QUANTITY_LIMITS.items, { error: QUANTITY_ITEMS_COUNT })
  .pipe(z.array(quantityItemSchema));
const quantityMarksSchema = z
  .array(z.unknown(), { error: QUANTITY_MARKS_COUNT })
  .min(1, { error: QUANTITY_MARKS_COUNT })
  .max(QUANTITY_LIMITS.marks, { error: QUANTITY_MARKS_COUNT })
  .pipe(z.array(quantityMarkSchema));

const mapText = shortLine(
  MAP_LIMITS.textMax,
  `{field} must be a single line of at most ${MAP_LIMITS.textMax} characters`,
);

const mapSchema = z.discriminatedUnion(
  "mode",
  [
    z.strictObject(
      { part: z.literal("map"), mode: z.literal("place"), q: mapText },
      unknownPartField,
    ),
    z.strictObject(
      {
        part: z.literal("map"),
        mode: z.literal("directions"),
        origin: mapText,
        destination: mapText,
        travelmode: z
          .enum(MAP_TRAVEL_MODES, {
            error: `{field} must be one of ${MAP_TRAVEL_MODES.join(", ")}`,
          })
          .optional(),
      },
      unknownPartField,
    ),
  ],
  { error: `{field} must be one of ${MAP_MODES.join(", ")}` },
);

export const partSchema = z
  .looseObject(
    {
      part: z.enum(CARD_PARTS, {
        error: `{field} must be one of ${CARD_PARTS.join(", ")}`,
      }),
    },
    { error: "{field} must be an object" },
  )
  .pipe(
    z.discriminatedUnion("part", [
      z.strictObject(
        { part: z.literal("text"), body: anyValue },
        unknownPartField,
      ),
      z.strictObject(
        { part: z.literal("diff"), file: anyValue, diff: anyValue },
        unknownPartField,
      ),
      z.strictObject(
        { part: z.literal("mermaid"), body: anyValue },
        unknownPartField,
      ),
      z.strictObject(
        { part: z.literal("image"), images: anyValue },
        unknownPartField,
      ),
      z.strictObject(
        {
          part: z.literal("quantity"),
          view: anyValue,
          unit: anyValue,
          items: anyValue,
          marks: anyValue,
        },
        unknownPartField,
      ),
      z.strictObject(
        {
          part: z.literal("map"),
          mode: anyValue,
          q: anyValue,
          origin: anyValue,
          destination: anyValue,
          travelmode: anyValue,
        },
        unknownPartField,
      ),
    ]),
  )
  .pipe(
    z.discriminatedUnion("part", [
      z.object({ part: z.literal("text"), body: textCardBody }),
      z.object({ part: z.literal("diff"), file: cardFile, diff: cardDiff }),
      z.object({ part: z.literal("mermaid"), body: cardText }),
      z.object({ part: z.literal("image"), images: imagesSchema }),
      z.object({
        part: z.literal("quantity"),
        view: z.enum(QUANTITY_VIEWS, {
          error: `{field} must be one of ${QUANTITY_VIEWS.join(", ")}`,
        }),
        unit: shortLine(
          QUANTITY_LIMITS.unitMax,
          `{field} must be a single line of at most ${QUANTITY_LIMITS.unitMax} characters; omit it when there is none`,
        ).optional(),
        items: quantityItemsSchema,
        marks: quantityMarksSchema.optional(),
      }),
      mapSchema,
    ]),
  );
