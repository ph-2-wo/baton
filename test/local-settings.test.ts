import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { HOST, readSettings } from "../local/settings";

const DEFAULT_DIR = "/somewhere/data";

describe("readSettings", () => {
  it("uses the default ports and the default data directory when nothing is set", () => {
    expect(readSettings({}, DEFAULT_DIR)).toEqual({
      dataDir: DEFAULT_DIR,
      apiPort: 8787,
      uiPort: 8788,
      uploadPort: 8789,
    });
  });

  it("uses the values of the environment variables", () => {
    expect(
      readSettings(
        {
          NEXT_ACTION_DATA_DIR: "/elsewhere",
          NEXT_ACTION_API_PORT: "9001",
          NEXT_ACTION_UI_PORT: "9002",
          NEXT_ACTION_UPLOAD_PORT: "9003",
        },
        DEFAULT_DIR,
      ),
    ).toEqual({
      dataDir: "/elsewhere",
      apiPort: 9001,
      uiPort: 9002,
      uploadPort: 9003,
    });
  });

  it("treats an empty environment variable as not set", () => {
    expect(
      readSettings(
        { NEXT_ACTION_DATA_DIR: "", NEXT_ACTION_API_PORT: "" },
        DEFAULT_DIR,
      ),
    ).toMatchObject({ dataDir: DEFAULT_DIR, apiPort: 8787 });
  });

  it("resolves a relative data directory from the working directory", () => {
    expect(
      readSettings({ NEXT_ACTION_DATA_DIR: "my-data" }, DEFAULT_DIR).dataDir,
    ).toBe(resolve("my-data"));
  });

  it.each(["abc", "0", "65536", "80.5", "-1", " 8000", "0x1f90"])(
    "refuses the port %j and names the variable",
    (port) => {
      expect(() =>
        readSettings({ NEXT_ACTION_UI_PORT: port }, DEFAULT_DIR),
      ).toThrow("NEXT_ACTION_UI_PORT");
    },
  );

  it.each([1, 65_535])("accepts the port %i", (port) => {
    expect(
      readSettings({ NEXT_ACTION_API_PORT: String(port) }, DEFAULT_DIR).apiPort,
    ).toBe(port);
  });

  it("refuses two listeners on the same port", () => {
    expect(() =>
      readSettings({ NEXT_ACTION_API_PORT: "8788" }, DEFAULT_DIR),
    ).toThrow("different");
  });
});

describe("HOST", () => {
  it("is the loopback address of IPv4", () => {
    expect(HOST).toBe("127.0.0.1");
  });
});
