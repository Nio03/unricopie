#!/usr/bin/env node
// Refresca src/data/tendencias.json: cuántas estrellas ganó cada repo del catálogo en los últimos
// siete días. Compara el stats.json de hoy con el que el bot dejó en git hace una semana, así que
// no consulta la API ni guarda un historial aparte. El sitio lo muestra en «Tendencias de la
// semana», en la portada y en las páginas de consola.
//
// Lo corre el GitHub Action a diario, después de refresh-stats. En un clon sin historial hace
// falta antes `git fetch --shallow-since`; si no hay con qué comparar, se conserva la lista
// anterior y el script termina con error.
import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const RUTA = "src/data/stats.json";
const DIAS = 7;
const MINIMO = 5; // menos que esto es ruido: no se guarda
const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf-8", maxBuffer: 64 * 1024 * 1024 });

const hoy = JSON.parse(await readFile(join(root, RUTA), "utf-8"));
// Si stats.json está sin commitear lo acaba de escribir el bot; si no, vale la fecha de su commit.
const recien = git("status", "--porcelain", "--", RUTA).trim() !== "";
const hasta = recien ? new Date() : new Date(git("log", "-1", "--format=%cI", "--", RUTA).trim());
const limite = new Date(hasta.getTime() - DIAS * 86_400_000 + 3 * 3_600_000); // 3 h de margen: el cron no es puntual
const [sha, fecha] = git("log", "-1", `--before=${limite.toISOString()}`, "--format=%H %cI", "--", RUTA).trim().split(" ");
if (!sha) {
  console.error(`No hay un ${RUTA} de hace ${DIAS} días en el historial: se conserva la lista anterior.`);
  process.exit(1);
}
const antes = JSON.parse(git("show", `${sha}:${RUTA}`));
const desde = new Date(fecha);

const gana = [];
for (const [repo, s] of Object.entries(hoy)) {
  if (typeof s.stars !== "number") continue;
  const previo = antes[repo]?.stars;
  // Un repo que entró al catálogo esta semana no tiene dato anterior. Solo cuenta si además se creó
  // esta semana: entonces todas sus estrellas son nuevas.
  const base = typeof previo === "number" ? previo : s.createdAt && new Date(s.createdAt) >= desde ? 0 : null;
  if (base !== null && s.stars - base >= MINIMO) gana.push([repo, s.stars - base]);
}
gana.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

const dia = (d) => d.toISOString().slice(0, 10);
await writeFile(
  join(root, "src/data/tendencias.json"),
  JSON.stringify({ desde: dia(desde), hasta: dia(hasta), gana: Object.fromEntries(gana) }, null, 1) + "\n",
);
console.log(`✓ ${gana.length} repos ganaron ${MINIMO} estrellas o más del ${dia(desde)} al ${dia(hasta)}`);
