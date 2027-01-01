import { Hono } from "hono";
import type { Fragment } from "postgres";
import { z } from "zod";
import type { Bd } from "../bd.js";
import { guardarSaliente } from "../chats/guardar.js";
import type { Cifrado } from "../cifrado.js";
import { type Encargo, redactar, revisarConIA } from "../copys/redactor.js";
import { ENFOQUES, type Enfoque, type Equipo, type Hallazgo, MAX_BOTON, MAX_CUERPO, PIE, revisar, SEGMENTOS, type Segmento, VARIABLE } from "../copys/revisar.js";
import { FallaDeIA } from "../ia/google.js";
import type { IA } from "../ia/ia.js";
import { leerImagen } from "../imagenes.js";
import type { ClienteMeta } from "../meta/cliente.js";
import { abrirApp } from "../meta/numeros.js";
import { crearPlantilla, enviarPlantilla, nombreDePlantilla, refrescarPlantillas } from "../meta/plantillas.js";
import { sinLada } from "../seleccion/telefono.js";
import type { Entorno } from "../sesion.js";
import { ahoraEnMexico } from "../tiempo.js";
import { escapar, leerCuerpo, numeroDeRuta, validar } from "./comun.js";
import { columnasDeEquipo, uuid } from "./equipos.js";
import { fallaDeMeta } from "./numeros.js";

interface Plantilla { id: number; waba_id: string; nombre: string; estado: string; categoria: string | null; motivo: string | null; calidad: string | null; enviada_en: string }
interface Fila {
  id: number; empresa: number; empresa_nombre: string; equipo: number; segmento: Segmento; enfoque: Enfoque; cuerpo: string; botones: string[]; imagen: string | null; precio: number | null;
  origen: "ia" | "persona"; revision: { hallazgos: Hallazgo[]; en: string } | null; archivado: boolean; creado_por: string; creado_en: string; datos: Equipo; plantillas: Plantilla[];
}

// Una plantilla en uno de estos estados ya no cuenta: el texto se puede volver a cambiar.
const MUERTAS = ["REJECTED", "DELETED"];
const texto = {
  cuerpo: z.string().transform((t) => t.replace(/\r/g, "").trim()).pipe(z.string().min(1, "Escribe el mensaje.").max(MAX_CUERPO, `El mensaje lleva hasta ${MAX_CUERPO} caracteres.`)),
  botones: z.array(z.string().trim().min(1, "Hay un botón sin texto.").max(MAX_BOTON, `Cada botón lleva hasta ${MAX_BOTON} caracteres.`)).min(1, "Pon al menos un botón.").max(3, "Hasta 3 botones."),
  enfoque: z.enum(ENFOQUES), imagen: uuid.nullable(),
};
const aQuien = { empresa: z.number("Elige la empresa.").int().positive(), equipo: z.number("Elige el equipo.").int().positive(), segmento: z.enum(SEGMENTOS, "Elige a quién va.") };

const hoyEs = () => ahoraEnMexico().dia;
const conHallazgos = ({ datos, ...f }: Fila) => ({
  ...f, equipo_nombre: datos.nombre, hallazgos: revisar(f, datos, hoyEs()), editable: f.plantillas.every((p) => MUERTAS.includes(p.estado)),
});

async function leerCopys(bd: Bd, filtro: Fragment): Promise<Fila[]> {
  return bd<Fila[]>`
    select c.id, c.empresa, m.nombre as empresa_nombre, c.equipo, c.segmento, c.enfoque, c.cuerpo, c.botones, c.imagen, c.origen,
      (select a.precio::float8 from artes a where c.imagen in (a.cuadrado, a.horizontal) order by a.id desc limit 1) as precio, c.revision, c.archivado, c.creado_por, c.creado_en,
      (select to_jsonb(x) from (select ${columnasDeEquipo(bd)}) x) as datos,
      coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'waba_id', p.waba_id, 'nombre', p.nombre, 'estado', p.estado, 'categoria', p.categoria, 'motivo', p.motivo, 'calidad', p.calidad,
        'enviada_en', p.enviada_en) order by p.id desc) from plantillas p where p.copy = c.id), '[]') as plantillas
    from copys c join empresas m on m.id = c.empresa join equipos e on e.id = c.equipo where ${filtro} order by c.id desc limit 500`;
}

