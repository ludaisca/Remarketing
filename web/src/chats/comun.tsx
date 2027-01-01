import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import type { Registro, Tipo } from "../api";
import { iniciales } from "../piezas";

export type Nivel = "descartado" | "frio" | "interesado" | "oportunidad" | "prioridad";
export interface FilaDeChat {
  numero_id: string; telefono: string; nombre: string | null; segmento: Tipo | null; numero: string; ultimo_en: string; entro_en: string | null; sin_leer: number;
  entra: boolean; tipo: string; texto: string | null; estado: string | null; baja: boolean; nivel: Nivel | null; etiquetas: number[];
}
export interface Persona {
  numero_id: string; telefono: string; perfil: string | null; nombre: string | null; segmento: Tipo | null; registro: Registro | null; turno: number | null; en_limenka: boolean; numero: string;
  activo: boolean; via: "meta" | "colibly"; entro_en: string | null; sin_leer: number; baja: boolean; etiquetas: number[];
  calificacion: { nivel: Nivel; resumen: string; equipo: string | null; siguiente: string | null; calificada_en: string; vieja: boolean } | null;
}
export interface Mensaje {
  id: string; entra: boolean; tipo: string; texto: string | null; baja: boolean; prueba: boolean; estado: string | null; error: string | null; fecha: string; autor: string | null; reaccion: string | null;
  adjunto: string | null; archivo: string | null; transcripcion: string | null; mime: string | null; peso: number | null; falta_archivo: boolean; sin_archivo: boolean;
  cita: { id: string; entra: boolean; tipo: string; texto: string | null } | null;
}
export interface Etiqueta { id: number; nombre: string; tono: number; personas: number }

/** De menos a más cerca de comprar: se marca más fuerte entre más cerca. */
export const NIVEL: Record<Nivel, [nombre: string, clase: string]> = {
  descartado: ["Descartado", "border-transparent bg-muted text-muted-foreground"], frio: ["Frío", "border-transparent bg-muted text-foreground"], interesado: ["Interesado", "border-primary/40 bg-transparent text-primary"],
  oportunidad: ["Oportunidad", "border-transparent bg-primary/15 text-primary"], prioridad: ["Prioridad alta", "border-transparent bg-primary text-primary-foreground"],
};
export const EtiquetaNivel = ({ nivel }: { nivel: Nivel }) => <Badge variant="outline" className={NIVEL[nivel][1]}>{NIVEL[nivel][0]}</Badge>;

// Tailwind necesita ver los nombres completos.
export const TONOS = ["tono-0", "tono-1", "tono-2", "tono-3", "tono-4", "tono-5", "tono-6", "tono-7"];
export const Marca = ({ e, children }: { e: Pick<Etiqueta, "nombre" | "tono">; children?: React.ReactNode }) => (
  <span className={cn(TONOS[e.tono], "inline-flex h-5 min-w-0 max-w-40 items-center gap-1.5 rounded-full bg-(--tono)/12 px-2 text-xs font-medium")}><span aria-hidden className="size-1.5 shrink-0 rounded-full bg-(--tono)" /><span className="truncate">{e.nombre}</span>{children}</span>
);

export function Avatar({ nombre, telefono, className }: { nombre: string | null; telefono: string; className?: string }) {
  const n = [...telefono].reduce((a, c) => a * 7 + c.charCodeAt(0), 0) % 8;
  return <span aria-hidden className={cn(TONOS[n], "flex size-10 shrink-0 items-center justify-center rounded-full bg-(--tono)/15 text-sm font-semibold", className)}>{iniciales(nombre)}</span>;
}

/** Hasta cuándo se le puede contestar libremente, o null si ya pasó. */
export function vence(entro: string | null): Date | null {
  const f = entro ? new Date(Date.parse(entro) + 24 * 3_600_000) : null;
  return f && f.getTime() > Date.now() ? f : null;
}
