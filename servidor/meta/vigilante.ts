import { type Bd, conCandado } from "../bd.js";
import type { Cifrado } from "../cifrado.js";
import { type ClienteMeta, MetaNoDisponible, MetaRechazo } from "./cliente.js";
import { abrirApp, revisarNumero } from "./numeros.js";

const CANDADO = 72_004;
const CADA_MS = 10 * 60_000;
const HORAS_ENTRE_REVISIONES = 1;

/**
 * Mantiene al día la calidad, el límite y el estado de cada número: cada hora,
 * y enseguida cuando Meta avisa de un cambio.
 */
export class Vigilante {
  readonly #o: { bd: Bd; bdUrl: string; cifrado: Cifrado; meta: ClienteMeta };
  readonly #urgentes = new Set<string>();
  #reloj: NodeJS.Timeout | undefined;
  #trabajo: Promise<void> | undefined;
  #parando = false;

  constructor(opciones: { bd: Bd; bdUrl: string; cifrado: Cifrado; meta: ClienteMeta }) {
    this.#o = opciones;
  }

  iniciar(): void {
    this.#reloj = setInterval(() => this.#despertar(), CADA_MS);
    this.#despertar();
  }

  /** Cuentas de WhatsApp que se vuelven a leer ya. */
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
    if (!(await buscar()).length) return;
    await conCandado(this.#o.bdUrl, CANDADO, async () => {
      for (const n of await buscar()) {
        if (this.#parando) return;
        await this.#revisarNumero(n);
      }
    });
  }

  async #revisarNumero(n: { id: string; app: number }): Promise<void> {
    const { bd, cifrado, meta } = this.#o;
    const a = await abrirApp(bd, cifrado, n.app);
    if (!a) return;
    try {
      await revisarNumero({ bd, meta }, a.token, n.id);
    } catch (error) {
      if (!(error instanceof MetaRechazo) && !(error instanceof MetaNoDisponible)) throw error;
      if (error instanceof MetaRechazo && error.tokenMalo) await bd`update meta_apps set problema = ${error.message} where id = ${n.app}`;
      else await bd`update numeros set problema = ${error.message}, revisado_en = now() where id = ${n.id}`;
    }
  }
}
