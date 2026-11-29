// ツールの入力の JSON Schema（apps/api/src/mcp/tools.ts）と shared/model の Zod のスキーマは別々に書く。
// 片方だけ直すと、ここで落ちる。
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { TOOLS } from "../apps/api/src/mcp/tools";
import { IMAGE_BYTES, action } from "./helpers";
import { ME, client } from "./mcp-client";
import { UPLOADED_IMAGE, type Case } from "./mcp-schema-cases-base";
import { SCHEMA_AND_VALIDATOR } from "./mcp-schema-cases";
import { VALIDATOR_ONLY } from "./mcp-schema-cases-validator-only";

const schemaOf = (tool: string) => {
  const t = TOOLS.find((x) => x.name === tool);
  if (t === undefined) {
    throw new Error(`no tool ${tool}`);
  }
  return z.fromJSONSchema(t.inputSchema as z.core.JSONSchema.JSONSchema);
};

// 入力が指す Action・依頼・画像を先に作るのは、入力の形が誤っているときだけ invalid_value が返るようにするため。
async function validatorAccepts(tool: string, input: unknown) {
  const { t, call, turn } = client();
  await turn();
  await call("action_create", action("seed"));
  await call("request_create", { title: "seed" });
  const up = await t.upload(IMAGE_BYTES.png, "image/png", ME);
  const real = JSON.stringify(input).replaceAll(UPLOADED_IMAGE, up.image_id);
  const r = await call(tool, JSON.parse(real));
  return !(r.isError && r.text.startsWith("invalid_value"));
}

// eslint-disable-next-line unicorn/prefer-structured-clone -- 送る形は JSON にして undefined の項目を落とす（structuredClone は undefined の項目を残すため）。
const sent = (input: unknown): unknown => JSON.parse(JSON.stringify(input));

describe("the tool input JSON Schema and the validators", () => {
  it.each(SCHEMA_AND_VALIDATOR)("agree on $tool: $name", async (c: Case) => {
    expect({
      schema: schemaOf(c.tool).safeParse(sent(c.input)).success,
      validator: await validatorAccepts(c.tool, c.input),
    }).toEqual({ schema: c.valid, validator: c.valid });
  });

  it.each(VALIDATOR_ONLY)(
    "the validators alone refuse $tool: $name",
    async (c: Case) => {
      expect(await validatorAccepts(c.tool, c.input)).toBe(false);
    },
  );
});

function schemaPaths(schema: unknown, prefix = ""): string[] {
  if (typeof schema !== "object" || schema === null) {
    return [];
  }
  const s = schema as {
    properties?: Record<string, unknown>;
    items?: unknown;
    oneOf?: unknown[];
  };
  const own = Object.entries(s.properties ?? {}).flatMap(([k, v]) => [
    `${prefix}${k}`,
    ...schemaPaths(v, `${prefix}${k}.`),
  ]);
  return [
    ...own,
    ...schemaPaths(s.items, prefix),
    ...(s.oneOf ?? []).flatMap((o) => schemaPaths(o, prefix)),
  ];
}

function payloadPaths(value: unknown, prefix = ""): string[] {
  if (Array.isArray(value)) {
    return value.flatMap((v) => payloadPaths(v, prefix));
  }
  if (typeof value !== "object" || value === null) {
    return [];
  }
  return Object.entries(value).flatMap(([k, v]) => [
    `${prefix}${k}`,
    ...payloadPaths(v, `${prefix}${k}.`),
  ]);
}

describe("every property the tool input JSON Schema names", () => {
  it.each(TOOLS.map((t) => t.name))(
    "is used by an input of %s that the validators accept",
    (tool) => {
      const used = new Set(
        SCHEMA_AND_VALIDATOR.filter((c) => c.tool === tool && c.valid).flatMap(
          (c) => payloadPaths(sent(c.input)),
        ),
      );
      const named = schemaPaths(
        TOOLS.find((t) => t.name === tool)?.inputSchema,
      );
      // named が空だと次の expect が何も確かめずに通るので、空でないことを先に確かめる。
      expect(named.length > 0).toBe(true);
      expect(named.filter((p) => !used.has(p))).toEqual([]);
    },
  );
});
