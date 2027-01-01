import Database from "better-sqlite3";
import express, { type Express } from "express";
import { createApiRouter, type ApiOptions } from "./api/routes.js";

/** App factory (used by tests): mounts the API under /api and loads the latest timetable. */
export async function createApp(options: ApiOptions): Promise<Express> {
  const app = express();
  app.use("/api", await createApiRouter(options));
  return app;
}

async function main(): Promise<void> {
  const db = new Database(process.env.DB_PATH ?? "timetable.db");
  const app = await createApp({ db });
  const port = Number(process.env.PORT ?? 3000);
  app.listen(port, () => console.log(`Server listening on port ${port}`));
}

if (process.env.VITEST === undefined) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
