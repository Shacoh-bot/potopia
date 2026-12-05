"use client";

import { NavigationProvider, type LinkComponent } from "@app/ui";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { HoverLink } from "./HoverLink";

/**
 * Donne aux composants des packages (tuiles des apps, logo, notifications, jeux) la navigation de
 * Next : changer de page ne recharge plus le site, le layout et sa musique restent en place. Au
 * survol, la page visée est préchargée en entier (HoverLink).
 */
export function NextNavigation({ children }: { children: ReactNode }) {
  const router = useRouter();
  return (
    <NavigationProvider link={HoverLink as LinkComponent} navigate={router.push}>
      {children}
    </NavigationProvider>
  );
}
