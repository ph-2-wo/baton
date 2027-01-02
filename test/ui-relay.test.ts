import { afterEach, describe, expect, it, vi } from "vitest";
import {
  IMAGE_LIMITS,
  IMAGE_RELAY_LIMITS,
  RELAY_USER_AGENT,
} from "../shared/model/limits";
import type { Outbound } from "../apps/ui/src/relay-fetch";
import { handleRequest } from "../apps/ui/src/ui";
import {
  IMAGE_BYTES,
  NOW,
  S,
  UI_ORIGIN,
  allow,
  refuse,
  setup,
  type Auth,
} from "./helpers";

const KEY = "relay-test-key";
const SRC = "https://img.example.test/a.png";

function origin(table: Record<string, () => Response>): Outbound {
  return (url, init) => {
    const headers = new Headers(init.headers);
    if (headers.has("cookie") || headers.has("authorization")) {
      return Promise.resolve(new Response("leaked", { status: 500 }));
    }
    const make = table[url];
    return Promise.resolve(
      make === undefined ? new Response("no", { status: 404 }) : make(),
    );
  };
}
const png =
  (type = "image/png") =>
  () =>
    new Response(IMAGE_BYTES.png, { headers: { "content-type": type } });
const redirect =
  (to: string, status = 302) =>
  () =>
    new Response(null, { status, headers: { location: to } });

async function call(
  t: ReturnType<typeof setup>,
  path: string,
  options: {
    key?: string | undefined;
    outbound?: Outbound;
    init?: RequestInit;
    auth?: Auth;
  } = {},
) {
  const { key = KEY, outbound, init, auth = allow } = options;
  const res = await handleRequest(
    new Request(`${UI_ORIGIN}${path}`, init),
    { ...t.env(), IMAGE_RELAY_KEY: key },
    auth,
    () => NOW,
    outbound,
  );
  return res;
}

const imageCard = (url: string, key = "pic") => ({
  key,
  parts: [{ part: "image", images: [{ source_url: url, caption: "外の絵" }] }],
});

interface ShownCard {
  content?: {
    parts: { images?: { source_url?: string; image_id?: string }[] }[];
  };
}

const imagesOf = (cards: ShownCard[] | undefined) =>
  cards?.[0]?.content?.parts[0]?.images ?? [];

async function relayPathOf(url: string, key = KEY): Promise<string> {
  const t = setup();
  await t.turn();
  await t.register("a", { cards: [imageCard(url)] });
  const res = await call(t, `/sessions/${S}/data`, { key });
  const body = (await res.json()) as { actions: { cards: ShownCard[] }[] };
  const shown = imagesOf(body.actions[0]?.cards)[0]?.source_url;
  if (shown === undefined) {
    throw new Error("source_url が画面のデータに無い");
  }
  return shown;
}

function partsOf(path: string) {
  const [signature = "", encoded = ""] = path.split("/").slice(3);
  return { signature, encoded };
}

