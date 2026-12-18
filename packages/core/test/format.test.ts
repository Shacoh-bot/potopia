import { describe, expect, it } from "vitest";
import { formatShort } from "../ui/format";

describe("date courte de l'activité compacte", () => {
  const now = new Date("2026-12-18T12:00:00Z");
  const ago = (ms: number) => new Date(now.getTime() - ms);

  it("minutes, heures, jours, puis jour/mois (heure de Paris)", () => {
    expect(formatShort(ago(20_000), now)).toBe("à l'instant");
    expect(formatShort(ago(5 * 60_000), now)).toBe("5 min");
    expect(formatShort(ago(3 * 3_600_000), now)).toBe("3 h");
    expect(formatShort(ago(2 * 86_400_000), now)).toBe("2 j");
    expect(formatShort(new Date("2026-11-12T10:00:00Z"), now)).toBe("12/11");
  });
});
