import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import type { Bd } from "../bd.js";
import { guardarImagen, leerImagen, MAXIMO_IMAGEN } from "../imagenes.js";
import { FAMILIAS } from "../seleccion/categorias.js";
import type { Entorno } from "../sesion.js";
import { ahoraEnMexico, esDia } from "../tiempo.js";
import { leerCuerpo, numeroDeRuta, validar } from "./comun.js";

export const uuid = z.uuid("Esa imagen no es válida.");
const opcional = (maximo: number, mensaje: string) => z.string().trim().max(maximo, mensaje).transform((t) => t || null);
const dinero = z.number("El precio lleva solo números.").positive("El precio tiene que ser mayor que cero.").max(99_999_999).nullable();

const equipo = z.object({
  nombre: z.string().trim().min(3, "Escribe el nombre del equipo.").max(80, "El nombre lleva hasta 80 caracteres."),
  familia: z.string().refine((f) => FAMILIAS.includes(f), "Ese tipo de equipo no está en el plan.").nullable(),
  sku: opcional(40, "El código lleva hasta 40 caracteres."),
  moneda: z.enum(["MXN", "USD"]),
  precio: dinero, promo_precio: dinero,
  promo_texto: opcional(300, "La promoción lleva hasta 300 caracteres."),
  promo_hasta: z.string().refine(esDia, "La fecha de la promoción no es válida.").nullable(),
  se_puede_decir: z.string().trim().max(2000, "Lo que se puede decir lleva hasta 2,000 caracteres."),
  no_decir: z.string().trim().max(1000, "Lo que no se debe decir lleva hasta 1,000 caracteres."),
  fotos: z.array(uuid).max(6, "Hasta 6 fotos por equipo."),
  activo: z.boolean(),
}).superRefine((d, c) => {
  const falla = (message: string) => c.addIssue({ code: "custom", message });
  if ((d.promo_precio !== null || d.promo_texto) && !d.promo_hasta) falla("Pon hasta qué día vale la promoción.");
  if (d.promo_precio !== null && d.precio !== null && d.promo_precio >= d.precio) falla("El precio de promoción tiene que ser menor que el de lista.");
});
const empresa = z.object({
  nombre: z.string().trim().min(2, "Escribe el nombre de la empresa.").max(60, "El nombre lleva hasta 60 caracteres."),
  color: z.string().toLowerCase().regex(/^#[0-9a-f]{6}$/, "El color no es válido."),
  logo: uuid.nullable(),
});

/** Todo lo que hace falta para escribir un mensaje de un equipo. */
export const columnasDeEquipo = (bd: Bd) => bd`
  e.id, e.nombre, e.familia, e.sku, e.moneda, e.precio::float8 as precio, e.promo_precio::float8 as promo_precio, e.promo_texto, e.promo_hasta::text as promo_hasta,
  e.se_puede_decir, e.no_decir, e.fotos, e.activo, e.actualizado_en`;

export function rutasEquipos({ bd }: { bd: Bd }): Hono<Entorno> {
  const app = new Hono<Entorno>();
  const lista = async () => ({
    hoy: ahoraEnMexico().dia, familias: FAMILIAS,
    equipos: await bd`
      select ${columnasDeEquipo(bd)}, (select count(*)::int from copys c where c.equipo = e.id and not c.archivado) as copys from equipos e order by e.activo desc, e.nombre`,
  });
  app.get("/", async (c) => c.json(await lista()));
  const guardar = async (id: number | null, d: z.output<typeof equipo>) => {
    const fila = { ...d, precio: d.precio === null ? null : String(d.precio), promo_precio: d.promo_precio === null ? null : String(d.promo_precio) };
    return id === null ? bd`insert into equipos ${bd(fila)}` : bd`update equipos set ${bd(fila)}, actualizado_en = now() where id = ${id}`;
  };
  app.post("/", async (c) => {
    await guardar(null, await leerCuerpo(c, equipo));
    return c.json(await lista(), 201);
  });
  app.put("/:id", async (c) => {
    const r = await guardar(numeroDeRuta(c, "id"), await leerCuerpo(c, equipo));
    return r.count ? c.json(await lista()) : c.json({ error: "No existe ese equipo." }, 404);
  });
  return app;
}

export function rutasEmpresas({ bd }: { bd: Bd }): Hono<Entorno> {
  const app = new Hono<Entorno>();
  const lista = async () => ({ empresas: await bd`select id, nombre, color, logo from empresas order by nombre` });
  const repetida = { error: "Ya hay una empresa con ese nombre." };
  app.get("/", async (c) => c.json(await lista()));
  app.post("/", async (c) => {
    const r = await bd`insert into empresas ${bd(await leerCuerpo(c, empresa))} on conflict do nothing`;
    return r.count ? c.json(await lista(), 201) : c.json(repetida, 409);
  });
  app.put("/:id", async (c) => {
    const id = numeroDeRuta(c, "id");
    const d = await leerCuerpo(c, empresa);
    const [otra] = await bd`select 1 from empresas where nombre = ${d.nombre} and id <> ${id}`;
    if (otra) return c.json(repetida, 409);
    const r = await bd`update empresas set ${bd(d)} where id = ${id}`;
    return r.count ? c.json(await lista()) : c.json({ error: "No existe esa empresa." }, 404);
  });
  return app;
}

export function rutasImagenes({ bd }: { bd: Bd }): Hono<Entorno> {
  const app = new Hono<Entorno>();
  app.post("/", bodyLimit({ maxSize: MAXIMO_IMAGEN, onError: (c) => c.json({ error: "La imagen pesa más de 8 MB." }, 413) }), async (c) => {
    const r = await guardarImagen(bd, Buffer.from(await c.req.arrayBuffer()));
    return r ? c.json(r, 201) : c.json({ error: "El archivo no es una imagen JPG o PNG de hasta 6000 píxeles por lado." }, 400);
  });
  app.get("/:id", async (c) => {
    const f = await leerImagen(bd, validar(uuid, c.req.param("id")));
    if (!f) return c.json({ error: "No existe esa imagen." }, 404);
    // Una imagen guardada nunca cambia: la dirección nueva es otra imagen.
    return c.body(f.bytes, 200, { "Content-Type": f.mime, "Content-Length": String(f.bytes.length), "Cache-Control": "private, max-age=31536000, immutable" });
  });
  return app;
}