describe("画面のデータの source_url", () => {
  it("アクションのカードも依頼のカードも、書かれた URL を同じ origin の中継のパスに書き換え、アップロードした画像と caption はそのまま返す", async () => {
    const t = setup();
    await t.turn();
    const { image_id } = await t.upload(IMAGE_BYTES.png, "image/png");
    const cards = [
      {
        key: "pic",
        parts: [
          {
            part: "image",
            images: [{ source_url: SRC, caption: "外の絵" }, { image_id }],
          },
        ],
      },
    ];
    await t.register("a", { cards });
    await t.registerRequest("r", { cards: [imageCard(SRC, "rpic")] });
    const res = await call(t, `/sessions/${S}/data`);
    const text = await res.text();
    expect(text).not.toContain(SRC);
    const body = JSON.parse(text) as {
      actions: { cards: ShownCard[] }[];
      requests: { cards: ShownCard[] }[];
    };
    const [fromAction, uploaded] = imagesOf(body.actions[0]?.cards);
    expect(fromAction).toMatchObject({
      source_url: expect.stringMatching(
        /^\/images\/relay\/[0-9a-f]{64}\/[\w-]+$/u,
      ),
      caption: "外の絵",
    });
    expect(uploaded).toEqual({ image_id });
    expect(imagesOf(body.requests[0]?.cards)[0]?.source_url).toBe(
      fromAction?.source_url,
    );
  });

  it("前のバージョン（earlier-versions）のカードの source_url も、アクションでも依頼でも書き換える", async () => {
    const t = setup();
    await t.turn();
    await t.register("a", { cards: [imageCard(SRC)] });
    await t.register("a", {
      replaces: { seq: 1, reason: "sent_back" },
      cards: [imageCard("https://img.example.test/b.png")],
    });
    await t.registerRequest("r", { cards: [imageCard(SRC)] });
    await t.registerRequest("r", {
      replaces: { seq: 3, reason: "sent_back" },
      cards: [imageCard("https://img.example.test/b.png")],
    });
    for (const [path, seq] of [
      ["actions", 2],
      ["user-requests", 4],
    ] as const) {
      const res = await call(
        t,
        `/sessions/${S}/${path}/${seq}/earlier-versions`,
      );
      const text = await res.text();
      expect(res.status).toBe(200);
      expect(text).not.toContain("img.example.test");
      expect(text.match(/\/images\/relay\//gu)).toHaveLength(1);
    }
  });

  it("API が返す、エージェントの読み取りのカードは、書かれた URL のまま", async () => {
    const t = setup();
    await t.turn();
    await t.register("a", { cards: [imageCard(SRC)] });
    expect((await t.detail(1)).cards).toMatchObject([
      {
        content: {
          parts: [{ images: [{ source_url: SRC, caption: "外の絵" }] }],
        },
      },
    ]);
  });
});

describe("GET /images/relay/...", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("署名が合う URL を取り元から取り、取り元が言う Content-Type でなく、先頭のバイトで確かめた形式で返す。ブラウザには 1 日持たせる", async () => {
    const path = await relayPathOf(SRC);
    const t = setup();
    const res = await call(t, path, {
      outbound: origin({ [SRC]: png("text/html") }),
    });
    expect(res.status).toBe(200);
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(IMAGE_BYTES.png);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("cache-control")).toBe("private, max-age=86400");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("受けた要求の Cookie と Authorization ヘッダーを取り元に渡さない", async () => {
    const path = await relayPathOf(SRC);
    const res = await call(setup(), path, {
      outbound: origin({ [SRC]: png() }),
      init: {
        headers: {
          cookie: "session=secret",
          authorization: "Bearer secret",
        },
      },
    });
    expect(res.status).toBe(200);
  });

  it("取り元に、プロダクトの名前の User-Agent を付けて取りに行く（User-Agent の無い取得を断るサイトがある）", async () => {
    const path = await relayPathOf(SRC);
    const agents: (string | null)[] = [];
    const inner = origin({ [SRC]: png() });
    const res = await call(setup(), path, {
      outbound: (url, init) => {
        agents.push(new Headers(init.headers).get("user-agent"));
        return inner(url, init);
      },
    });
    expect(res.status).toBe(200);
    expect(agents).toEqual([RELAY_USER_AGENT]);
  });

  it("認証が断った要求は中継しない", async () => {
    const path = await relayPathOf(SRC);
    const deny = refuse(() => new Response("{}", { status: 401 }));
    const res = await call(setup(), path, {
      outbound: origin({ [SRC]: png() }),
      auth: deny,
    });
    expect(res.status).toBe(401);
  });

  it("GET 以外は 405", async () => {
    const path = await relayPathOf(SRC);
    const res = await call(setup(), path, {
      outbound: origin({ [SRC]: png() }),
      init: { method: "POST", headers: { origin: UI_ORIGIN } },
    });
    expect(res.status).toBe(405);
    expect(res.headers.get("allow")).toBe("GET");
  });

  describe("「画像が見つかりません」の 404 にする", () => {
    const shown = async (res: Response) => ({
      status: res.status,
      message: (await res.text()).includes("画像が見つかりません"),
      cache: res.headers.get("cache-control"),
    });
    const NOT_FOUND = { status: 404, message: true, cache: "no-store" };

    it("署名を書き換えた・別の URL の署名を付けた・署名の鍵が違う・署名の無い（鍵が無いときに書き換えた）パス", async () => {
      const path = await relayPathOf(SRC);
      const other = await relayPathOf("https://img.example.test/b.png");
      const { signature, encoded } = partsOf(path);
      const { signature: otherSignature } = partsOf(other);
      const outbound = origin({
        [SRC]: png(),
        "https://img.example.test/b.png": png(),
      });
      const flipped = `${signature.slice(0, -1)}${signature.endsWith("0") ? "1" : "0"}`;
      for (const bad of [
        `/images/relay/${flipped}/${encoded}`,
        `/images/relay/${otherSignature}/${encoded}`,
        `/images/relay/zz/${encoded}`,
        `/images/relay/${signature}/***`,
      ]) {
        expect(await shown(await call(setup(), bad, { outbound }))).toEqual(
          NOT_FOUND,
        );
      }
      expect(
        await shown(
          await call(setup(), path, { outbound, key: "another-key" }),
        ),
      ).toEqual(NOT_FOUND);
      expect(
        await shown(
          await call(setup(), await relayPathOf(SRC, ""), { outbound }),
        ),
      ).toEqual(NOT_FOUND);
    });

    it("取り元が 404・500 を返す・つながらない・待ち時間を超える", async () => {
      const path = await relayPathOf(SRC);
      for (const make of [
        () => new Response("no", { status: 404 }),
        () => new Response("boom", { status: 500 }),
      ]) {
        expect(
          await shown(
            await call(setup(), path, { outbound: origin({ [SRC]: make }) }),
          ),
        ).toEqual(NOT_FOUND);
      }
      expect(
        await shown(
          await call(setup(), path, {
            outbound: () => Promise.reject(new TypeError("network")),
          }),
        ),
      ).toEqual(NOT_FOUND);

      // vi.useFakeTimers が差し替えるものに AbortSignal.timeout は無いので、同じ振る舞いを setTimeout で作る。
      vi.useFakeTimers();
      const asked: number[] = [];
      vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
        asked.push(ms);
        const controller = new AbortController();
        setTimeout(() => {
          controller.abort(new DOMException("timeout", "TimeoutError"));
        }, ms);
        return controller.signal;
      });
      const hang: Outbound = (_url, init) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener("abort", () => {
            reject(new DOMException("timeout", "TimeoutError"));
          });
        });
      const pending = call(setup(), path, { outbound: hang });
      // 署名の検証は非同期なので、origin server への fetch に進むまで待ってから時間を進める。
      await vi.waitFor(() => {
        expect(asked).toHaveLength(1);
      });
      await vi.advanceTimersByTimeAsync(IMAGE_RELAY_LIMITS.timeoutMs);
      expect(await shown(await pending)).toEqual(NOT_FOUND);
      expect(asked).toEqual([IMAGE_RELAY_LIMITS.timeoutMs]);
    });

    it("画像の形式でない中身（HTML・Content-Type だけ画像）と、上限を超える大きさ", async () => {
      const path = await relayPathOf(SRC);
      const big = new Uint8Array(IMAGE_LIMITS.bytes + 1);
      big.set(IMAGE_BYTES.png);
      const exact = new Uint8Array(IMAGE_LIMITS.bytes);
      exact.set(IMAGE_BYTES.png);
      const cases: Record<string, () => Response> = {
        html: () =>
          new Response("<html></html>", {
            headers: { "content-type": "image/png" },
          }),
        declared: () =>
          new Response(big, {
            headers: { "content-length": String(big.length) },
          }),
        streamed: () =>
          new Response(
            new ReadableStream({
              start(controller) {
                controller.enqueue(big);
                controller.close();
              },
            }),
          ),
      };
      for (const make of Object.values(cases)) {
        expect(
          await shown(
            await call(setup(), path, { outbound: origin({ [SRC]: make }) }),
          ),
        ).toEqual(NOT_FOUND);
      }
      const ok = await call(setup(), path, {
        outbound: origin({ [SRC]: () => new Response(exact) }),
      });
      expect(ok.status).toBe(200);
      expect((await ok.arrayBuffer()).byteLength).toBe(IMAGE_LIMITS.bytes);
    });

    it("リダイレクトを上限の回数まで追い、超えたら断る。追った先が https のホスト名でないときも断る", async () => {
      const path = await relayPathOf(SRC);
      const hop = (n: number) => `https://img.example.test/hop${String(n)}.png`;
      const chain = (length: number): Record<string, () => Response> => {
        const table: Record<string, () => Response> = {};
        const urls = [SRC, ...Array.from({ length }, (_, i) => hop(i + 1))];
        for (const [i, url] of urls.entries()) {
          const next = urls[i + 1];
          table[url] =
            next === undefined
              ? png()
              : redirect(
                  i === 0 ? new URL(next).pathname : next,
                  i % 2 ? 301 : 302,
                );
        }
        return table;
      };
      expect(IMAGE_RELAY_LIMITS.redirects).toBe(3);
      const within = await call(setup(), path, {
        outbound: origin(chain(IMAGE_RELAY_LIMITS.redirects)),
      });
      expect(within.status).toBe(200);
      expect(
        await shown(
          await call(setup(), path, {
            outbound: origin(chain(IMAGE_RELAY_LIMITS.redirects + 1)),
          }),
        ),
      ).toEqual(NOT_FOUND);
      for (const to of [
        "http://img.example.test/a.png",
        "https://127.0.0.1/a.png",
        "https://[::1]/a.png",
        "https://localhost/a.png",
        "https://user:pw@img.example.test/a.png",
        "https://img.example.test:8443/a.png",
      ]) {
        expect(
          await shown(
            await call(setup(), path, {
              outbound: origin({ [SRC]: redirect(to), [to]: png() }),
            }),
          ),
        ).toEqual(NOT_FOUND);
      }
      expect(
        await shown(
          await call(setup(), path, {
            outbound: origin({
              [SRC]: () => new Response(null, { status: 302 }),
            }),
          }),
        ),
      ).toEqual(NOT_FOUND);
    });
  });
});
