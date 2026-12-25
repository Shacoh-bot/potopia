import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { assembleSchema } from "../scripts/assemble";

const dbDir = fileURLToPath(new URL("..", import.meta.url));

/** URL de la base de test. Refuse toute base dont le nom ne finit pas par `_test`. */
export function getTestDatabaseUrl(): string {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error("TEST_DATABASE_URL n'est pas définie.");
  const name = new URL(url).pathname.slice(1);
  if (!name.endsWith("_test")) {
    throw new Error(`Refus de vider la base « ${name} » : son nom doit finir par _test.`);
  }
  return url;
}

/**
 * Applique les migrations sur la base de test (`prisma migrate deploy`). Génère d'abord le client
 * Prisma s'il manque (worktree neuf, tests lancés par `pnpm --filter <paquet> test` sans turbo).
 */
export function migrateTestDb(): void {
  const url = getTestDatabaseUrl();
  assembleSchema();
  const prismaCli = createRequire(import.meta.url).resolve("prisma/build/index.js");
  const prisma = (args: string[]) =>
    execFileSync(process.execPath, [prismaCli, ...args], {
      cwd: dbDir,
      env: { ...process.env, DIRECT_URL: url },
      stdio: "pipe",
    });
  try {
    if (!existsSync(fileURLToPath(new URL("./generated/prisma/client.ts", import.meta.url)))) {
      prisma(["generate"]);
    }
    prisma(["migrate", "deploy"]);
  } catch (error) {
    // L'erreur brute d'execFileSync (tampons stdout/stderr) fait planter l'affichage de vitest
    // (« code.charCodeAt is not a function ») : message lisible, aussi écrit tout de suite sur
    // stderr au cas où vitest plante encore en l'affichant.
    const message = migrateErrorMessage(url, error);
    console.error(message);
    throw new Error(message, { cause: error });
  }
}

/** Message d'échec des migrations : base visée (sans mot de passe), cause, et comment démarrer la base. */
export function migrateErrorMessage(url: string, error: unknown): string {
  const target = new URL(url);
  target.password = "";
  target.username = "";
  const output = (error as { stderr?: unknown; stdout?: unknown } | null) ?? {};
  const detail = [output.stderr, output.stdout]
    .map((part) => (part == null ? "" : String(part).trim()))
    .filter(Boolean)
    .join("\n")
    .split("\n")
    .slice(-8)
    .join("\n");
  return [
    `Migrations de la base de test impossibles sur ${target.host}${target.pathname}.`,
    "La base est-elle démarrée ? `pnpm db:up` (docker compose), ou une base isolée : voir README, « Tests ».",
    detail || (error instanceof Error ? error.message : String(error)),
  ].join("\n");
}

/** Vide toutes les tables des schémas de domaine (tout sauf `public`, où vit l'historique des migrations). */
export async function truncateTestDb(): Promise<void> {
  // Import tardif : le client Prisma peut n'être généré que par `migrateTestDb`.
  const { createDb } = await import("./index");
  const db = createDb(getTestDatabaseUrl());
  try {
    const tables = await db.$queryRaw<{ schemaname: string; tablename: string }[]>`
      SELECT schemaname, tablename FROM pg_tables
      WHERE schemaname NOT IN ('public', 'pg_catalog', 'information_schema')`;
    if (tables.length === 0) return;
    const list = tables.map((t) => `"${t.schemaname}"."${t.tablename}"`).join(", ");
    await db.$executeRawUnsafe(`TRUNCATE ${list} RESTART IDENTITY CASCADE`);
  } finally {
    await db.$disconnect();
  }
}

/** Applique les migrations sur `TEST_DATABASE_URL` puis vide les tables. */
export async function resetTestDb(): Promise<void> {
  migrateTestDb();
  await truncateTestDb();
}
