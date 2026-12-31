import type postgres from "postgres";
import { type Bd, conCandado } from "../bd.js";
import { ahoraEnMexico, diaHabil, sumarDias } from "../tiempo.js";
import { leerExpedientes } from "./expedientes.js";
import { type Ajustes, type Decision, decidir, type Motivo, TEXTO_SENAL } from "./reglas.js";
import { normalizar } from "./telefono.js";

const CANDADO_CALCULO = 72_003;
const CONTACTOS_POR_LOTE = 5000;
const CLAVES_POR_LOTE = 1500;
// Los cálculos corren en el mismo proceso que atiende las pantallas.
const MS_SEGUIDOS = 25;

export interface Resumen {
  contactos: number;
  telefonos: number;
  enFila: number;
  motivos: Partial<Record<Motivo, number>>;
  /** Teléfonos en la fila por turno, sin contar los adelantados. */
  turnos: Record<string, number>;
  adelantados: number;
}

export interface FilaAjustes {
  por_dia: number;
  meses_ya_compro: number | null;
  meses_no_interesa: number | null;
  meses_lead_viejo: number | null;
  enfoque: string[];
}

export const leerAjustes = async (bd: postgres.ISql<{}>): Promise<FilaAjustes> =>
  (await bd<FilaAjustes[]>`select por_dia, meses_ya_compro, meses_no_interesa, meses_lead_viejo, enfoque from ajustes`)[0]!;

export const paraReglas = (a: FilaAjustes): Ajustes => ({
  mesesYaCompro: a.meses_ya_compro, mesesNoInteresa: a.meses_no_interesa, mesesLeadViejo: a.meses_lead_viejo,
});

const respirar = () => new Promise<void>((listo) => setImmediate(listo));

/**
 * Aplica las reglas a todos los teléfonos y arma la lista del día. Vuelve a
 * calcular sola cuando termina una descarga o cambia el día.
 */
export class Calculadora {
  readonly #o: { bd: Bd; bdUrl: string; cadaMs?: number; ahora?: () => Date };
  #reloj: NodeJS.Timeout | undefined;
  #trabajo: Promise<void> | undefined;
  #parando = false;

  constructor(opciones: { bd: Bd; bdUrl: string; cadaMs?: number; ahora?: () => Date }) {
    this.#o = opciones;
  }

  iniciar(): void {
    this.#reloj = setInterval(() => this.despertar(), this.#o.cadaMs ?? 20_000);
    this.despertar();
  }

  /** Deja un cálculo en espera, si no hay uno ya. */
  async pedir(): Promise<void> {
    await this.#o.bd`insert into calculos default values on conflict do nothing`;
    this.despertar();
  }

