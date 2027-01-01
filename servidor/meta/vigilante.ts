import { type Bd, conCandado } from "../bd.js";
import { abrirColibly, refrescarColibly } from "../colibly/cuenta.js";
import { anunciar } from "../novedades.js";
import { ahoraEnMexico } from "../tiempo.js";
import type { Conexiones } from "../salida.js";
import { MetaNoDisponible, MetaRechazo } from "./cliente.js";
import { abrirApp, revisarNumero } from "./numeros.js";
import { refrescarPlantillas } from "./plantillas.js";

const CANDADO = 72_004;
const CADA_MS = 10 * 60_000;
const HORAS_ENTRE_REVISIONES = 1;
export const COLIBLY = "colibly";

interface ComoEsta { nombre: string; estado: string | null; calidad: string | null; revisado_en: Date | null }
export const comoEsta = async (bd: Bd, id: string) => (await bd<ComoEsta[]>`select coalesce(alias, nombre, telefono) as nombre, estado, calidad, revisado_en from numeros where id = ${id}`)[0];
const DICHO: Record<string, string> = {
  DISCONNECTED: "quedó desconectado", FLAGGED: "fue señalado por Meta por su calidad", RESTRICTED: "fue restringido por Meta", RATE_LIMITED: "se detuvo por exceso de envíos", BANNED: "fue bloqueado por Meta", ERROR: "dejó de funcionar en Colibly",
};
const PEOR: Record<string, number> = { YELLOW: 1, RED: 2 };

/** Avisa si el número empeoró o se recuperó desde la última vez que se leyó. */
export async function anunciarCambio(bd: Bd, id: string, a: ComoEsta | undefined, d: ComoEsta | undefined): Promise<void> {
  if (!a?.revisado_en || !d) return;
  const anuncio = (que: string, tono: "bien" | "ojo" | "mal", titulo: string, texto: string) => anunciar(bd, { clave: `numero:${id}:${que}:${ahoraEnMexico().dia}`, tono, titulo, texto, ruta: "/numeros" });
  if (a.estado !== d.estado) {
    const mal = DICHO[d.estado ?? ""];
    if (mal) await anuncio(d.estado!, "mal", `${d.nombre} ${mal}`, "Revísalo antes de seguir usándolo.");
    else if (d.estado === "CONNECTED" && DICHO[a.estado ?? ""]) await anuncio("CONNECTED", "bien", `${d.nombre} volvió a estar conectado`, "Ya aparece en orden.");
  }
  if ((PEOR[d.calidad ?? ""] ?? 0) > (PEOR[a.calidad ?? ""] ?? 0)) {
    await anuncio(d.calidad!, d.calidad === "RED" ? "mal" : "ojo", `Bajó la calidad de ${d.nombre}`, "La gente está bloqueando o reportando sus mensajes. Conviene bajar el ritmo y cambiar el mensaje.");
  }
}

/**
 * Mantiene al día la calidad, el límite y el estado de cada número y de las
 * plantillas: cada hora, y enseguida cuando Meta avisa de un cambio.
 */
export class Vigilante {
  readonly #o: Conexiones & { bdUrl: string };
  readonly #urgentes = new Set<string>();
  #reloj: NodeJS.Timeout | undefined;
  #trabajo: Promise<void> | undefined;
  #parando = false;

  constructor(opciones: Conexiones & { bdUrl: string }) {
    this.#o = opciones;
  }

  iniciar(): void {
    this.#reloj = setInterval(() => this.#despertar(), CADA_MS);
    this.#despertar();
  }

  /** Cuentas de WhatsApp que se vuelven a leer ya; COLIBLY para la de Colibly. */
  revisar(wabas: string[]): void {
    if (!wabas.length) return;
    for (const w of wabas) this.#urgentes.add(w);
    this.#despertar();
  }