export function rutasCopys({ bd, ia }: { bd: Bd; ia: IA }): Hono<Entorno> {
  const app = new Hono<Entorno>();
  app.onError((error, c) => {
    if (error instanceof FallaDeIA) return c.json({ error: error.message }, 502);
    throw error;
  });
  const uno = async (id: number) => (await leerCopys(bd, bd`c.id = ${id}`))[0] ?? null;
  const noEsta = { error: "No existe ese copy." };
  const encargoDe = async (d: { empresa: number; equipo: number; segmento: Segmento; indicaciones?: string | null }): Promise<Encargo | null> => {
    const [e] = await bd<(Equipo & { empresa: string })[]>`select ${columnasDeEquipo(bd)}, m.nombre as empresa from equipos e, empresas m where e.id = ${d.equipo} and m.id = ${d.empresa}`;
    return e ? { empresa: e.empresa, equipo: e, segmento: d.segmento, indicaciones: d.indicaciones ?? null, hoy: hoyEs() } : null;
  };
  const faltaAlgo = { error: "Ese equipo o esa empresa ya no existen." };

  app.get("/", async (c) => {
    const q = validar(z.object({
      segmento: z.enum([...SEGMENTOS, ""]).optional(), equipo: z.coerce.number().int().positive().optional().or(z.literal("")), texto: z.string().trim().max(100).optional(),
      estado: z.enum(["borrador", "revision", "aprobado", "rechazado", "archivado", ""]).optional(),
    }), c.req.query());
    const hay = (estados: string[]) => bd`exists (select 1 from plantillas p where p.copy = c.id and p.estado = any(${estados}))`;
    const ESTADOS = {
      borrador: () => bd`not exists (select 1 from plantillas p where p.copy = c.id)`, revision: () => hay(["PENDING", "IN_APPEAL"]), aprobado: () => hay(["APPROVED"]),
      rechazado: () => hay(["REJECTED", "PAUSED", "DISABLED"]), archivado: () => bd`true`,
    };
    let filtro: Fragment = bd`c.archivado = ${q.estado === "archivado"}`;
    if (q.estado) filtro = bd`${filtro} and ${ESTADOS[q.estado]()}`;
    if (q.segmento) filtro = bd`${filtro} and c.segmento = ${q.segmento}`;
    if (q.equipo) filtro = bd`${filtro} and c.equipo = ${q.equipo}`;
    if (q.texto) filtro = bd`${filtro} and c.cuerpo ilike ${`%${escapar(q.texto)}%`}`;
    return c.json({ pie: PIE, copys: (await leerCopys(bd, filtro)).map(conHallazgos) });
  });

  app.get("/:id", async (c) => {
    const f = await uno(numeroDeRuta(c, "id"));
    return f ? c.json({ pie: PIE, copy: conHallazgos(f) }) : c.json(noEsta, 404);
  });

  app.post("/", async (c) => {
    const d = await leerCuerpo(c, z.object({ ...aQuien, ...texto }));
    if (!(await encargoDe(d))) return c.json(faltaAlgo, 404);
    const [f] = await bd<{ id: number }[]>`insert into copys ${bd({ ...d, botones: bd.json(d.botones) as never, origen: "persona", creado_por: c.get("quien").nombre })} returning id`;
    return c.json({ id: f!.id }, 201);
  });

  app.post("/generar", async (c) => {
    const d = await leerCuerpo(c, z.object({ ...aQuien, indicaciones: z.string().trim().max(600, "Las indicaciones llevan hasta 600 caracteres.").transform((t) => t || null) }));
    const e = await encargoDe(d);
    if (!e) return c.json(faltaAlgo, 404);
    if (!e.equipo.activo) return c.json({ error: "Ese equipo está desactivado." }, 409);
    const { nombre } = c.get("quien");
    const propuestas = await redactar(ia, nombre, e);
    // Si la segunda lectura falla, los mensajes no se pierden: se revisan después.
    const revisiones = await revisarConIA(ia, nombre, e, propuestas).catch(() => []);
    const en = new Date().toISOString();
    const ids: number[] = [];
    await bd.begin(async (tx) => {
      for (const [i, p] of propuestas.entries()) {
        const r = revisiones[i];
        const [f] = await tx<{ id: number }[]>`
          insert into copys (empresa, equipo, segmento, enfoque, cuerpo, botones, origen, revision, creado_por)
          values (${d.empresa}, ${d.equipo}, ${d.segmento}, ${p.enfoque}, ${p.cuerpo}, ${tx.json(p.botones)}, 'ia', ${r ? tx.json({ hallazgos: r, en } as never) : null}, ${nombre}) returning id`;
        ids.push(f!.id);
      }
    });
    return c.json({ ids }, 201);
  });

  app.put("/:id", async (c) => {
    const f = await uno(numeroDeRuta(c, "id"));
    if (!f) return c.json(noEsta, 404);
    const d = await leerCuerpo(c, z.object({ ...aQuien, ...texto }));
    if (!conHallazgos(f).editable) return c.json({ error: "Este mensaje ya está en Meta y no se puede cambiar. Duplícalo para hacer otra versión." }, 409);
    if (!(await encargoDe(d))) return c.json(faltaAlgo, 404);
    // La revisión de la IA es de este texto, para esta persona y este equipo: si algo cambia, ya no vale.
    const igual = d.cuerpo === f.cuerpo && JSON.stringify(d.botones) === JSON.stringify(f.botones) && d.equipo === f.equipo && d.segmento === f.segmento;
    await bd`update copys set ${bd({ ...d, botones: bd.json(d.botones) as never })}, revision = case when ${igual} then revision end, actualizado_en = now() where id = ${f.id}`;
    return c.json({ pie: PIE, copy: conHallazgos((await uno(f.id))!) });
  });

  app.post("/:id/revisar", async (c) => {
    const f = await uno(numeroDeRuta(c, "id"));
    const e = f && (await encargoDe(f));
    if (!f || !e) return c.json(noEsta, 404);
    const [hallazgos] = await revisarConIA(ia, c.get("quien").nombre, e, [f]);
    if (!hallazgos) return c.json({ error: "La IA no contestó sobre este mensaje. Vuelve a intentarlo." }, 502);
    // Solo si nadie lo cambió mientras se revisaba.
    await bd`update copys set revision = ${bd.json({ hallazgos, en: new Date().toISOString() } as never)} where id = ${f.id} and cuerpo = ${f.cuerpo}`;
    return c.json({ pie: PIE, copy: conHallazgos((await uno(f.id))!) });
  });

  app.post("/:id/duplicar", async (c) => {
    const [f] = await bd<{ id: number }[]>`
      insert into copys (empresa, equipo, segmento, enfoque, cuerpo, botones, imagen, origen, revision, creado_por)
      select empresa, equipo, segmento, enfoque, cuerpo, botones, imagen, origen, revision, ${c.get("quien").nombre} from copys where id = ${numeroDeRuta(c, "id")} returning id`;
    return f ? c.json({ id: f.id }, 201) : c.json(noEsta, 404);
  });

  app.put("/:id/archivado", async (c) => {
    const { archivado } = await leerCuerpo(c, z.object({ archivado: z.boolean() }));
    const r = await bd`update copys set archivado = ${archivado} where id = ${numeroDeRuta(c, "id")}`;
    return r.count ? c.json({ ok: true }) : c.json(noEsta, 404);
  });

  return app;
}