  despertar(): void {
    if (this.#parando || this.#trabajo) return;
    this.#trabajo = this.#turno()
      .catch((error) => console.error("[calculo]", error))
      .finally(() => {
        this.#trabajo = undefined;
      });
  }

  async detener(): Promise<void> {
    this.#parando = true;
    clearInterval(this.#reloj);
    await this.#trabajo;
  }

  async esperar(): Promise<void> {
    while (this.#trabajo) await this.#trabajo;
  }

  /** El día de hoy según el mismo reloj con el que se calcula. */
  hoy(): string {
    return ahoraEnMexico(this.#o.ahora?.()).dia;
  }

  async #turno(): Promise<void> {
    // Otro cálculo pudo quedar en espera mientras corría el anterior.
    while (!this.#parando && (await this.#hayPendiente())) {
      if (!(await conCandado(this.#o.bdUrl, CANDADO_CALCULO, () => this.#correr()))) return;
    }
  }

  async #hayPendiente(): Promise<boolean> {
    const { bd } = this.#o;
    // A media descarga los datos están incompletos: se espera a que termine.
    const [descarga] = await bd`select 1 from descargas where estado in ('pendiente', 'en_curso')`;
    if (descarga) return false;
    await bd`
      insert into calculos (estado)
      select 'pendiente' where exists (select 1 from descargas where estado = 'terminada') and not exists (
        select 1 from calculos where estado in ('pendiente', 'en_curso')
          or (coalesce(dia, ${this.hoy()}::date) >= ${this.hoy()}::date
            and coalesce(iniciado_en, creado_en) >= (select max(terminado_en) from descargas where estado = 'terminada')))
      on conflict do nothing`;
    const [hay] = await bd`select 1 from calculos where estado in ('pendiente', 'en_curso')`;
    return hay !== undefined;
  }

  async #correr(): Promise<void> {
    const { bd } = this.#o;
    // Con el candado en mano, uno "en curso" es de un proceso que murió.
    await bd`delete from telefonos where calculo_id in (select id from calculos where estado in ('en_curso', 'fallido'))`;
    await bd`update calculos set estado = 'fallido', error = 'Se interrumpió por un reinicio.', terminado_en = now() where estado = 'en_curso'`;
    await bd`insert into calculos default values on conflict do nothing`;
    const [c] = await bd<{ id: number }[]>`
      update calculos set estado = 'en_curso', iniciado_en = now() where estado = 'pendiente' returning id`;
    if (!c) return;
    try {
      const terminado = await this.#calcular(c.id);
      if (!terminado) await bd`update calculos set estado = 'pendiente', iniciado_en = null, avance = 0 where id = ${c.id}`;
    } catch (error) {
      console.error("[calculo]", c.id, error);
      await bd`
        update calculos set estado = 'fallido', terminado_en = now(),
          error = 'Ocurrió un error interno al aplicar las reglas. Revisa el registro del contenedor.' where id = ${c.id}`;
      await bd`delete from telefonos where calculo_id = ${c.id}`;
    }
  }

  async #calcular(id: number): Promise<boolean> {
    const { bd } = this.#o;
    const hoy = this.hoy();
    const ajustes = await leerAjustes(bd);
    const reglas = paraReglas(ajustes);
    const cobertura = await this.#cobertura();
    await bd`
      update calculos set dia = ${hoy}, ajustes = ${bd.json(ajustes as unknown as postgres.JSONValue)}, contactos_desde = ${cobertura.contactos_desde},
        notas_desde = ${cobertura.notas_desde}, datos_hasta = ${cobertura.datos_hasta} where id = ${id}`;

    if (!(await this.#asignarClaves())) return false;

    const [t] = await bd<{ n: number }[]>`select count(distinct k.clave)::int as n from claves k join contactos c on c.id = k.contacto_id and not c.ausente`;
    const resumen: Resumen = { contactos: 0, telefonos: 0, enFila: 0, motivos: {}, turnos: {}, adelantados: 0 };
    let desde = "";
    let hechas = 0;
    let avance = 0;
    for (;;) {
      if (this.#parando) return false;
      const claves = (await bd<{ clave: string }[]>`
        select distinct clave from claves where clave > ${desde} order by clave limit ${CLAVES_POR_LOTE}`).map((f) => f.clave);
      if (!claves.length) break;
      desde = claves.at(-1)!;
      const expedientes = await leerExpedientes(bd, claves);
      const filas: postgres.JSONValue[] = [];
      const bajas: { telefono: string; nota: string | null }[] = [];
      let corte = performance.now();
      for (const [clave, x] of expedientes) {
        const d = decidir(x, hoy, reglas);
        const telefono = x.problema ? null : clave;
        const adelantado = d.turno !== null && d.registro.familia !== null && ajustes.enfoque.includes(d.registro.familia);
        const contacto = x.contactos.find((c) => c.id === d.registro.contacto_id) ?? x.contactos[0]!;
        filas.push({
          clave, telefono, contacto_id: contacto.id, nombre: contacto.nombre, contactos: x.contactos.length, tipo: d.tipo, registro: { ...d.registro },
          familia: d.registro.familia, esfera: d.registro.esfera, dia: d.registro.dia, turno: d.turno, adelantado, motivo: d.razones[0]?.motivo ?? null,
          razones: d.razones.map((r) => ({ ...r })), libre: d.libre,
        });
        contar(resumen, d, x.contactos.length, telefono !== null, adelantado);
        const baja = d.razones.find((r) => r.motivo === "no_contactar");
        if (telefono && baja && !x.bloqueo?.activo) bajas.push({ telefono, nota: baja.nota });
        if (performance.now() - corte > MS_SEGUIDOS) {
          await respirar();
          corte = performance.now();
        }
      }
      if (filas.length) {
        await bd`
          insert into telefonos (calculo_id, clave, telefono, contacto_id, nombre, contactos, tipo, registro, familia, esfera, dia, turno, adelantado, motivo, razones, libre)
          select ${id}::int, x.* from jsonb_to_recordset(${bd.json(filas)}::jsonb) as x(
            clave text, telefono text, contacto_id text, nombre text, contactos int, tipo text, registro jsonb, familia text, esfera text, dia date,
            turno smallint, adelantado boolean, motivo text, razones jsonb, libre date)`;
      }
      if (bajas.length) {
        await bd`
          insert into bloqueos (telefono, activo, origen, detalle, nota)
          select x.telefono, true, 'nota', ${TEXTO_SENAL.no_contactar}::text, x.nota from jsonb_to_recordset(${bd.json(bajas)}::jsonb) as x(telefono text, nota text)
          on conflict (telefono) do update set activo = true, origen = 'nota', detalle = excluded.detalle, nota = excluded.nota, cambiado_en = now()`;
      }
      hechas += claves.length;
      const nuevo = Math.min(99, Math.floor((100 * hechas) / Math.max(1, t!.n)));
      if (nuevo > avance) await bd`update calculos set avance = ${(avance = nuevo)} where id = ${id}`;
    }

    await bd.begin(async (tx) => {
      const dia = diaHabil(hoy);
      await tx`delete from listas where dia = ${dia}`;
      await tx`insert into listas (dia, calculo_id) values (${dia}, ${id})`;
      await tx`
        insert into lista_telefonos (dia, telefono, posicion, contacto_id, nombre, tipo, registro, turno)
        select ${dia}::date, telefono, row_number() over (order by adelantado desc, turno, dia desc nulls last, clave), contacto_id, nombre, tipo, registro, turno
        from telefonos where calculo_id = ${id} and turno is not null
        order by adelantado desc, turno, dia desc nulls last, clave limit ${ajustes.por_dia}`;
      await tx`
        update calculos set estado = 'terminado', terminado_en = now(), avance = 100, resumen = ${tx.json(resumen as unknown as postgres.JSONValue)}
        where id = ${id}`;
    });
    await bd`delete from telefonos where calculo_id <> ${id}`;
    await bd`analyze telefonos`;
    return true;
  }

  /** Normaliza el teléfono de cada contacto. Solo escribe los que cambiaron. */
  async #asignarClaves(): Promise<boolean> {
    const { bd } = this.#o;
    let desde = "";
    for (;;) {
      if (this.#parando) return false;
      const lote = await bd<{ id: string; telefono: string | null; telefono_alterno: string | null }[]>`
        select id, telefono, telefono_alterno from contactos where id > ${desde} order by id limit ${CONTACTOS_POR_LOTE}`;
      if (!lote.length) return true;
      desde = lote.at(-1)!.id;
      const filas = lote.map((c) => {
        const t = normalizar(c.telefono, c.telefono_alterno);
        return "telefono" in t
          ? { contacto_id: c.id, clave: t.telefono, problema: null, alterno: t.alterno }
          : { contacto_id: c.id, clave: `c:${c.id}`, problema: t.problema, alterno: false };
      });
      await bd`
        insert into claves (contacto_id, clave, problema, alterno)
        select * from jsonb_to_recordset(${bd.json(filas)}::jsonb) as x(contacto_id text, clave text, problema text, alterno boolean)
        on conflict (contacto_id) do update set clave = excluded.clave, problema = excluded.problema, alterno = excluded.alterno
        where (claves.clave, claves.problema, claves.alterno) is distinct from (excluded.clave, excluded.problema, excluded.alterno)`;
      await respirar();
    }
  }

  /** Desde qué día hay datos sin huecos, contando hacia atrás desde el último. */
  async #cobertura(): Promise<{ contactos_desde: string | null; notas_desde: string | null; datos_hasta: string | null }> {
    const { bd } = this.#o;
    const dias = async (conNotas: boolean) =>
      (await bd<{ desde: string; hasta: string }[]>`
        select desde::text, hasta::text from descarga_ventanas where estado = 'lista' ${conNotas ? bd`and con_notas` : bd``} order by hasta desc, desde`);
    const corrido = (tramos: { desde: string; hasta: string }[]) => {
      let desde = tramos[0]?.desde ?? null;
      for (const t of tramos) {
        if (desde === null || t.hasta < sumarDias(desde, -1)) break;
        if (t.desde < desde) desde = t.desde;
      }
      return desde;
    };
    const [todos, notas] = await Promise.all([dias(false), dias(true)]);
    return { contactos_desde: corrido(todos), notas_desde: corrido(notas), datos_hasta: notas[0]?.hasta ?? null };
  }
}

function contar(r: Resumen, d: Decision, contactos: number, conTelefono: boolean, adelantado: boolean): void {
  r.contactos += contactos;
  if (conTelefono) r.telefonos++;
  const motivo = d.razones[0]?.motivo;
  if (motivo) r.motivos[motivo] = (r.motivos[motivo] ?? 0) + 1;
  else {
    r.enFila++;
    if (adelantado) r.adelantados++;
    else r.turnos[d.turno!] = (r.turnos[d.turno!] ?? 0) + 1;
  }
}
