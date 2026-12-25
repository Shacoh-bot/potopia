/** Partie refusée : message affiché tel quel au joueur, `status` pour la réponse HTTP. */
export class TraineauError extends Error {
  constructor(
    readonly status: 400 | 404 | 409,
    message: string,
  ) {
    super(message);
    this.name = "TraineauError";
  }
}
