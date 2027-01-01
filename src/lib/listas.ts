// Las listas se ven de POR_PAGINA en POR_PAGINA fichas: con todas seguidas, la portada medía 210
// pantallas (900 en el móvil) y nadie llegaba al pie. Las más largas (portada, proyectos, recomps y
// ports) llevan en el HTML solo la primera página; las demás las trae CatalogView de /<idioma>/tarjetas/<lista>/ cuando hacen falta.
import { getAllItems, getPortItems, getRecompItems, sortItems, type Item } from "./catalog";
import type { Lang } from "../i18n";

export const POR_PAGINA = 24; // llena las filas de 2, 3 y 4 columnas; global.css usa el mismo número

export const LISTAS: Record<"todos" | "recomps" | "ports", (lang: Lang) => Promise<Item[]>> = {
  todos: getAllItems,
  recomps: getRecompItems,
  ports: getPortItems,
};

export async function restoDe(lista: keyof typeof LISTAS, lang: Lang): Promise<Item[]> {
  return sortItems(await LISTAS[lista](lang)).slice(POR_PAGINA);
}
