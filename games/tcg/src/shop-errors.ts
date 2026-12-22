import { CardInputError } from "./cards";

/**
 * Refus d'une opération de membre sur les boosters ou la collection : plus de booster à ouvrir,
 * limite d'achats de la semaine atteinte, solde insuffisant, carte déjà possédée, pas de doublon à
 * désenchanter… `code` pour l'interface, `status` façon HTTP (402 : solde insuffisant, 404 :
 * introuvable, 409 : refusé dans l'état actuel), message en français prêt à afficher. Hérite de
 * `CardInputError` : les actions qui affichent déjà ses messages affichent aussi celui-ci.
 */
export type TcgShopErrorCode =
  | "NO_BOOSTER"
  | "BONUS_LOCKED"
  | "WEEKLY_LIMIT"
  | "INSUFFICIENT_FUNDS"
  | "NOT_FOR_SALE"
  | "ALREADY_OWNED"
  | "NO_DUPLICATE"
  | "DUPLICATES_CHANGED"
  | "PACK_CHANGED";

export class TcgShopError extends CardInputError {
  constructor(
    readonly code: TcgShopErrorCode,
    readonly status: 402 | 404 | 409,
    message: string,
  ) {
    super(message);
    this.name = "TcgShopError";
  }
}
