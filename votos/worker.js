// Los votos de «Los más pedidos» (recompendium.com/es/pedidos/). Es un Cloudflare Worker con una
// base D1 (enlace «DB»); el sitio es estático y no puede guardar nada por su cuenta.
//
//   GET  /votos  → { "<id de IGDB>": votos, … }
//   POST /votos  { quien, juego, voto }  → { votos: [ids] }
//
// Sin cuentas: `quien` es un número al azar que guarda el navegador. Para que nadie llene la lista
// con un script, cada conexión tiene un tope de votos. La dirección IP no se guarda: se guarda un
// resumen (HMAC con una clave al azar), y se borra a los 30 días.
const ORIGENES = new Set(["https://recompendium.com", "https://www.recompendium.com"]);
const LISTA = "https://recompendium.com/pedidos.json"; // los ids que se pueden votar
const MAX = 5; // por persona
const MAX_IP = 20; // por conexión: una casa o una oficina con varias personas
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const TABLAS = [
  "CREATE TABLE IF NOT EXISTS votos (quien TEXT NOT NULL, juego INTEGER NOT NULL, ip TEXT NOT NULL, fecha TEXT NOT NULL, PRIMARY KEY (quien, juego)) WITHOUT ROWID",
  "CREATE INDEX IF NOT EXISTS votos_ip ON votos (ip, fecha)",
  "CREATE INDEX IF NOT EXISTS votos_juego ON votos (juego)",
  // Cuántos votos lleva cada juego: así leer la lista no recorre todos los votos.
  "CREATE TABLE IF NOT EXISTS totales (juego INTEGER PRIMARY KEY, n INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS ajustes (clave TEXT PRIMARY KEY, valor TEXT NOT NULL)",
  "INSERT OR IGNORE INTO ajustes VALUES ('sal', lower(hex(randomblob(32))))",
];

let sal = null; // se lee una vez por instancia
async function prepara(db) {
  if (sal) return;
  try {
    sal = await db.prepare("SELECT valor FROM ajustes WHERE clave = 'sal'").first("valor");
  } catch {
    // La primera vez las tablas no existen.
  }
  // Al arrancar cada instancia se borran los resúmenes viejos, aunque nadie vote ese día.
  if (sal) return void (await db.prepare(OLVIDA).run());
  await db.batch(TABLAS.map((t) => db.prepare(t)));
  sal = await db.prepare("SELECT valor FROM ajustes WHERE clave = 'sal'").first("valor");
}

async function resumen(ip) {
  // De una IPv6 cuenta la red (/64): cada casa tiene millones de direcciones.
  const red = ip.includes(":") ? completa(ip).slice(0, 4).join(":") : ip;
  const clave = await crypto.subtle.importKey("raw", new TextEncoder().encode(sal), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const b = new Uint8Array(await crypto.subtle.sign("HMAC", clave, new TextEncoder().encode(red)));
  return [...b.slice(0, 16)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
function completa(ip) {
  const [a, b] = ip.toLowerCase().split("::");
  const izq = a ? a.split(":") : [];
  const der = b ? b.split(":") : [];
  const medio = b === undefined ? [] : Array(Math.max(0, 8 - izq.length - der.length)).fill("0");
  return [...izq, ...medio, ...der].map((x) => x.replace(/^0+(?=.)/, ""));
}

let validos = null;
let leidos = 0;
async function sePuedeVotar(juego) {
  if (!validos || Date.now() - leidos > 3600_000) {
    const r = await fetch(LISTA, { cf: { cacheTtl: 3600 } });
    if (r.ok) {
      validos = new Set(await r.json());
      leidos = Date.now();
    } else if (!validos) throw new Error("lista");
  }
  return validos.has(juego);
}

const RECUENTO = "INSERT OR REPLACE INTO totales SELECT ?1, COUNT(*) FROM votos WHERE juego = ?1";
const OLVIDA = "UPDATE votos SET ip = '' WHERE ip > '' AND fecha < date('now', '-30 days')";

export default {
  async fetch(pedido, env) {
    const origen = pedido.headers.get("Origin") ?? "";
    const cab = {
      "Content-Type": "application/json",
      Vary: "Origin",
      ...(ORIGENES.has(origen) && {
        "Access-Control-Allow-Origin": origen,
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Allow-Methods": "GET, POST",
        "Access-Control-Max-Age": "86400",
      }),
    };
    const responde = (estado, datos, extra) => new Response(datos === null ? null : JSON.stringify(datos), { status: estado, headers: { ...cab, ...extra } });

    if (new URL(pedido.url).pathname !== "/votos") return responde(404, { error: "ruta" });
    if (pedido.method === "OPTIONS") return responde(204, null);
    try {
      await prepara(env.DB);
      if (pedido.method === "GET") {
        const { results } = await env.DB.prepare("SELECT juego, n FROM totales WHERE n > 0").all();
        return responde(200, Object.fromEntries(results.map((r) => [r.juego, r.n])), { "Cache-Control": "no-store" });
      }
      if (pedido.method !== "POST") return responde(405, { error: "método" });
      if (!ORIGENES.has(origen)) return responde(403, { error: "origen" });

      const texto = await pedido.text();
      let d = null;
      try {
        d = texto.length < 300 ? JSON.parse(texto) : null;
      } catch {
        // No es JSON: cae en el 400.
      }
      if (!d || typeof d.quien !== "string" || !UUID.test(d.quien) || !Number.isSafeInteger(d.juego) || typeof d.voto !== "boolean") return responde(400, { error: "datos" });

      // El voto y el recuento van juntos: o se guardan los dos, o ninguno.
      const recuento = env.DB.prepare(RECUENTO).bind(d.juego);
      if (!d.voto) await env.DB.batch([env.DB.prepare("DELETE FROM votos WHERE quien = ? AND juego = ?").bind(d.quien, d.juego), recuento]);
      else {
        if (!(await sePuedeVotar(d.juego))) return responde(404, { error: "juego" });
        const ip = await resumen(pedido.headers.get("CF-Connecting-IP") ?? "");
        // Los topes van en la misma orden que guarda: dos votos a la vez no pueden pasarse.
        const voto = env.DB.prepare(
          "INSERT INTO votos (quien, juego, ip, fecha) SELECT ?1, ?2, ?3, date('now') WHERE (SELECT COUNT(*) FROM votos WHERE quien = ?1) < ?4 AND (SELECT COUNT(*) FROM votos WHERE ip = ?3) < ?5 ON CONFLICT DO NOTHING",
        ).bind(d.quien, d.juego, ip, MAX, MAX_IP);
        const [, r] = await env.DB.batch([env.DB.prepare(OLVIDA), voto, recuento]);
        if (!r.meta.changes) {
          const ya = await env.DB.prepare("SELECT 1 AS si FROM votos WHERE quien = ? AND juego = ?").bind(d.quien, d.juego).first("si");
          if (!ya) return responde(409, { error: "tope" });
        }
      }
      const { results } = await env.DB.prepare("SELECT juego FROM votos WHERE quien = ?").bind(d.quien).all();
      return responde(200, { votos: results.map((r) => r.juego) });
    } catch (e) {
      console.error(e);
      return responde(500, { error: "servidor" });
    }
  },
};
