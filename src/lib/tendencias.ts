// «Tendencias de la semana»: las fichas cuyos repos ganaron más estrellas en siete días.
// Los datos los calcula a diario scripts/refresh-trending.mjs.
import datos from "../data/tendencias.json";
import type { Item } from "./catalog";
import type { Lang } from "../i18n";

const { desde, hasta, gana } = datos as { desde: string; hasta: string; gana: Record<string, number> };
/** Con menos que esto, una consola no tiene tendencias que mostrar. */
const MIN_FICHAS = 4;

export interface Tendencia { item: Item; gana: number }

export function tendenciasDe(items: Item[], max: number): Tendencia[] {
  const vistos = new Set<string>();
  const lista = items
    .filter((i) => i.repo && gana[i.repo] && !i.takedown)
    .map((item) => ({ item, gana: gana[item.repo!] }))
    .sort((a, b) => b.gana - a.gana || a.item.name.localeCompare(b.item.name))
    // Un repo con dos fichas (el port y su decompilación) sale una sola vez.
    .filter(({ item }) => !vistos.has(item.repo!) && vistos.add(item.repo!));
  return lista.length >= MIN_FICHAS ? lista.slice(0, max) : [];
}

export function periodoTendencias(lang: Lang): string {
  return new Intl.DateTimeFormat(lang, { day: "numeric", month: "long", timeZone: "UTC" })
    .formatRange(new Date(`${desde}T12:00:00Z`), new Date(`${hasta}T12:00:00Z`));
}
