import { join, resolve } from "node:path";
import { readSettings } from "./settings";
import { startLocal } from "./start";

const root = resolve(import.meta.dirname, "..");

try {
  const running = await startLocal(
    readSettings(process.env, join(root, "data")),
    {
      distDir: join(root, "apps/ui/dist"),
      migrationsDir: join(root, "apps/api/migrations"),
      log: (line) => {
        process.stdout.write(`${line}\n`);
      },
    },
  );
  // 閉じ終われば、process は待つものが無くなって終わる。
  const shutDown = async () => {
    try {
      await running.stop();
    } catch (e) {
      console.error(e instanceof Error ? e.message : e);
      process.exitCode = 1;
    }
  };
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.on(signal, () => {
      void shutDown();
    });
  }
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
}
