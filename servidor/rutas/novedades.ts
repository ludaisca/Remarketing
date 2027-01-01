import { Hono } from "hono";
import { z } from "zod";
import type { Bd } from "../bd.js";
import type { Entorno } from "../sesion.js";
import { leerCuerpo } from "./comun.js";

/** Lo que la pantalla pregunta a cada rato: qué hay sin leer y si algo cambió. */
export function rutasNovedades({ bd }: { bd: Bd }): Hono<Entorno> {
  const app = new Hono<Entorno>();
  app.get("/", async (c) => {
    const [r] = await bd`
      select
        (select count(*)::int from conversaciones where sin_leer > 0) as sin_leer,
        -- Cambia cuando cambia cualquier conversación. Las que solo tienen la campaña no cuentan: durante los envíos cambian a cada rato.
        (select concat_ws('.', count(*), extract(epoch from max(cambio_en))) from conversaciones where entro_en is not null) as sello,
        (select count(*)::int from novedades where id > coalesce((select novedades_vistas from preferencias where usuario = ${c.get("quien").usuario}), 0)) as novedades`;
    return c.json(r as object);
  });
  app.get("/lista", async (c) => c.json({
    vistas: Number((await bd`select novedades_vistas from preferencias where usuario = ${c.get("quien").usuario}`)[0]?.novedades_vistas ?? 0),
    novedades: await bd`select id::float8 as id, tono, titulo, texto, ruta, creada_en from novedades order by id desc limit 50`,
  }));
  app.put("/vistas", async (c) => {
    const { hasta } = await leerCuerpo(c, z.object({ hasta: z.number().int().min(0) }));
    await bd`
      insert into preferencias (usuario, novedades_vistas) values (${c.get("quien").usuario}, ${hasta})
      on conflict (usuario) do update set novedades_vistas = greatest(preferencias.novedades_vistas, excluded.novedades_vistas)`;
    return c.json({ ok: true });
  });
  return app;
}

/** Cómo quiere ver la app cada quien. Los valores los conoce la web; aquí solo se acotan. */
export const APARIENCIA = z.object({
  tema: z.enum(["claro", "oscuro", "sistema"]), acento: z.number().min(0).max(360), viveza: z.number().min(0).max(100), fondo: z.enum(["neutro", "calido", "frio", "acento"]),
  esquinas: z.enum(["rectas", "normales", "redondas"]), letra: z.enum(["chica", "normal", "grande"]), espacio: z.enum(["compacto", "normal", "amplio"]),
  inicio: z.enum(["/", "/chats", "/seleccion/lista", "/copys"]), chat: z.enum(["liso", "puntos", "acento"]), sonido: z.boolean(), movimiento: z.boolean(),
}).partial();

export function rutasPreferencias({ bd }: { bd: Bd }): Hono<Entorno> {
  const app = new Hono<Entorno>();
  app.put("/", async (c) => {
    const d = await leerCuerpo(c, APARIENCIA);
    await bd`
      insert into preferencias (usuario, apariencia) values (${c.get("quien").usuario}, ${bd.json(d as never)})
      on conflict (usuario) do update set apariencia = excluded.apariencia`;
    return c.json({ ok: true });
  });
  return app;
}
