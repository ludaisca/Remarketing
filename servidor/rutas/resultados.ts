import { Hono } from "hono";
import type { Fragment } from "postgres";
import { z } from "zod";
import type { Bd } from "../bd.js";
import { DIAS_COMPARACION } from "../envios/comparacion.js";
import { contraElResto, contraSinMensaje, diferencia, franja, type Parte } from "../resultados/estadistica.js";
import { comproDesde, cotizoDesde, DIAS_COTIZACION, DIAS_VENTA, HORAS_PARA_CONTESTAR, senales } from "../resultados/senales.js";
import type { Entorno } from "../sesion.js";
import { ahoraEnMexico, esDia, sumarDias } from "../tiempo.js";
import { enviarCsv, validar } from "./comun.js";

const dia = z.string().refine((d) => !d || esDia(d), "Esa fecha no es válida.").optional();
const periodo = z.object({ desde: dia, hasta: dia });
const DIMENSIONES = ["mensaje", "equipo", "numero", "esfera", "tipo"] as const;
type Dimension = (typeof DIMENSIONES)[number];
const SEMANAS = 53;

interface Cifras {
  intentos: number; mandados: number; entregados: number; leidos: number; fallidos: number; respondieron: number; bajas: number; interesados: number; cotizaron: number; compraron: number;
  /** Entregados desde que la IA lee el interés: los demás no se pudieron medir. */
  medidos: number; medidos_interesados: number;
  /** Bajas de quien sí recibió el mensaje. */
  bajas_al_recibir: number;
  /** Entregados que ya cumplieron el plazo, y cuántos de ellos lo hicieron. */
  listos_cotizar: number; listos_cotizaron: number; listos_comprar: number; listos_compraron: number;
  /** Respuestas que había que atender, las que se atendieron a tiempo y las que todavía están en plazo. */
  por_atender: number; a_tiempo: number; en_plazo: number;
}

/** Qué se mide de cada renglón al comparar: cuántos lo hicieron, de cuántos. */
const METRICAS = {
  respondieron: (c: Cifras): Parte => ({ x: c.respondieron, n: c.entregados }),
  interesados: (c: Cifras): Parte => ({ x: c.medidos_interesados, n: c.medidos }),
  cotizaron: (c: Cifras): Parte => ({ x: c.listos_cotizaron, n: c.listos_cotizar }),
  compraron: (c: Cifras): Parte => ({ x: c.listos_compraron, n: c.listos_comprar }),
  bajas: (c: Cifras): Parte => ({ x: c.bajas_al_recibir, n: c.entregados }),
  fallidos: (c: Cifras): Parte => ({ x: c.fallidos, n: c.intentos }),
};
export type Metrica = keyof typeof METRICAS;

