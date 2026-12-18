import { Card } from "@app/ui";
import { EmeraldCircle } from "./EmeraldCircle";

/** Page « Mon inventaire » : les 7 Émeraudes du Chaos (les hauts faits ont leur propre page). */
export function InventoryView({ items }: { items: readonly string[] }) {
  return (
    <div className="flex flex-col gap-6">
      <Card title="Chaos Emerald">
        <EmeraldCircle items={items} />
      </Card>
    </div>
  );
}
