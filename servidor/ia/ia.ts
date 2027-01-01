import type { z } from "zod";
import type { Bd } from "../bd.js";
import type { Cifrado } from "../cifrado.js";
import { anunciar } from "../novedades.js";
import { ahoraEnMexico, ZONA } from "../tiempo.js";
import { type ClienteGoogle, FallaDeIA, type Peticion, type Respuesta } from "./google.js";

export const MODELO_TEXTO = "gemini-3.8-flash";
export const MODELO_IMAGEN = "gemini-nano-banana-3";
// Dólares por millón de tokens; lo que piensa se cobra como salida. Verificado el 1-ene-2027.
const TEXTO = { entrada: 1.5, salida: 7.5 };
// Una imagen de 2K.
export const COSTO_IMAGEN = 0.0504;

export type Uso = "copys" | "revision" | "fondo" | "respuesta" | "calificar" | "transcribir";
type Trabajo = { uso: Uso; usuario: string };
/** Quién aparece en el registro de gasto cuando nadie lo pidió. */
export const SOLA = "Automático";

/** La única puerta a la IA: pone la llave, respeta el tope del mes y anota lo que costó. */
export class IA {
  readonly #o: { bd: Bd; cifrado: Cifrado; google: ClienteGoogle };
  constructor(opciones: { bd: Bd; cifrado: Cifrado; google: ClienteGoogle }) {
    this.#o = opciones;
  }

  async estado(): Promise<{ activa: boolean; tope: number; gastado: number; mes: string }> {
    const { bd } = this.#o;
    const mes = ahoraEnMexico().dia.slice(0, 7);
    const [a] = await bd<{ activa: boolean; tope: number; gastado: number }[]>`
      select llave_cifrada is not null as activa, tope_usd::float8 as tope,
        (select coalesce(sum(costo_usd), 0)::float8 from consumos_ia where fecha >= (${`${mes}-01`}::timestamp at time zone ${ZONA})) as gastado
      from ajustes_ia`;
    return { ...a!, mes };
  }

  async guardarLlave(llave: string): Promise<void> {
    const { bd, cifrado, google } = this.#o;
    await google.comprobar(llave, [MODELO_TEXTO, MODELO_IMAGEN]);
    await bd`update ajustes_ia set llave_cifrada = ${cifrado.cifrar(llave)}`;
  }

  async #usar(t: Trabajo, p: Peticion, costo: (r: Respuesta) => number): Promise<Respuesta> {
    const { bd, cifrado, google } = this.#o;
    const [a] = await bd<{ llave_cifrada: string | null }[]>`select llave_cifrada from ajustes_ia`;
    if (!a?.llave_cifrada) throw new FallaDeIA("Falta la llave de Google. Un administrador la pone en Inteligencia artificial.");
    const e = await this.estado();
    if (e.gastado >= e.tope) throw new FallaDeIA(`Se alcanzó el tope de ${e.tope} dólares de este mes. Un administrador puede subirlo en Inteligencia artificial.`);
    const r = await google.generar(cifrado.descifrar(a.llave_cifrada), p);
    await bd`
      insert into consumos_ia (uso, modelo, entrada, salida, costo_usd, usuario)
      values (${t.uso}, ${p.modelo}, ${r.uso.entrada}, ${r.uso.salida}, ${costo(r).toFixed(5)}, ${t.usuario})`;
    if (e.gastado + costo(r) >= e.tope) {
      await anunciar(bd, { clave: `ia:tope:${e.mes}:${e.tope}`, tono: "ojo", titulo: "Se alcanzó el tope de la IA", texto: `Ya se gastaron los ${e.tope} dólares de este mes. Se detiene hasta el siguiente, o hasta que un administrador suba el tope.`, ruta: "/ia" });
    }
    return r;
  }

  /** Pide un resultado con forma fija y lo comprueba. */
  async pedir<T extends z.ZodType>(t: Trabajo, p: { sistema: string; texto: string; audio?: { datos: Buffer; mime: string }; pensar?: "low" | "medium"; esquema: Record<string, unknown>; forma: T }): Promise<z.output<T>> {
    const r = await this.#usar(t, {
      modelo: MODELO_TEXTO, sistema: p.sistema, texto: p.texto, pensar: p.pensar ?? "medium", maximo: 16_000, ...(p.audio ? { audio: p.audio } : {}),
      formato: { type: "text", mime_type: "application/json", schema: p.esquema },
    }, (x) => (x.uso.entrada * TEXTO.entrada + x.uso.salida * TEXTO.salida) / 1_000_000);
    let crudo: unknown;
    try {
      crudo = JSON.parse(r.texto ?? "");
    } catch { /* lo dice la forma */ }
    const leido = p.forma.safeParse(crudo);
    if (!leido.success) throw new FallaDeIA("La IA contestó algo incompleto. Vuelve a intentarlo.");
    return leido.data;
  }

  async imagen(t: Trabajo, texto: string, proporcion: string): Promise<{ datos: Buffer; mime: string }> {
    const r = await this.#usar(t, {
      modelo: MODELO_IMAGEN, texto, formato: { type: "image", mime_type: "image/jpeg", aspect_ratio: proporcion, image_size: "2K" },
    }, (x) => (x.imagen ? COSTO_IMAGEN : 0));
    if (!r.imagen) throw new FallaDeIA("La IA no devolvió una imagen. Cambia la indicación y vuelve a intentarlo.");
    return r.imagen;
  }
}
