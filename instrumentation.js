// Lancé une fois au démarrage du serveur Next.js.
// En production, une configuration dangereuse ou incomplète arrête le serveur.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { checkEnv } = await import("./lib/env.js");
  const problems = checkEnv(process.env);
  if (problems.length === 0) return;
  const message = `Configuration refusée :\n- ${problems.join("\n- ")}`;
  if (process.env.NODE_ENV === "production") {
    // Arrêt net du processus : le conteneur s'arrête et l'hébergeur le signale,
    // au lieu d'un serveur qui tourne en répondant des erreurs.
    console.error(message);
    process.exit(1);
  }
  console.warn(message);
}
