import { BRAND, formatCurrency } from "@app/config/brand";
import { listUsers } from "@app/core";
import { listAdminAdjustments } from "@app/economy";
import { AdminAdjustForm } from "@app/economy/ui";
import { listBoosterGifts, MAX_BOOSTER_GIFT } from "@app/tcg";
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
 * donner ou reprendre des PotoCoins (jamais sous zéro), et journal des derniers dons des admins.
 */
export default async function AdminDonsPage({
  searchParams,
}: {
  searchParams: Promise<{ user?: string }>;
}) {
  await getCurrentAdmin();
  const { user: selectedId } = await searchParams;
  const [members, gifts, adjustments] = await Promise.all([
    listUsers(),
    listBoosterGifts(20),
    listAdminAdjustments(20),
  ]);
  const names = new Map(members.map((m) => [m.id, m.name]));
  const options = members.map((m) => ({ id: m.id, name: m.name }));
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
