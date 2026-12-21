// Simulation locale seulement : relaie 127.0.0.1:<port> du conteneur vers le poste (host.docker.internal).
// Sans lui, le serveur dans le conteneur ne joindrait pas le Supabase local à la même adresse que le navigateur.
// Jamais utilisé en recette ou en production (RELAIS_LOCAL vide).
import net from "node:net";

const ports = (process.env.RELAIS_LOCAL || "")
  .split(",")
  .map((p) => Number(p.trim()))
  .filter((p) => Number.isInteger(p) && p > 0 && p < 65536);

for (const port of ports) {
  net
    .createServer((client) => {
      const upstream = net.connect(port, "host.docker.internal");
      client.pipe(upstream).pipe(client);
      const close = () => {
        client.destroy();
        upstream.destroy();
      };
      client.on("error", close);
      upstream.on("error", close);
    })
    .listen(port, "127.0.0.1", () => console.log(`Relais local : 127.0.0.1:${port} vers le poste.`));
}
