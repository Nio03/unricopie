// «Los más pedidos»: juegos de consola que todavía no tienen proyecto en el catálogo, para votar.
// src/data/pedidos.json sale de IGDB, del más conocido al menos: id de IGDB, nombre, año y
// consolas (`p` es la portada en IGDB). Un juego que entra al registro (games.yaml) desaparece solo de la lista.
import datos from "../data/pedidos.json";
import { getGames } from "./games";

export interface Pedido {
  id: number;
  n: string;
  y: number;
  c: string[];
}

export const MAX_VOTOS = 5;
// El servicio que guarda los votos (votos/worker.js, en Cloudflare). Para probar con otro:
// PUBLIC_VOTOS_URL=http://localhost:4397 npm run dev
export const VOTOS_URL: string = import.meta.env.PUBLIC_VOTOS_URL ?? "https://votos.recompendium.com";
// public/pedidos/<id de IGDB>.webp. Van alojadas aquí, como las del catálogo, para no mandarle a
// IGDB la dirección de quien visita la página.
export const PORTADAS = "/pedidos/";

export async function getPedidos(): Promise<Pedido[]> {
  const ya = new Set([...(await getGames()).values()].map((g) => g.igdb));
  return (datos as Pedido[]).filter((g) => !ya.has(g.id));
}