/** Del mensaje a la venta: qué pasó con cada envío, qué funciona mejor y si escribir sirve. */
export function rutasResultados({ bd, ahora }: { bd: Bd; ahora: () => Date }): Hono<Entorno> {
  const app = new Hono<Entorno>();
  const s = senales(bd);

  /** Hasta qué día se conocen las cotizaciones y los pedidos. */
  const leerCorte = async (): Promise<string | null> => (await bd<{ d: string | null }[]>`select datos_hasta::text as d from calculos where estado = 'terminado' order by id desc limit 1`)[0]?.d ?? null;
  const delPeriodo = (q: z.output<typeof periodo>, dia: Fragment): Fragment => bd`${q.desde ? bd`${dia} >= ${q.desde}` : bd`true`} and ${q.hasta ? bd`${dia} <= ${q.hasta}` : bd`true`}`;

  // Un renglón por envío con lo que pasó después, y sobre eso se suma.
  const hechos = (q: z.output<typeof periodo>, corte: string | null): Fragment => bd`
    select e.id, e.dia, e.numero_id, e.plantilla, e.plantilla_colibly, e.tipo, e.registro, ${s.mandado()} as mandado, ${s.entregado()} as entregado, ${s.leido()} as leido, ${s.fallo()} as fallo,
      ${s.respondio()} as respondio, ${s.baja()} as baja, ${s.interesado()} as interesado, e.creado_en >= (select calificar_desde from ajustes_ia) as medido,
      ${s.cotizo()} as cotizo, e.dia + ${DIAS_COTIZACION}::int <= ${corte}::date as listo_cotizar, ${s.compro()} as compro, e.dia + ${DIAS_VENTA}::int <= ${corte}::date as listo_comprar,
      a.id is not null as por_atender, a.contestaron < a.escribio + ${HORAS_PARA_CONTESTAR}::int * interval '1 hour' as a_tiempo, a.contestaron is null and a.escribio > ${ahora()}::timestamptz - ${HORAS_PARA_CONTESTAR}::int * interval '1 hour' as en_plazo
    from envios e left join mensajes m on m.id = e.mensaje left join ${s.atencion()} a on a.id = e.id where ${delPeriodo(q, bd`e.dia`)}`;
  const SUMAS = bd`
    count(*)::int as intentos, count(*) filter (where mandado)::int as mandados, count(*) filter (where entregado)::int as entregados, count(*) filter (where leido)::int as leidos, count(*) filter (where fallo)::int as fallidos,
    count(*) filter (where respondio)::int as respondieron, count(*) filter (where baja)::int as bajas, count(*) filter (where interesado)::int as interesados, count(*) filter (where entregado and medido)::int as medidos,
    count(*) filter (where entregado and medido and interesado)::int as medidos_interesados, count(*) filter (where entregado and baja)::int as bajas_al_recibir,
    count(*) filter (where cotizo)::int as cotizaron, count(*) filter (where entregado and listo_cotizar)::int as listos_cotizar, count(*) filter (where listo_cotizar and cotizo)::int as listos_cotizaron,
    count(*) filter (where compro)::int as compraron, count(*) filter (where entregado and listo_comprar)::int as listos_comprar, count(*) filter (where listo_comprar and compro)::int as listos_compraron,
    count(*) filter (where por_atender)::int as por_atender, count(*) filter (where a_tiempo)::int as a_tiempo, count(*) filter (where en_plazo)::int as en_plazo`;

  /**
   * A quienes se les escribió contra a quienes no. Cada teléfono cuenta una vez,
   * desde la primera vez que le tocó, y se incluye a quien no le llegó el
   * mensaje: en el otro grupo también los hay y no se sabe quiénes son.
   */
  const compararGrupos = async (corte: string | null) => {
    const [g] = await bd<{ desde: string | null; con: number; sin: number; con_cot: number; con_cot_x: number; sin_cot: number; sin_cot_x: number; con_ven: number; con_ven_x: number; sin_ven: number; sin_ven_x: number }[]>`
      with entradas as (
        select telefono, dia, creado_en, true as con from envios union all select telefono, dia, creado_en, false from comparacion
      ), primeras as (select distinct on (telefono) * from entradas order by telefono, creado_en),
      grupo as (
        select p.con, p.dia + ${DIAS_COTIZACION}::int <= ${corte}::date as cot, p.dia + ${DIAS_VENTA}::int <= ${corte}::date as ven,
          ${cotizoDesde(bd)} as cotizo, ${comproDesde(bd)} as compro
        from primeras p where p.dia >= (select min(dia) from comparacion)
      )
      select (select min(dia)::text from comparacion) as desde, count(*) filter (where con)::int as con, count(*) filter (where not con)::int as sin,
        count(*) filter (where con and cot)::int as con_cot, count(*) filter (where con and cot and cotizo)::int as con_cot_x, count(*) filter (where not con and cot)::int as sin_cot, count(*) filter (where not con and cot and cotizo)::int as sin_cot_x,
        count(*) filter (where con and ven)::int as con_ven, count(*) filter (where con and ven and compro)::int as con_ven_x, count(*) filter (where not con and ven)::int as sin_ven, count(*) filter (where not con and ven and compro)::int as sin_ven_x
      from grupo`;
    const medir = (con: Parte, sin: Parte, plazo: number) => ({
      con, sin, plazo, veredicto: contraSinMensaje(con, sin), diferencia: diferencia(con, sin), primera: g!.desde && sumarDias(g!.desde, plazo),
    });
    return {
      desde: g!.desde, con: g!.con, sin: g!.sin, dias: DIAS_COMPARACION,
      cotizaron: medir({ x: g!.con_cot_x, n: g!.con_cot }, { x: g!.sin_cot_x, n: g!.sin_cot }, DIAS_COTIZACION),
      compraron: medir({ x: g!.con_ven_x, n: g!.con_ven }, { x: g!.sin_ven_x, n: g!.sin_ven }, DIAS_VENTA),
    };
  };

  app.get("/", async (c) => {
    const q = validar(periodo, c.req.query());
    const corte = await leerCorte();
    const [[total], grupos, [x]] = await Promise.all([
      bd<Cifras[]>`select ${SUMAS} from (${hechos(q, corte)}) h`, compararGrupos(corte),
      bd<{ primero: string | null; midiendo: boolean; comparacion: number }[]>`select (select min(dia)::text from envios) as primero, (select calificar_desde is not null from ajustes_ia) as midiendo, comparacion from ajustes_envios`,
    ]);
    return c.json({ hoy: ahoraEnMexico(ahora()).dia, datos_hasta: corte, primero: x!.primero, midiendo: x!.midiendo, total, grupo: { ...grupos, porcentaje: x!.comparacion } });
  });

  // --- Qué funciona mejor ---

  const clave: Record<Dimension, () => Fragment> = {
    mensaje: () => bd`coalesce('m' || h.plantilla, 'c' || h.plantilla_colibly)`, equipo: () => bd`h.registro->>'familia'`, numero: () => bd`h.numero_id`, esfera: () => bd`h.registro->>'esfera'`,
    tipo: () => bd`case when h.tipo <> 'oportunidad' then h.tipo when lower(h.registro->>'fase') in ('negociación', 'negociacion', 'decisión en proceso', 'decision en proceso') then 'negociacion' else 'cotizado' end`,
  };
  const comparar = async (crudo: unknown) => {
    const q = validar(periodo.extend({ por: z.enum(DIMENSIONES).default("mensaje") }), crudo);
    const filas = await bd<(Cifras & { clave: string | null; nombre: string | null })[]>`
      select f.*, ${q.por === "numero" ? bd`(select coalesce(n.alias, n.nombre, n.telefono) from numeros n where n.id = f.clave)`
        : q.por === "mensaje" ? bd`coalesce((select p.nombre from plantillas p where 'm' || p.id = f.clave), (select p.nombre from plantillas_colibly p where 'c' || p.id = f.clave))` : bd`f.clave`} as nombre
      from (select ${clave[q.por]()} as clave, ${SUMAS} from (${hechos(q, await leerCorte())}) h group by 1) f order by f.mandados desc, f.clave`;
    const metricas = Object.entries(METRICAS) as [Metrica, (c: Cifras) => Parte][];
    const todos = Object.fromEntries(metricas.map(([k, leer]) => [k, filas.map(leer).reduce((a, p) => ({ x: a.x + p.x, n: a.n + p.n }), { x: 0, n: 0 })])) as Record<Metrica, Parte>;
    return {
      por: q.por, todos,
      filas: filas.map((f) => ({
        clave: f.clave, nombre: f.nombre, mandados: f.mandados,
        metricas: Object.fromEntries(metricas.map(([k, leer]) => {
          const p = leer(f);
          return [k, { ...p, rango: franja(p), veredicto: contraElResto(p, todos[k]) }];
        })) as Record<Metrica, Parte & { rango: ReturnType<typeof franja>; veredicto: ReturnType<typeof contraElResto> }>,
      })),
    };
  };
  app.get("/comparar", async (c) => c.json(await comparar(c.req.query())));

  // --- Semana por semana ---

  type Semana = Cifras & { semana: string; hasta: string; cerrada_cotizar: boolean; cerrada_comprar: boolean };
  const semanas = async () => {
    const corte = await leerCorte();
    return bd<Semana[]>`
      select date_trunc('week', h.dia)::date::text as semana, (date_trunc('week', h.dia)::date + 6)::text as hasta, ${SUMAS}, coalesce(bool_and(listo_cotizar), false) as cerrada_cotizar, coalesce(bool_and(listo_comprar), false) as cerrada_comprar
      from (${hechos({}, corte)}) h group by 1, 2 order by 1 desc limit ${SEMANAS}`;
  };
  app.get("/semanas", async (c) => c.json({ datos_hasta: await leerCorte(), semanas: await semanas() }));

  app.get("/semanas/exportar", async (c) => {
    if (c.get("quien").permiso === "lectura") return c.json({ error: "Tu usuario no tiene permiso para hacer esto." }, 403);
    const filas = await semanas();
    return enviarCsv<Semana>(`resultados-por-semana-${ahoraEnMexico(ahora()).dia}`, [
      ["Semana del", (f) => f.semana], ["Al", (f) => f.hasta], ["Mandados", (f) => f.mandados], ["Entregados", (f) => f.entregados], ["Leídos", (f) => f.leidos], ["No se entregaron", (f) => f.fallidos], ["Respondieron", (f) => f.respondieron],
      ["Por atender", (f) => f.por_atender], ["Atendidas en 24 horas", (f) => f.a_tiempo], ["Todavía en plazo", (f) => f.en_plazo], ["Bajas", (f) => f.bajas], ["Interesados", (f) => f.interesados],
      ["Cotizaron en 30 días", (f) => f.cotizaron], ["Plazo de cotización cumplido", (f) => (f.cerrada_cotizar ? "Sí" : "No")], ["Compraron en 60 días", (f) => f.compraron], ["Plazo de venta cumplido", (f) => (f.cerrada_comprar ? "Sí" : "No")],
    ], (async function* () { yield filas; })());
  });

  return app;
}
