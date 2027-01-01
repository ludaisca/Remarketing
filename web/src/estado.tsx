import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { api, type Descarga, ErrorApi, type EstadoSeleccion, viva } from "./api";

interface Compartido {
  seleccion: EstadoSeleccion | undefined;
  errorSeleccion: string;
  refrescarSeleccion: () => Promise<void>;
  calculando: boolean;
  descargas: { hoy: string; descargas: Descarga[] } | undefined;
  errorDescargas: string;
  refrescarDescargas: () => Promise<void>;
  enCurso: boolean;
}

const Contexto = createContext<Compartido | null>(null);

export function useEstado(): Compartido {
  const c = useContext(Contexto);
  if (!c) throw new Error("useEstado necesita ProveedorDeEstado");
  return c;
}

export const mensajeDe = (e: unknown, otro = "Algo salió mal. Inténtalo de nuevo.") => (e instanceof ErrorApi ? e.message : otro);

/** Vuelve a leer de cerca mientras algo avanza; en reposo solo echa un vistazo. */
function useSondeo(leer: () => Promise<void>, activo: boolean): void {
  useEffect(() => {
    let vigente = true;
    let reloj: ReturnType<typeof setTimeout>;
    const vuelta = async () => {
      if (!document.hidden) await leer();
      if (vigente) reloj = setTimeout(() => void vuelta(), activo ? 2000 : 30_000);
    };
    void vuelta();
    return () => {
      vigente = false;
      clearTimeout(reloj);
    };
  }, [activo, leer]);
}

/** Lo que varias pantallas y el menú necesitan saber: el último cálculo y las descargas. */
export function ProveedorDeEstado({ children }: { children: ReactNode }) {
  const [seleccion, setSeleccion] = useState<EstadoSeleccion>();
  const [errorSeleccion, setErrorSeleccion] = useState("");
  const [descargas, setDescargas] = useState<Compartido["descargas"]>();
  const [errorDescargas, setErrorDescargas] = useState("");

  const refrescarSeleccion = useCallback(async () => {
    try {
      setSeleccion(await api("/seleccion"));
      setErrorSeleccion("");
    } catch (e) {
      setErrorSeleccion(mensajeDe(e, "No se pudo leer la selección."));
    }
  }, []);
  const refrescarDescargas = useCallback(async () => {
    try {
      setDescargas(await api("/descargas"));
      setErrorDescargas("");
    } catch (e) {
      setErrorDescargas(mensajeDe(e));
    }
  }, []);

  const intento = seleccion?.ultimoIntento?.estado;
  const calculando = intento === "pendiente" || intento === "en_curso";
  const enCurso = viva(descargas?.descargas[0]);
  useSondeo(refrescarSeleccion, calculando);
  useSondeo(refrescarDescargas, enCurso);
  // Al terminar una descarga empieza el cálculo: se busca enseguida.
  useEffect(() => void refrescarSeleccion(), [enCurso, refrescarSeleccion]);

  return (
    <Contexto value={{ seleccion, errorSeleccion, refrescarSeleccion, calculando, descargas, errorDescargas, refrescarDescargas, enCurso }}>{children}</Contexto>
  );
}