  async detener(): Promise<void> {
    this.#parando = true;
    clearInterval(this.#reloj);
    await this.#trabajo;
  }

  async esperar(): Promise<void> {
    while (this.#trabajo) await this.#trabajo;
  }

  #despertar(): void {
    if (this.#parando || this.#trabajo) return;
    this.#trabajo = this.#turno()
      .catch((error) => console.error("[meta]", error))
      .finally(() => {
        this.#trabajo = undefined;
        if (this.#urgentes.size) this.#despertar();
      });
  }

  async #turno(): Promise<void> {
    const urgentes = [...this.#urgentes];
    this.#urgentes.clear();
    const { bd } = this.#o;
    const buscar = () => bd<{ id: string; app: number; waba_id: string }[]>`
      select n.id, n.app, n.waba_id from numeros n join meta_apps a on a.id = n.app
      where n.activo and a.problema is null
        and (n.waba_id = any(${urgentes}::text[]) or n.revisado_en is null or n.revisado_en < now() - make_interval(hours => ${HORAS_ENTRE_REVISIONES}))`;
    const tocaColibly = async () => (await bd`
      select 1 from colibly c where c.problema is null and exists (
        select 1 from numeros n where n.via = 'colibly' and n.activo and (${urgentes.includes(COLIBLY)} or n.revisado_en is null or n.revisado_en < now() - make_interval(hours => ${HORAS_ENTRE_REVISIONES})))`).length > 0;
    if (!(await buscar()).length && !(await tocaColibly())) return;
    await conCandado(this.#o.bdUrl, CANDADO, async () => {
      if (await tocaColibly()) await this.#revisarColibly();
      const numeros = await buscar();
      for (const n of numeros) {
        if (this.#parando) return;
        await this.#revisar(n.app, n.id, async (token) => {
          const antes = await comoEsta(bd, n.id);
          await revisarNumero({ bd, meta: this.#o.meta }, token, n.id);
          await anunciarCambio(bd, n.id, antes, await comoEsta(bd, n.id));
        });
      }
      // Una sola vez por cuenta, aunque tenga varios números.
      for (const n of new Map(numeros.map((x) => [x.waba_id, x])).values()) {
        if (this.#parando) return;
        await this.#revisar(n.app, n.id, (token) => refrescarPlantillas(bd, this.#o.meta, token, n.waba_id));
      }
    });
  }

  async #revisarColibly(): Promise<void> {
    const { bd, cifrado } = this.#o;
    const c = await abrirColibly(bd, cifrado);
    if (!c) return;
    const suyos = (await bd<{ id: string }[]>`select id from numeros where via = 'colibly' and activo`).map((n) => n.id);
    const antes = await Promise.all(suyos.map((id) => comoEsta(bd, id)));
    try {
      await refrescarColibly(this.#o, c.llave);
    } catch (error) {
      if (!(error instanceof MetaRechazo) && !(error instanceof MetaNoDisponible)) throw error;
      if (error instanceof MetaRechazo && error.tokenMalo) {
        await bd`update colibly set problema = ${error.message}`;
        await anunciar(bd, { clave: `colibly:llave:${ahoraEnMexico().dia}`, tono: "mal", titulo: "Colibly rechazó la llave", texto: `${error.message} Mientras tanto no se puede enviar ni contestar por ahí.`, ruta: "/numeros" });
      } else await bd`update numeros set problema = ${error.message}, revisado_en = now() where via = 'colibly' and activo`;
      return;
    }
    for (const [i, id] of suyos.entries()) await anunciarCambio(bd, id, antes[i], await comoEsta(bd, id));
  }

  async #revisar(app: number, numero: string, hacer: (token: string) => Promise<void>): Promise<void> {
    const { bd, cifrado } = this.#o;
    const a = await abrirApp(bd, cifrado, app);
    if (!a) return;
    try {
      await hacer(a.token);
    } catch (error) {
      if (!(error instanceof MetaRechazo) && !(error instanceof MetaNoDisponible)) throw error;
      if (error instanceof MetaRechazo && error.tokenMalo) {
        await bd`update meta_apps set problema = ${error.message} where id = ${app}`;
        await anunciar(bd, { clave: `app:${app}:token:${ahoraEnMexico().dia}`, tono: "mal", titulo: "Meta rechazó el token", texto: `${error.message} Mientras tanto no se puede contestar ni bajar archivos.`, ruta: "/numeros" });
      } else await bd`update numeros set problema = ${error.message}, revisado_en = now() where id = ${numero}`;
    }
  }
}
