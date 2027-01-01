import { conCandado } from "../bd.js";
import { abrirColibly } from "../colibly/cuenta.js";
import { FallaDeIA } from "../ia/google.js";
import { type IA, SOLA } from "../ia/ia.js";
import { MetaNoDisponible, MetaRechazo } from "../meta/cliente.js";
import { abrirApp } from "../meta/numeros.js";
import type { Conexiones } from "../salida.js";
import { guardarAdjunto, MAXIMO_RECIBIDO } from "./archivos.js";
import { tocarChat } from "./guardar.js";
import { calificar, transcribir } from "./ia.js";

const CANDADO = 72_005;
const CADA_MS = 60_000;
const INTENTOS = 5;
const POR_TURNO = 20;
// Se espera a que la persona termine de escribir.
const MINUTOS_DE_CALMA = 3;

/**
 * Lo que se hace con cada mensaje después de recibirlo: bajar su archivo de
 * Meta o de Colibly y, si un administrador lo encendió, transcribir las notas de voz y
 * calificar las conversaciones.
 */
export class Ayudante {
  readonly #o: Conexiones & { bdUrl: string; ia: IA; calma?: number };
  // Lo que la IA no pudo: no se vuelve a pagar hasta que haya algo nuevo.
  readonly #sinRemedio = new Set<string>();
  #reloj: NodeJS.Timeout | undefined;
  #trabajo: Promise<void> | undefined;
  #otra = false;
  #parando = false;

  constructor(opciones: Conexiones & { bdUrl: string; ia: IA; calma?: number }) {
    this.#o = opciones;
  }

  iniciar(): void {
    this.#reloj = setInterval(() => this.despertar(), CADA_MS);
    this.despertar();
  }

  async detener(): Promise<void> {
    this.#parando = true;
    clearInterval(this.#reloj);
    await this.#trabajo;
  }

  async esperar(): Promise<void> {
    while (this.#trabajo) await this.#trabajo;
  }

  despertar(): void {
    if (this.#parando) return;
    if (this.#trabajo) {
      this.#otra = true;
      return;
    }
    this.#otra = false;
    this.#trabajo = this.#turno().catch((error) => console.error("[ayudante]", error)).finally(() => {
      this.#trabajo = undefined;
      if (this.#otra) this.despertar();
    });
  }

  async #turno(): Promise<void> {
    const { bd } = this.#o;
    const pendientes = () => bd<{ id: string; medio: string; archivo: string | null; numero_id: string; telefono: string; app: number | null }[]>`
      select m.id, m.medio, m.archivo, m.numero_id, m.telefono, n.app from mensajes m join numeros n on n.id = m.numero_id left join meta_apps a on a.id = n.app left join colibly c on n.via = 'colibly'
      where m.medio is not null and m.adjunto is null and m.intentos < ${INTENTOS} and coalesce(a.problema, c.problema) is null and m.recibido_en > now() - interval '7 days'
        and now() >= m.recibido_en + make_interval(mins => m.intentos * m.intentos * 5)
      order by m.recibido_en desc limit ${POR_TURNO}`;
    const [[ajustes], hay] = await Promise.all([
      bd<{ calificar_desde: Date | null; transcribir_desde: Date | null }[]>`select calificar_desde, transcribir_desde from ajustes_ia where llave_cifrada is not null`,
      pendientes(),
    ]);
    const { calificar_desde: calificarDesde = null, transcribir_desde: transcribirDesde = null } = ajustes ?? {};
    if (!hay.length && !calificarDesde && !transcribirDesde) return;
    await conCandado(this.#o.bdUrl, CANDADO, async () => {
      for (const m of await pendientes()) {
        if (this.#parando) return;
        await this.#bajar(m);
      }
      if (transcribirDesde) {
        const audios = await bd<{ id: string }[]>`
          select id from mensajes where entra and tipo = 'audio' and adjunto is not null and transcripcion is null and recibido_en >= ${transcribirDesde} and recibido_en > now() - interval '3 days'
          order by recibido_en desc limit ${POR_TURNO}`;
        if (!(await this.#conIA(audios.map((a) => [a.id, () => transcribir(this.#o, a.id, SOLA)])))) return;
      }
      if (calificarDesde) {
        const chats = await bd<{ numero_id: string; telefono: string; entro_en: Date }[]>`
          select c.numero_id, c.telefono, c.entro_en from conversaciones c left join calificaciones k using (numero_id, telefono)
          where c.entro_en >= ${calificarDesde} and c.entro_en > now() - interval '3 days' and c.entro_en <= now() - make_interval(secs => ${(this.#o.calma ?? MINUTOS_DE_CALMA) * 60})
            and (k.hasta is null or k.hasta < c.entro_en) and not exists (select 1 from bloqueos b where b.telefono = c.telefono and b.activo)
          order by c.entro_en desc limit ${POR_TURNO}`;
        await this.#conIA(chats.map((c) => [`${c.numero_id}:${c.telefono}:${c.entro_en.getTime()}`, () => calificar(this.#o, c.numero_id, c.telefono, null)]));
      }
    });
  }

  async #bajar(m: { id: string; medio: string; archivo: string | null; numero_id: string; telefono: string; app: number | null }): Promise<void> {
    const { bd, cifrado, meta, colibly } = this.#o;
    const a = m.app === null ? null : await abrirApp(bd, cifrado, m.app);
    const c = m.app === null ? await abrirColibly(bd, cifrado) : null;
    if (!a && !c) return;
    try {
      const { mime, bytes } = await (a ? meta.bajar(a.token, m.medio, MAXIMO_RECIBIDO) : colibly.bajar(c!.llave, m.medio, MAXIMO_RECIBIDO));
      const adjunto = await guardarAdjunto(bd, { mime, nombre: m.archivo, bytes });
      await bd`update mensajes set adjunto = ${adjunto} where id = ${m.id}`;
    } catch (error) {
      if (!(error instanceof MetaRechazo) && !(error instanceof MetaNoDisponible)) throw error;
      // Un rechazo no se arregla repitiendo: ya venció o es demasiado grande.
      await bd`update mensajes set intentos = ${error instanceof MetaRechazo && !error.tokenMalo ? INTENTOS : bd`intentos + 1`} where id = ${m.id}`;
    }
    await tocarChat(bd, m.numero_id, m.telefono);
  }

  /** Hace cada encargo una vez. false si conviene dejar la IA para el siguiente turno. */
  async #conIA(encargos: [clave: string, hacer: () => Promise<boolean>][]): Promise<boolean> {
    for (const [clave, hacer] of encargos) {
      if (this.#parando) return false;
      if (this.#sinRemedio.has(clave)) continue;
      const e = await this.#o.ia.estado();
      if (!e.activa || e.gastado >= e.tope) return false;
      try {
        if (!(await hacer())) this.#sinRemedio.add(clave);
      } catch (error) {
        if (!(error instanceof FallaDeIA)) throw error;
        if (error.llaveMala || error.pasajera) return false;
        this.#sinRemedio.add(clave);
      }
    }
    return true;
  }
}
