import { type ComponentProps, useCallback, useEffect, useSyncExternalStore } from "react";

const CAMBIO = "cambio-de-ruta";
const suscribir = (f: () => void) => {
  window.addEventListener("popstate", f);
  window.addEventListener(CAMBIO, f);
  return () => {
    window.removeEventListener("popstate", f);
    window.removeEventListener(CAMBIO, f);
  };
};

export function ir(destino: string, reemplazar = false): void {
  if (destino === location.pathname + location.search) return;
  history[reemplazar ? "replaceState" : "pushState"](null, "", destino);
  window.dispatchEvent(new Event(CAMBIO));
}

export function useRuta(): { camino: string; consulta: URLSearchParams } {
  const direccion = useSyncExternalStore(suscribir, useCallback(() => location.pathname + location.search, []));
  const url = new URL(direccion, location.origin);
  return { camino: url.pathname, consulta: url.searchParams };
}

/** Cambia los filtros de la dirección. Al cambiar un filtro se vuelve a la primera página. */
export function ponerConsulta(cambios: Record<string, string | null>, reemplazar = false): void {
  const n = new URLSearchParams(location.search);
  if (!("pagina" in cambios)) n.delete("pagina");
  for (const [k, v] of Object.entries(cambios)) {
    if (v) n.set(k, v);
    else n.delete(k);
  }
  const s = n.toString();
  ir(location.pathname + (s ? `?${s}` : ""), reemplazar);
}

let paginaActual = "";
let sinLeer = 0;
const titular = () => void (document.title = `${sinLeer ? `(${sinLeer}) ` : ""}${paginaActual} · Remarketing`);
export function useTituloDePagina(titulo: string): void {
  useEffect(() => {
    paginaActual = titulo;
    titular();
  }, [titulo]);
}
/** Los chats sin leer se ven en la pestaña del navegador aunque se esté en otra. */
export function useSinLeerEnElTitulo(n: number): void {
  useEffect(() => {
    sinLeer = n;
    titular();
    return () => void (sinLeer = 0);
  }, [n]);
}

export function Enlace({ a, onClick, ...resto }: Omit<ComponentProps<"a">, "href"> & { a: string }) {
  return (
    <a
      {...resto}
      href={a}
      onClick={(e) => {
        onClick?.(e);
        if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        ir(a);
      }}
    />
  );
}