/** Lo que sale de la app hacia Meta: solo un administrador. */
export function rutasPlantillas({ bd, cifrado, meta }: { bd: Bd; cifrado: Cifrado; meta: ClienteMeta }): Hono<Entorno> {
  const app = new Hono<Entorno>();
  app.onError((error, c) => fallaDeMeta(c, error));
  const numeroConectado = async (id: string) => {
    const [n] = await bd<{ id: string; app: number; waba_id: string }[]>`select id, app, waba_id from numeros where id = ${id} and activo`;
    return n ? { ...n, acceso: (await abrirApp(bd, cifrado, n.app))! } : null;
  };
  const desconectado = { error: "Ese número no está conectado." };

  app.post("/", async (c) => {
    const d = await leerCuerpo(c, z.object({ copy: z.number().int().positive(), numero: z.string("Elige el número.").min(5) }));
    const [f] = await leerCopys(bd, bd`c.id = ${d.copy}`);
    if (!f) return c.json({ error: "No existe ese copy." }, 404);
    const n = await numeroConectado(d.numero);
    if (!n) return c.json(desconectado, 404);
    const graves = conHallazgos(f).hallazgos.filter((h) => h.grave);
    if (graves.length) return c.json({ error: `Antes hay que corregirlo: ${graves[0]!.texto}` }, 409);
    const suyas = f.plantillas.filter((p) => p.waba_id === n.waba_id);
    if (suyas.some((p) => !MUERTAS.includes(p.estado))) return c.json({ error: "Este mensaje ya está en la cuenta de WhatsApp de ese número." }, 409);
    const imagen = f.imagen ? await leerImagen(bd, f.imagen) : null;
    const nombre = nombreDePlantilla({ id: f.id, empresa: f.empresa_nombre, equipo: f.datos.nombre, segmento: f.segmento }, suyas.length + 1);
    const p = await crearPlantilla(meta, n.acceso, n.waba_id, nombre, f, imagen);
    await bd`
      insert into plantillas (copy, app, waba_id, nombre, meta_id, estado, categoria, motivo, enviada_por)
      values (${f.id}, ${n.app}, ${n.waba_id}, ${nombre}, ${p.meta_id}, ${p.estado}, ${p.categoria}, ${p.motivo}, ${c.get("quien").nombre}) on conflict (meta_id) do nothing`;
    return c.json({ ok: true }, 201);
  });

  app.post("/actualizar", async (c) => {
    const cuentas = await bd<{ app: number; waba_id: string }[]>`select distinct app, waba_id from plantillas where estado <> 'DELETED'`;
    for (const x of cuentas) await refrescarPlantillas(bd, meta, (await abrirApp(bd, cifrado, x.app))!.token, x.waba_id);
    return c.json({ ok: true });
  });

  // Igual que la prueba de un número: solo a quien le escribió en las últimas 24 horas.
  app.post("/:id/prueba", async (c) => {
    const d = await leerCuerpo(c, z.object({ numero: z.string().min(5), telefono: z.string().max(20) }));
    const [p] = await bd<{ copy: number; nombre: string; estado: string; waba_id: string }[]>`select copy, nombre, estado, waba_id from plantillas where id = ${numeroDeRuta(c, "id")}`;
    if (!p) return c.json({ error: "No existe esa plantilla." }, 404);
    if (p.estado !== "APPROVED") return c.json({ error: "Meta todavía no aprueba esta plantilla." }, 409);
    const n = await numeroConectado(d.numero);
    if (!n || n.waba_id !== p.waba_id) return c.json(desconectado, 404);
    const telefono = sinLada(d.telefono);
    const [quien] = await bd<{ nombre: string | null }[]>`
      select nombre from mensajes where numero_id = ${n.id} and telefono = ${telefono} and entra and fecha > now() - interval '24 hours' order by fecha desc limit 1`;
    if (!quien) return c.json({ error: "Ese teléfono no le ha escrito a este número en las últimas 24 horas. Mándale primero un mensaje desde tu WhatsApp." }, 409);
    const f = (await leerCopys(bd, bd`c.id = ${p.copy}`))[0]!;
    const persona = quien.nombre?.split(/\s+/)[0] || "Laura";
    const respuesta = await enviarPlantilla(meta, n.acceso.token, {
      numero: n.id, telefono, plantilla: p.nombre, persona, contenido: f, imagen: f.imagen ? await leerImagen(bd, f.imagen) : null,
    });
    await guardarSaliente(bd, { respuesta, numero: n.id, telefono, tipo: "template", texto: f.cuerpo.replaceAll(VARIABLE, persona), autor: c.get("quien").nombre, prueba: true });
    return c.json({ ok: true });
  });

  return app;
}
