import { BRAND, formatCurrency } from "@app/config/brand";
import { listUsers } from "@app/core";
import { listAdminAdjustments } from "@app/economy";
import { AdminAdjustForm } from "@app/economy/ui";
import { listBoosterGifts, listMemberBoosterCounts, MAX_BOOSTER_GIFT } from "@app/tcg";
import { Card } from "@app/ui";
import type { Metadata } from "next";
import { getCurrentAdmin } from "@/lib/session";
import { adjustCoinsAction, giftBoostersAction } from "./actions";
import { BoosterGiftForm } from "./BoosterGiftForm";

export const metadata: Metadata = { title: "Dons aux membres" };

const when = new Intl.DateTimeFormat(BRAND.locale, {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "Europe/Paris",
});

type JournalLine = {
  id: string;
  at: Date;
  actorId: string;
  userId: string;
  what: string;
  reason: string | null;
};

/**
 * Dons aux membres (« au cas où bug ») : donner des boosters (hors limite d'achat de la semaine),
 * donner ou reprendre des PotoCoins (jamais sous zéro), boosters de chaque membre (à ouvrir, déjà
 * ouverts hors essais ; relus à chaque don, la page étant revalidée) et journal des derniers dons.
 */
export default async function AdminDonsPage({
  searchParams,
}: {
  searchParams: Promise<{ user?: string }>;
}) {
  const admin = await getCurrentAdmin();
  const { user: selectedId } = await searchParams;
  const [members, gifts, adjustments, boosterCounts] = await Promise.all([
    listUsers(),
    listBoosterGifts(20),
    listAdminAdjustments(20),
    listMemberBoosterCounts(admin),
  ]);
  const names = new Map(members.map((m) => [m.id, m.name]));
  const options = members.map((m) => ({ id: m.id, name: m.name }));
  const countsByUser = new Map(boosterCounts.map((c) => [c.userId, c]));
  const boosterRows = members
    .map((m) => ({
      id: m.id,
      name: m.name,
      toOpen: countsByUser.get(m.id)?.toOpen ?? 0,
      opened: countsByUser.get(m.id)?.opened ?? 0,
    }))
    .sort(
      (a, b) =>
        b.toOpen - a.toOpen || b.opened - a.opened || a.name.localeCompare(b.name, BRAND.locale),
    );
  const defaultUserId = members.some((m) => m.id === selectedId) ? selectedId : undefined;

  const journal: JournalLine[] = [
    ...gifts.map((g) => ({
      id: `b-${g.id}`,
      at: g.createdAt,
      actorId: g.actorId,
      userId: g.userId,
      what: `+${g.count} booster${g.count === 1 ? "" : "s"}`,
      reason: g.reason,
    })),
    ...adjustments.map((t) => ({
      id: `c-${t.id}`,
      at: t.createdAt,
      actorId: t.actorId ?? "",
      userId: t.userId,
      what: `${t.amount > 0 ? "+" : "−"}${formatCurrency(Math.abs(t.amount))}`,
      reason: t.reason,
    })),
  ]
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .slice(0, 20);

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-6 md:grid-cols-2">
        <Card title="Donner des boosters" className="h-fit">
          <p className="text-muted mb-3 text-sm">
            Ajoutés à ses boosters à ouvrir. Hors limite de 2 achats par semaine.
          </p>
          <BoosterGiftForm
            members={options}
            defaultUserId={defaultUserId}
            max={MAX_BOOSTER_GIFT}
            action={giftBoostersAction}
          />
        </Card>
        <Card title={`Donner ou reprendre des ${BRAND.currency.plural}`} className="h-fit">
          <p className="text-muted mb-3 text-sm">Le solde ne descend jamais sous zéro.</p>
          <AdminAdjustForm
            members={options}
            defaultUserId={defaultUserId}
            action={adjustCoinsAction}
          />
        </Card>
      </div>
      <Card title="Boosters par membre">
        <p className="text-muted mb-3 text-sm">
          À ouvrir : boosters dans son inventaire. Ouverts : déjà ouverts (hors essais).
        </p>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-muted text-left text-xs">
              <th className="py-1 font-medium">Membre</th>
              <th className="py-1 text-right font-medium">À ouvrir</th>
              <th className="py-1 text-right font-medium">Ouverts</th>
            </tr>
          </thead>
          <tbody className="divide-border divide-y">
            {boosterRows.map((row) => (
              <tr key={row.id}>
                <td className="py-1.5 font-medium">{row.name}</td>
                <td className="py-1.5 text-right tabular-nums">{row.toOpen}</td>
                <td className="text-muted py-1.5 text-right tabular-nums">{row.opened}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <Card title="Journal des dons">
        {journal.length === 0 ? (
          <p className="text-muted text-sm">Aucun don pour l'instant.</p>
        ) : (
          <ul className="divide-border divide-y text-sm">
            {journal.map((line) => (
              <li key={line.id} className="flex flex-wrap items-baseline gap-x-2 py-1.5">
                <time className="text-muted text-xs tabular-nums" dateTime={line.at.toISOString()}>
                  {when.format(line.at)}
                </time>
                <span>
                  <span className="font-medium">{names.get(line.actorId) ?? "Un admin"}</span> →{" "}
                  <span className="font-medium">{names.get(line.userId) ?? "?"}</span> :{" "}
                  <span className="tabular-nums">{line.what}</span>
                </span>
                {line.reason && (
                  <span className="text-muted min-w-0 truncate">« {line.reason} »</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
