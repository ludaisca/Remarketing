import { useSyncExternalStore } from "react";
import { api } from "./api";
import { enCss, enHex, paraClaro, paraOscuro } from "./color";

export interface Apariencia {
  tema: "claro" | "oscuro" | "sistema";
  /** Tono del color principal, en grados, y qué tan vivo es, de 0 a 100. */
  acento: number; viveza: number;
  fondo: "neutro" | "calido" | "frio" | "acento";
  esquinas: "rectas" | "normales" | "redondas";
  letra: "chica" | "normal" | "grande";
  espacio: "compacto" | "normal" | "amplio";
  inicio: "/" | "/chats" | "/seleccion/lista" | "/copys";
  chat: "liso" | "puntos" | "acento";
  sonido: boolean;
  movimiento: boolean;
}
export const DE_FABRICA: Apariencia = {
  tema: "sistema", acento: 225, viveza: 100, fondo: "acento", esquinas: "normales", letra: "normal", espacio: "normal", inicio: "/", chat: "puntos", sonido: false, movimiento: true,
};
export const ACENTOS: [nombre: string, acento: number, viveza: number][] = [
  ["Petróleo", 225, 100], ["Azul", 257, 100], ["Índigo", 277, 90], ["Violeta", 300, 85], ["Magenta", 345, 90], ["Vino", 12, 75],
  ["Naranja", 46, 100], ["Mostaza", 80, 100], ["Verde", 148, 90], ["Esmeralda", 168, 100], ["Grafito", 250, 8],
];

const CLAVE = "apariencia";
const noche = matchMedia("(prefers-color-scheme: dark)");
const oyentes = new Set<() => void>();
const FONDO = { neutro: [0, 0], calido: [75, 0.01], frio: [250, 0.01] } as const;
const ESQUINAS = { rectas: "0.25rem", normales: "0.625rem", redondas: "1rem" };
const LETRA = { chica: "93.75%", normal: "100%", grande: "112.5%" };

function leer(): Apariencia {
  try {
    return { ...DE_FABRICA, ...(JSON.parse(localStorage.getItem(CLAVE) ?? "{}") as Partial<Apariencia>) };
  } catch {
    return DE_FABRICA;
  }
}
let actual = leer();

export const esOscuro = (a: Apariencia = actual) => a.tema === "oscuro" || (a.tema === "sistema" && noche.matches);

/** Las variables de color, para toda la app o para una muestra. */
export function variables(a: Apariencia): Record<string, string> {
  const [h, c] = a.fondo === "acento" ? [a.acento, 0.012 * (a.viveza / 100)] : FONDO[a.fondo];
  return {
    "--acento-claro": enCss(paraClaro(a.acento, a.viveza)), "--acento-oscuro": enCss(paraOscuro(a.acento, a.viveza)),
    "--fondo-h": String(h), "--fondo-c": String(c), "--radius": ESQUINAS[a.esquinas],
  };
}

function aplicar(): void {
  const r = document.documentElement;
  const oscuro = esOscuro();
  r.classList.toggle("dark", oscuro);
  r.dataset.tema = actual.tema;
  r.dataset.espacio = actual.espacio;
  r.dataset.chat = actual.chat;
  r.classList.toggle("quieto", !actual.movimiento);
  r.style.fontSize = LETRA[actual.letra];
  for (const [k, v] of Object.entries(variables(actual))) r.style.setProperty(k, v);
  // El icono de la pestaña y la barra del teléfono también toman el color.
  const color = enHex(paraClaro(actual.acento, actual.viveza));
  const icono = document.querySelector<HTMLLinkElement>("link[rel=icon]");
  if (icono) icono.href = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="${color}"/>${TRAZO.replace("currentColor", color)}</svg>`)}`;
  document.querySelector<HTMLMetaElement>("meta[name=theme-color]")?.setAttribute("content", oscuro ? "#161718" : "#f7f8f8");
}
/** Un mensaje con una flecha que vuelve: se le escribe otra vez a quien ya se conoce. */
export const TRAZO = '<path d="M9.5 6.5h13A3.5 3.5 0 0 1 26 10v8.5a3.5 3.5 0 0 1-3.5 3.5H15l-5 4.5V22h-.5A3.5 3.5 0 0 1 6 18.5V10a3.5 3.5 0 0 1 3.5-3.5z" fill="#fff"/><path d="M12 14.3h8.2M15.2 11.1 12 14.3l3.2 3.2" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>';
aplicar();
noche.addEventListener("change", aplicar);

let espera: ReturnType<typeof setTimeout>;
/** Se ve al instante y se guarda en la cuenta para los demás aparatos. */
export function ponerApariencia(cambios: Partial<Apariencia>): void {
  actual = { ...actual, ...cambios };
  localStorage.setItem(CLAVE, JSON.stringify(actual));
  aplicar();
  for (const f of oyentes) f();
  clearTimeout(espera);
  espera = setTimeout(() => void api("/preferencias", { metodo: "PUT", cuerpo: actual }).catch(() => {}), 600);
}
/** Lo que esta persona dejó guardado, al entrar. */
export function usarGuardada(a: Partial<Apariencia> | null): void {
  actual = a ? { ...DE_FABRICA, ...a } : actual;
  localStorage.setItem(CLAVE, JSON.stringify(actual));
  aplicar();
  for (const f of oyentes) f();
}
export const apariencia = () => actual;
export const useApariencia = (): Apariencia => useSyncExternalStore((f) => {
  oyentes.add(f);
  return () => oyentes.delete(f);
}, apariencia);
