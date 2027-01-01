import { Hono } from "hono";
import type { Bd } from "../bd.js";
import { ahoraEnMexico, sumarDias, ZONA } from "../tiempo.js";

const DIAS = 14;

/** Lo que falta para empezar a enviar y cómo va la gente que escribe. */
export function rutasInicio({ bd }: { bd: Bd }): Hono {
  const app = new Hono();
  app.get("/", async (c) => {
    const { dia } = ahoraEnMexico();
    const primero = sumarDias(dia, 1 - DIAS);
    const [listo, dias] = await Promise.all([
      bd`
        select
          (select count(*)::int from numeros where activo) as numeros,
          (select count(*)::int from equipos where activo) as equipos,
          (select llave_cifrada is not null from ajustes_ia) as ia,
          (select count(*)::int from copys where not archivado) as copys,
          (select count(*)::int from plantillas where estado = 'APPROVED') + (select count(*)::int from plantillas_colibly where vigente and enviable) as plantillas,
          (select count(*)::int from plantillas where usar_desde is not null) + (select count(*)::int from plantillas_colibly where usar_desde is not null) as elegidas,
          (select encendido from ajustes_envios) as enviando,
          (select coalesce(max(n), 0)::int from (select count(veredicto) as n from revision_casos group by revision_id) x) as revisados`,
      bd`
        select d::date::text as dia, coalesce(m.llegaron, 0)::int as llegaron, coalesce(m.contestados, 0)::int as contestados
        from generate_series(${primero}::date, ${dia}::date, '1 day') d left join (
          select (fecha at time zone ${ZONA})::date as dia, count(*) filter (where entra) as llegaron, count(*) filter (where not entra and not prueba and tipo <> 'template') as contestados
          from mensajes where fecha >= ${primero}::timestamp at time zone ${ZONA} group by 1
        ) m on m.dia = d::date order by d`,
    ]);
    return c.json({ ...listo[0], dias });
  });
  return app;
}
