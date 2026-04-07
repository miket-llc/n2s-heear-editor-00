import dotenv from "dotenv";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";

// Load .env from monorepo root (npm workspace cwd is apps/api/)
const dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(dirname, "../../../.env") });

const databaseUrl = process.env["DATABASE_URL"];
if (!databaseUrl) {
  console.error("DATABASE_URL is required");
  process.exit(1);
}

const client = postgres(databaseUrl);

async function migrate(): Promise<void> {
  await client`
    CREATE TABLE IF NOT EXISTS _migrations (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `;

  const applied = await client`SELECT name FROM _migrations ORDER BY name`;
  const appliedSet = new Set(applied.map((r) => r.name as string));

  const dirname = path.dirname(fileURLToPath(import.meta.url));
  const migrationsDir = path.resolve(dirname, "../migrations");
  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  let appliedCount = 0;
  for (const file of files) {
    if (appliedSet.has(file)) {
      console.log(`  skip: ${file} (already applied)`);
      continue;
    }
    console.log(`  apply: ${file}`);
    const sqlContent = fs.readFileSync(
      path.join(migrationsDir, file),
      "utf-8",
    );
    await client.begin(async (tx) => {
      await tx.unsafe(sqlContent);
      await tx`INSERT INTO _migrations (name) VALUES (${file})`;
    });
    appliedCount++;
  }

  console.log(
    appliedCount > 0
      ? `Applied ${String(appliedCount)} migration(s).`
      : "No new migrations to apply.",
  );
  await client.end();
}

migrate().catch((err: unknown) => {
  console.error("Migration failed:", err);
  process.exit(1);
});
