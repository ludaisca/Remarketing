import type { Tono } from "../piezas";

export interface Parte { x: number; n: number }
export interface Rango { desde: number; hasta: number }
export type Veredicto = "pocos" | "parejo" | "arriba" | "abajo";
export interface Cifras {
  intentos: number; mandados: number; entregados: number; leidos: number; fallidos: number; respondieron: number; bajas: number; interesados: number; cotizaron: number; compraron: number;
  medidos: number; medidos_interesados: number; listos_cotizar: number; listos_cotizaron: number; listos_comprar: number; listos_compraron: number; por_atender: number; a_tiempo: number; en_plazo: number;
}
export interface Medida { con: Parte; sin: Parte; plazo: number; veredicto: Veredicto; diferencia: Rango; primera: string | null }
export interface Resumen {
  hoy: string; datos_hasta: string | null; primero: string | null; midiendo: boolean; total: Cifras;
  grupo: { desde: string | null; con: number; sin: number; dias: number; porcentaje: number; cotizaron: Medida; compraron: Medida };
}

export const DIMENSIONES = { mensaje: "Mensaje", equipo: "Equipo", numero: "Número", esfera: "Esfera", tipo: "Tipo de persona" } as const;
export type Dimension = keyof typeof DIMENSIONES;
/** Qué se puede comparar, y qué hay que saber para leerlo. En las bajas y las fallas, menos es mejor. */
export const METRICAS = {
  respondieron: { nombre: "Respondieron", nota: "De los que recibieron el mensaje, cuántos contestaron en 30 días." },
  interesados: { nombre: "Interesados", nota: "De los que recibieron el mensaje, cuántos mostraron interés según la IA que lee los chats." },
  cotizaron: { nombre: "Cotizaron", nota: "Cotización nueva en Limenka dentro de 30 días. Solo cuentan los mensajes que ya cumplieron ese plazo." },
  compraron: { nombre: "Compraron", nota: "Pedido aprobado en Limenka dentro de 60 días. Solo cuentan los mensajes que ya cumplieron ese plazo." },
  bajas: { nombre: "Pidieron la baja", nota: "De los que recibieron el mensaje, cuántos pidieron no recibir más. Aquí menos es mejor.", menosEsMejor: true },
  fallidos: { nombre: "No se entregaron", nota: "De los mensajes que se intentaron mandar. Aquí menos es mejor.", menosEsMejor: true },
} as const satisfies Record<string, { nombre: string; nota: string; menosEsMejor?: true }>;
export type Metrica = keyof typeof METRICAS;
export interface Renglon { clave: string | null; nombre: string | null; mandados: number; metricas: Record<Metrica, Parte & { rango: Rango; veredicto: Veredicto }> }
export interface Comparacion { por: Dimension; todos: Record<Metrica, Parte>; filas: Renglon[] }
export type Semana = Cifras & { semana: string; hasta: string; cerrada_cotizar: boolean; cerrada_comprar: boolean };

export function calificar(v: Veredicto, menosEsMejor: boolean): { tono: Tono; texto: string } {
  if (v === "pocos") return { tono: "nada", texto: "Aún son pocos" };
  if (v === "parejo") return { tono: "nada", texto: "Parejo" };
  return { tono: (v === "arriba") === menosEsMejor ? "mal" : "bien", texto: v === "arriba" ? "Arriba del resto" : "Abajo del resto" };
}

/** Las opciones del grupo de comparación, con la que ya esté puesta aunque no sea de las comunes. */
export const GRUPO_SIN_MENSAJE = (actual: number): [string, string][] =>
  [...new Set([0, 5, 10, 15, 20, actual])].sort((a, b) => a - b).map((n) => [String(n), n ? `${n} de cada 100` : "A nadie: no comparar"]);
