import { getPedidos } from "../lib/pedidos";

// Los números de IGDB de los juegos que se pueden votar en «Los más pedidos». Lo lee el servicio
// de votos (votos/worker.js) para no aceptar votos a otra cosa.
export async function GET() {
  return new Response(JSON.stringify((await getPedidos()).map((g) => g.id)), {
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}
