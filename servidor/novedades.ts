import type { Bd } from "./bd.js";

export interface Novedad {
  /** Lo que la distingue: la misma clave no se anuncia dos veces. */
  clave: string;
  tono: "bien" | "ojo" | "mal";
  titulo: string;
  texto: string;
  /** A dónde lleva. */
  ruta: string;
}

/** Deja un aviso en la campana. Nunca detiene a quien lo llama: es un extra. */
export async function anunciar(bd: Bd, n: Novedad): Promise<void> {
  try {
    const r = await bd`
      insert into novedades (clave, tono, titulo, texto, ruta) values (${n.clave}, ${n.tono}, ${n.titulo}, ${n.texto.slice(0, 500)}, ${n.ruta}) on conflict (clave) do nothing`;
    if (r.count) await bd`delete from novedades where creada_en < now() - interval '90 days'`;
  } catch (error) {
    console.error("[novedades]", error);
  }
}
