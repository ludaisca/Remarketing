import { Hono } from "hono";
import { z } from "zod";
import type { Bd } from "../bd.js";
import { afirmaciones, type Equipo, precioDeImagen } from "../copys/revisar.js";
import { FallaDeIA } from "../ia/google.js";
import type { IA } from "../ia/ia.js";
import { guardarImagen } from "../imagenes.js";
import type { Entorno } from "../sesion.js";
import { ahoraEnMexico } from "../tiempo.js";
import { leerCuerpo, numeroDeRuta } from "./comun.js";
import { columnasDeEquipo, uuid } from "./equipos.js";

const arte = z.object({
  nombre: z.string().trim().min(2, "Ponle un nombre al arte.").max(80, "El nombre lleva hasta 80 caracteres."),
  empresa: z.number().int().positive().nullable(), equipo: z.number().int().positive().nullable(),
  cuadrado: uuid.nullable(), horizontal: uuid.nullable(),
  receta: z.record(z.string(), z.unknown()).nullable(),
  precio: z.number().positive().nullable(),
}).refine((d) => d.cuadrado || d.horizontal, "Falta la imagen.");

// Solo el escenario. El equipo va después con su foto real: la IA lo inventaría.
const indicacionDeFondo = (escena: string, color: string) => `Fotografía publicitaria de un espacio vacío, para usarla de fondo.
Escena: ${escena}.
No aparece ningún aparato, equipo médico, pantalla ni persona. No hay texto, letras, números, logotipos ni marcas de agua.
La parte de abajo a la derecha queda libre, con un piso o una superficie lisa donde después se va a colocar un producto. La parte izquierda es sencilla y de tono parejo, porque encima irá texto.
Luz suave que entra por la izquierda, profundidad ligera, aspecto real y limpio. Los acentos de color combinan con ${color}.`;

/** Los textos escritos a mano en un arte; el precio va aparte. */
const loQueDice = (receta: Record<string, unknown> | null) => ["titulo", "apoyo", "nota"].map((k) => receta?.[k]).filter((t) => typeof t === "string").join("\n");

export function rutasArtes({ bd, ia }: { bd: Bd; ia: IA }): Hono<Entorno> {
  const app = new Hono<Entorno>();
  app.onError((error, c) => {
    if (error instanceof FallaDeIA) return c.json({ error: error.message }, 502);
    throw error;
  });
  const noEsta = { error: "No existe ese arte." };

  app.get("/", async (c) => {
    const filas = await bd<{ precio: number | null; receta: Record<string, unknown> | null; datos: Equipo | null }[]>`
      select a.id, a.nombre, a.empresa, a.equipo, a.origen, a.cuadrado, a.horizontal, a.receta, a.precio::float8 as precio, a.archivado, a.creado_por, a.creado_en, e.nombre as equipo_nombre,
        case when e.id is not null then (select to_jsonb(x) from (select ${columnasDeEquipo(bd)}) x) end as datos
      from artes a left join equipos e on e.id = a.equipo where a.archivado = ${c.req.query("archivados") === "si"} order by a.id desc limit 300`;
    const hoy = ahoraEnMexico().dia;
    return c.json({ artes: filas.map(({ datos, ...a }) => ({ ...a, aviso: datos && (precioDeImagen(a.precio, datos, hoy) ?? afirmaciones(loQueDice(a.receta), datos, hoy).find((h) => h.grave)?.texto ?? null) })) });
  });

  const guardar = (d: z.output<typeof arte>) => ({ ...d, receta: d.receta && (bd.json(d.receta as never) as never), precio: d.precio === null ? null : String(d.precio) });
  app.post("/", async (c) => {
    const d = await leerCuerpo(c, arte);
    const [f] = await bd<{ id: number }[]>`insert into artes ${bd({ ...guardar(d), origen: d.receta ? "compuesto" : "subido", creado_por: c.get("quien").nombre })} returning id`;
    return c.json({ id: f!.id }, 201);
  });
  // Un copy que ya usaba la imagen anterior la conserva: cada imagen es fija.
  app.put("/:id{\\d+}", async (c) => {
    const r = await bd`update artes set ${bd(guardar(await leerCuerpo(c, arte)))}, actualizado_en = now() where id = ${numeroDeRuta(c, "id")}`;
    return r.count ? c.json({ ok: true }) : c.json(noEsta, 404);
  });
  app.put("/:id{\\d+}/archivado", async (c) => {
    const { archivado } = await leerCuerpo(c, z.object({ archivado: z.boolean() }));
    const r = await bd`update artes set archivado = ${archivado} where id = ${numeroDeRuta(c, "id")}`;
    return r.count ? c.json({ ok: true }) : c.json(noEsta, 404);
  });

  const fondos = () => bd`select id, imagen, indicacion, creado_en from fondos order by id desc limit 40`;
  app.get("/fondos", async (c) => c.json({ fondos: await fondos() }));
  app.post("/fondos", async (c) => {
    const d = await leerCuerpo(c, z.object({
      indicacion: z.string().trim().min(5, "Describe el lugar del fondo.").max(300, "La descripción lleva hasta 300 caracteres."),
      color: z.string().regex(/^#[0-9a-f]{6}$/i, "El color no es válido."),
    }));
    const usuario = c.get("quien").nombre;
    const r = await ia.imagen({ uso: "fondo", usuario }, indicacionDeFondo(d.indicacion, d.color), "4:3");
    const i = await guardarImagen(bd, r.datos);
    if (!i) return c.json({ error: "La IA devolvió una imagen que no se puede usar. Vuelve a intentarlo." }, 502);
    await bd`insert into fondos (imagen, indicacion, creado_por) values (${i.id}, ${d.indicacion}, ${usuario})`;
    return c.json({ fondos: await fondos() }, 201);
  });

  return app;
}
