import "dotenv/config";
import { defineConfig } from "prisma/config";

const databaseUrl = process.env.DATABASE_URL ?? "";

// Prisma Migrate needs a direct (non-pooled) connection so it can hold a
// session advisory lock. Neon exposes the pooled endpoint with a "-pooler"
// host segment; strip it for CLI commands only. Runtime queries keep using
// the pooled DATABASE_URL through the pg driver adapter in lib/prisma.ts.
const migrationUrl = databaseUrl.replace(/(@[^/:?]+)-pooler\./i, "$1.");

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    url: migrationUrl,
  },
});
