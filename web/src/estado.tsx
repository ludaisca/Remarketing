import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { api, type Descarga, ErrorApi, type EstadoSeleccion, viva } from "./api";
import { apariencia } from "./apariencia";
import { useRuta, useSinLeerEnElTitulo } from "./ruta";
import { sonar } from "./sonido";

interface Compartido {
  seleccion: EstadoSeleccion | undefined;
  errorSeleccion: string;
  refrescarSeleccion: () => Promise<void>;
  calculando: boolean;
  descargas: { hoy: string; descargas: Descarga[] } | undefined;
  errorDescargas: string;
  refrescarDescargas: () => Promise<void>;
  enCurso: boolean;
  /** Qué hay sin leer. «sello» cambia cuando cambia cualquier conversación. */
  pulso: Pulso | undefined;
  refrescarPulso: () => Promise<void>;
}
export interface Pulso { sin_leer: number; sello: string | null; novedades: number }

export type Permiso = "administrador" | "editor" | "lectura";
export interface Yo { nombre: string; permiso: Permiso }
export const PERMISO: Record<Permiso, string> = { administrador: "Administrador", editor: "Editor", lectura: "Solo lectura" };
/** Abre la búsqueda desde cualquier página. */
export const ContextoBuscar = createContext<() => void>(() => {});
export const ContextoYo = createContext<Yo>({ nombre: "", permiso: "lectura" });
/** Lo que puede hacer quien entró. El servidor lo vuelve a comprobar. */
export function usePermiso(): { admin: boolean; edita: boolean } {
  const { permiso } = useContext(ContextoYo);
  return { admin: permiso === "administrador", edita: permiso !== "lectura" };
}

const Contexto = createContext<Compartido | null>(null);

export function useEstado(): Compartido {
  const c = useContext(Contexto);
  if (!c) throw new Error("useEstado necesita ProveedorDeEstado");
  return c;
}

export const mensajeDe = (e: unknown, otro = "Algo salió mal. Inténtalo de nuevo.") => (e instanceof ErrorApi ? e.message : otro);

/** Vuelve a leer de cerca mientras algo avanza; en reposo solo echa un vistazo. */
function useSondeo(leer: () => Promise<void>, activo: boolean, pausa = activo ? 2000 : 30_000): void {
  useEffect(() => {
    let vigente = true;
    let reloj: ReturnType<typeof setTimeout>;
    const vuelta = async () => {
      if (!document.hidden) await leer();
      if (vigente) reloj = setTimeout(() => void vuelta(), pausa);
    };
    void vuelta();
    // Al volver a la pestaña se actualiza sin esperar.
    const alVolver = () => {
      if (document.hidden) return;
      clearTimeout(reloj);
      void vuelta();
    };
    document.addEventListener("visibilitychange", alVolver);
    return () => {
      document.removeEventListener("visibilitychange", alVolver);
      vigente = false;
      clearTimeout(reloj);
    };
  }, [pausa, leer]);
}

/** Lo que varias pantallas y el menú necesitan saber: el último cálculo y las descargas. */
export function ProveedorDeEstado({ children }: { children: ReactNode }) {
  const [seleccion, setSeleccion] = useState<EstadoSeleccion>();
  const [errorSeleccion, setErrorSeleccion] = useState("");
  const [descargas, setDescargas] = useState<Compartido["descargas"]>();
  const [errorDescargas, setErrorDescargas] = useState("");
  const [pulso, setPulso] = useState<Pulso>();
  const enChats = useRuta().camino.startsWith("/chats");

  const refrescarPulso = useCallback(async () => {
    try {
      const p = await api<Pulso>("/novedades");
      setPulso((a) => {
        if (a && p.sin_leer > a.sin_leer && apariencia().sonido) sonar();
        return a && a.sello === p.sello && a.sin_leer === p.sin_leer && a.novedades === p.novedades ? a : p;
      });
    } catch {
      // Se vuelve a intentar en la siguiente vuelta.
    }
  }, []);
  useSinLeerEnElTitulo(pulso?.sin_leer ?? 0);
  useSondeo(refrescarPulso, false, enChats ? 4000 : 20_000);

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
    <Contexto value={{ seleccion, errorSeleccion, refrescarSeleccion, calculando, descargas, errorDescargas, refrescarDescargas, enCurso, pulso, refrescarPulso }}>{children}</Contexto>
  );
}

/** Una acción que tarda: mientras corre está ocupada, y si falla deja el mensaje. */
export function useEnvio(): { ocupado: boolean; error: string; hacer: (f: () => Promise<unknown>) => Promise<boolean> } {
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const hacer = useCallback(async (f: () => Promise<unknown>) => {
    setOcupado(true);
    setError("");
    try {
      await f();
      return true;
    } catch (e) {
      setError(mensajeDe(e));
      return false;
    } finally {
      setOcupado(false);
    }
  }, []);
  return { ocupado, error, hacer };
}

/** Lee una ruta y la vuelve a leer cuando cambia. Conserva lo anterior mientras llega lo nuevo. */
export function useLectura<T>(ruta: string): { datos: T | undefined; error: string; cargando: boolean; releer: () => void; poner: (d: T) => void } {
  const [datos, setDatos] = useState<T>();
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(true);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const corte = new AbortController();
    setCargando(true);
    api<T>(ruta, { senal: corte.signal })
      .then((d) => {
        setDatos(d);
        setError("");
      })
      .catch((e: unknown) => {
        if (!corte.signal.aborted) setError(mensajeDe(e));
      })
      .finally(() => {
        if (!corte.signal.aborted) setCargando(false);
      });
    return () => corte.abort();
  }, [ruta, version]);
  return { datos, error, cargando, releer: useCallback(() => setVersion((v) => v + 1), []), poner: setDatos };
}
