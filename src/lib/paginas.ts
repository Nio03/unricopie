// La barra de páginas de una lista: «‹ Anterior  1 … 4 [5] 6 … 89  Siguiente ›». Con una sola página no sale.
// El <nav class="paginas"> lleva los textos en data-antes, data-sigue y data-ir («Página {n}»).
export function pintaPaginas(nav: HTMLElement, actual: number, n: number, ir: (p: number) => void) {
  nav.hidden = n < 2;
  nav.textContent = "";
  if (n < 2) return;
  const boton = (texto: string, p: number, clase: string, nombre = "") => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = clase;
    if (clase === "num") b.textContent = texto;
    else b.innerHTML = texto; // la palabra va en <span>: en el móvil queda solo la flecha
    if (nombre) b.setAttribute("aria-label", nombre);
    if (p < 1 || p > n) b.disabled = true;
    if (clase === "num" && p === actual) b.setAttribute("aria-current", "page");
    b.addEventListener("click", () => ir(p));
    nav.appendChild(b);
  };
  const numero = (x: number) => boton(String(x), x, "num", (nav.dataset.ir || "").replace("{n}", String(x)));
  boton(`‹<span> ${nav.dataset.antes}</span>`, actual - 1, "paso", nav.dataset.antes);
  const medio = Math.max(2, Math.min(actual, n - 1)); // siempre tres números seguidos
  let previo = 0;
  for (const x of [...new Set([1, medio - 1, medio, medio + 1, n])].filter((x) => x >= 1 && x <= n).sort((a, b) => a - b)) {
    // Un hueco de una sola página se rellena con ella: «1 2 3», no «1 … 3».
    if (x - previo === 2) numero(x - 1);
    else if (x - previo > 2) {
      const s = document.createElement("span");
      s.textContent = "…";
      nav.appendChild(s);
    }
    numero(x);
    previo = x;
  }
  boton(`<span>${nav.dataset.sigue} </span>›`, actual + 1, "paso", nav.dataset.sigue);
}
