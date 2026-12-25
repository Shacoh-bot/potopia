import { describe, expect, it } from "vitest";
import { migrateErrorMessage } from "../src/testing";

describe("migrateErrorMessage", () => {
  it("donne la base visée sans identifiants, la cause et la marche à suivre", () => {
    const error = Object.assign(new Error("Command failed"), {
      stdout: Buffer.from("Prisma schema loaded\n"),
      stderr: Buffer.from("Error: P1001: Can't reach database server at `localhost:5432`\n"),
    });
    const message = migrateErrorMessage("postgresql://app:secret@localhost:5432/app_test", error);
    expect(message).toContain("localhost:5432/app_test");
    expect(message).not.toContain("secret");
    expect(message).toContain("P1001");
    expect(message).toContain("pnpm db:up");
  });

  it("reprend le message d'une erreur sans sortie", () => {
    const message = migrateErrorMessage("postgresql://localhost:5432/app_test", new Error("spawn"));
    expect(message).toContain("spawn");
  });
});
