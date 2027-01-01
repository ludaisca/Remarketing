import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import type { Fragment } from "postgres";
import { z } from "zod";
import type { Bd } from "../bd.js";

export async function leerCuerpo<T extends z.ZodType>(c: Context, esquema: T): Promise<z.output<T>> {
  const crudo: unknown = await c.req.json().catch(() => {
    throw new HTTPException(400, { message: "La solicitud no es válida." });
  });
  return validar(esquema, crudo);
}

export function validar<T extends z.ZodType>(esquema: T, crudo: unknown): z.output<T> {
  const r = esquema.safeParse(crudo);
  if (!r.success) throw new HTTPException(400, { message: r.error.issues[0]?.message ?? "La solicitud no es válida." });
  return r.data;
}

const identificador = z.coerce.number().int().positive().max(2_147_483_647);
export const numeroDeRuta = (c: Context, nombre: string): number => validar(identificador, c.req.param(nombre));

/** Para buscar con "like" lo que se escribió, tal cual. */
export const escapar = (t: string) => t.replace(/[\\%_]/g, "\\$&");

/** Para leer de «telefonos» solo lo del último cálculo terminado. */
export const ULTIMO_CALCULO = (bd: Bd): Fragment => bd`(select max(id) from calculos where estado = 'terminado')`;

const celda = (v: unknown): string => {
  let t = v === null || v === undefined ? "" : String(v);
  // Una celda que empieza así la tomaría Excel como fórmula.
  if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`;
  return /[",\r\n]/.test(t) ? `"${t.replaceAll('"', '""')}"` : t;
};

/** Manda un CSV por partes, para no juntar cien mil renglones en memoria. */
export function enviarCsv<F>(nombre: string, columnas: [titulo: string, ver: (f: F) => unknown][], grupos: AsyncIterable<readonly F[]>): Response {
  const renglon = (v: unknown[]) => `${v.map(celda).join(",")}\r\n`;
  const de = new TextEncoder();
  const partes = (async function* () {
    // La marca del principio hace que Excel lea bien los acentos.
    yield de.encode(`\uFEFF${renglon(columnas.map(([t]) => t))}`);
    for await (const g of grupos) yield de.encode(g.map((f) => renglon(columnas.map(([, ver]) => ver(f)))).join(""));
  })();
  return new Response(ReadableStream.from(partes) as ReadableStream, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${nombre}.csv"` },
  });
}
