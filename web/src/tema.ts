import { useSyncExternalStore } from "react";

export type Tema = "claro" | "oscuro" | "sistema";

const CLAVE = "tema";
const oscuroDelSistema = matchMedia("(prefers-color-scheme: dark)");
const oyentes = new Set<() => void>();

function leer(): Tema {
  const t = localStorage.getItem(CLAVE);
  return t === "claro" || t === "oscuro" ? t : "sistema";
}
let actual = leer();

function aplicar(): void {
  const oscuro = actual === "oscuro" || (actual === "sistema" && oscuroDelSistema.matches);
  document.documentElement.classList.toggle("dark", oscuro);
  document.documentElement.dataset.tema = actual;
}
aplicar();
oscuroDelSistema.addEventListener("change", aplicar);

export function ponerTema(t: Tema): void {
  actual = t;
  if (t === "sistema") localStorage.removeItem(CLAVE);
  else localStorage.setItem(CLAVE, t);
  aplicar();
  for (const f of oyentes) f();
}

export const useTema = (): Tema =>
  useSyncExternalStore((f) => {
    oyentes.add(f);
    return () => oyentes.delete(f);
  }, () => actual);
