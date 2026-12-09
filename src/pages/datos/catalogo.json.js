import { getCollection } from "astro:content";
import { getGames, coverOf } from "../../lib/games";
import { statFor } from "../../lib/stats";
import { execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

// Datos abiertos: el catálogo entero (recomps, ports, decomps, mods y herramientas) para que lo
// usen otros, como Native Hub (issue #109, 9-12-2026). Está documentado en /es|en/datos/ y lleva
// la misma licencia que las fichas, CC BY-SA 4.0. Es aparte de /unricopie/catalogo.json, que tiene
// la forma que lee el launcher y no se toca.
//
// - `id` es el archivo de la ficha («recomps/zelda-majoras-mask»): no cambia nunca, porque el
//   catálogo no borra ni renombra fichas (aunque cambie el nombre del juego o del proyecto).
// - `actualizado` es la fecha del último commit que tocó la ficha (el deploy clona el historial
//   entero). Los datos en vivo del repo (estrellas, versión) se refrescan aparte, a diario.
// - `sistemas` dice dónde la instala Unricopie (Windows, Linux, macOS), sacado de sus recetas,
//   sin los nombres de archivo de las recetas. Sin receta, no aparece.
const SITE = "https://recompendium.com";
const FORMATO = 1;

const texto = (v) => (v && typeof v === "object" ? { es: v.es ?? "", en: v.en ?? "" } : { es: String(v ?? ""), en: "" });

// Fecha del último commit de cada archivo de src/data, en una sola pasada por el historial.
function fechasGit() {
  const fechas = new Map();
  try {
    const salida = execSync("git log --format=@%cs --name-only -- src/data", { encoding: "utf-8", maxBuffer: 256 * 1024 * 1024 });
    let fecha = "";
    for (const linea of salida.split("\n")) {
      if (linea.startsWith("@")) fecha = linea.slice(1);
      else if (linea && !fechas.has(linea)) fechas.set(linea, fecha);
    }
  } catch {
    // Sin git (o sin historial) la ficha sale sin `actualizado`.
  }
  return fechas;
}

// Los sistemas en los que Unricopie instala cada ficha: la misma regla que el launcher
// (`Recipe::resolve`): una plataforma cuenta si la receta tiene qué bajar y qué abrir en ella.
function sistemasUnricopie() {
  const ruta = join(process.cwd(), "public", "unricopie", "recetas.json");
  const porFicha = new Map();
  if (!existsSync(ruta)) return porFicha; // en local no hay recetas: el deploy las exporta
  const { recetas } = JSON.parse(readFileSync(ruta, "utf-8"));
  for (const r of Object.values(recetas ?? {})) {
    const rel = r.release ?? {};
    const fuentes = (rel.source === "url" ? rel.url : rel.assets) ?? {};
    const run = rel.run ?? {};
    const s = new Set();
    for (const plat of Object.keys(fuentes)) {
      if (!run[plat]) continue;
      if (plat.startsWith("windows")) s.add("windows");
      else if (plat.startsWith("linux")) s.add("linux");
      else if (plat.startsWith("macos")) s.add("macos");
    }
    if (s.size) porFicha.set(r.entry, ["windows", "linux", "macos"].filter((x) => s.has(x)));
  }
  return porFicha;
}

const TIPO = { recomps: "recomp", ports: "port", decomps: "decomp", mods: "mod", tools: "tool" };

export async function GET() {
  const games = await getGames();
  const fechas = fechasGit();
  const sistemas = sistemasUnricopie();
  const out = [];
  for (const coleccion of Object.keys(TIPO)) {
    for (const e of await getCollection(coleccion)) {
      const d = e.data;
      const id = `${coleccion}/${e.id}`;
      const tipo = TIPO[coleccion];
      const juegos = (d.games ?? []).map((g) => ({ id: g, nombre: games.get(g)?.name ?? g }));
      const repo = d.repo ?? "";
      const st = repo ? statFor(repo) : {};
      const portada = d.games?.[0] ? coverOf(d.games[0]) : null;
      const entrada = {
        id,
        tipo,
        nombre: d.name,
        juegos,
        consolas: d.console ? [d.console] : (d.consoles ?? []),
        repo,
        forja: /^[^/\s]+\/[^/\s]+$/.test(repo) ? "github" : "",
        autor: d.author ?? (repo.includes("/") && !repo.startsWith("http") ? repo.split("/")[0] : ""),
        estado: d.status ?? "",
        retirado: Boolean(d.takedown),
        abandonado: Boolean(d.abandoned),
        sin_enlace: Boolean(d.unlinked),
        categoria: d.category ?? d.kind ?? "",
        toolchain: d.toolchain ?? "",
        desarrollador: d.originalDeveloper ?? "",
        anio: d.year ?? (juegos[0] ? games.get(juegos[0].id)?.year : null) ?? null,
        desc: texto(d.desc),
        requisitos: d.requirements ? texto(d.requirements) : null,
        etiquetas: d.tags ?? [],
        version: st.version ?? "",
        fecha_version: st.versionAt?.slice(0, 10) ?? "",
        estrellas: st.stars ?? null,
        actualizado: fechas.get(`src/data/${coleccion}/${e.id}.yaml`) ?? null,
        url: { es: `${SITE}/es/${tipo}/${e.id}/`, en: `${SITE}/en/${tipo}/${e.id}/` },
        portada: portada ? `${SITE}${portada}` : null,
      };
      // Solo lo que Unricopie instala de verdad, y nunca lo retirado.
      if (sistemas.has(id) && !d.takedown) entrada.sistemas = sistemas.get(id);
      out.push(entrada);
    }
  }
  const cuerpo = {
    formato: FORMATO,
    generado: new Date().toISOString(),
    licencia: "CC BY-SA 4.0",
    licencia_url: "https://creativecommons.org/licenses/by-sa/4.0/",
    atribucion: "Recompendium (https://recompendium.com)",
    documentacion: { es: `${SITE}/es/datos/`, en: `${SITE}/en/datos/` },
    total: out.length,
    entradas: out,
  };
  return new Response(JSON.stringify(cuerpo), { headers: { "Content-Type": "application/json; charset=utf-8" } });
}
