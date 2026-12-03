import { z } from "zod";
import { FILE_OPEN_WAYS } from "../file-path";
import type { FileOpeningRequest } from "./requests";
import { NOT_OBJECT, strict, text } from "./validation";

export const fileOpeningRequestSchema: z.ZodType<FileOpeningRequest> = strict(
  {
    path: text("path must be a non-empty string"),
    how: z.enum(FILE_OPEN_WAYS, {
      error: `how must be one of ${FILE_OPEN_WAYS.join(", ")}`,
    }),
  },
  NOT_OBJECT,
);
