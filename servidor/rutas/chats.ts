import { randomUUID } from "node:crypto";
import { type Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { Fragment } from "postgres";
import { z } from "zod";
import type { Bd } from "../bd.js";
import { guardarAdjunto, MAXIMO_ENVIADO, reconocer, responderAdjunto } from "../chats/archivos.js";
import { guardarSaliente, tocarChat } from "../chats/guardar.js";
import { calificar, NIVELES, sugerir, transcribir } from "../chats/ia.js";
import { FallaDeIA } from "../ia/google.js";
import type { IA } from "../ia/ia.js";
import { MetaRechazo } from "../meta/cliente.js";
import { abrirSalida, type Conexiones } from "../salida.js";
import type { Entorno } from "../sesion.js";
import { ahoraEnMexico, ZONA } from "../tiempo.js";
import { enviarCsv, escapar, leerCuerpo, numeroDeRuta, ULTIMO_CALCULO, validar } from "./comun.js";
import { digitosDeTelefono } from "./datos.js";
import { uuid } from "./equipos.js";
import { fallaDeMeta } from "./numeros.js";

const filtro = z.string().max(100).optional().transform((v) => v?.trim() || undefined);
const consulta = z.object({
  cuantos: z.coerce.number().int().min(1).max(500).default(40),
  texto: filtro, numero: filtro,
  ver: z.enum(["sin_leer", "esperan", "interesados", "bajas", "campana", ""]).optional(),
  nivel: z.enum([...NIVELES, ""]).optional(),
  etiqueta: z.coerce.number().int().min(0).optional(),
});
const INTERESADOS = ["interesado", "oportunidad", "prioridad"];
const PASARON = "Pasaron más de 24 horas desde su último mensaje: WhatsApp ya no deja escribirle libremente.";

export function rutasChats({ ia, ...conexiones }: Conexiones & { ia: IA }): Hono<Entorno> {
  const { bd } = conexiones;
  const app = new Hono<Entorno>();
  app.onError((error, c) => (error instanceof FallaDeIA ? c.json({ error: error.message }, 502) : fallaDeMeta(c, error)));

  const baja = bd`exists (select 1 from bloqueos b where b.telefono = c.telefono and b.activo)`;
  const desde = () => bd`
    from conversaciones c join mensajes m on m.id = c.ultimo join numeros n on n.id = c.numero_id
      left join telefonos t on t.clave = c.telefono and t.calculo_id = ${ULTIMO_CALCULO(bd)}
      left join calificaciones k on k.numero_id = c.numero_id and k.telefono = c.telefono`;
  // Quien solo recibió la campaña no es una conversación todavía: aparece al buscarlo o al pedirlo.
  const soloCampana = bd`(c.entro_en is null and m.tipo = 'template')`;
  const condiciones = (q: z.output<typeof consulta>): Fragment => {
    const f: Fragment[] = [];
    if (q.ver === "campana") f.push(soloCampana);
    else if (!q.texto) f.push(bd`not ${soloCampana}`);
    if (q.numero) f.push(bd`c.numero_id = ${q.numero}`);
    if (q.ver === "sin_leer") f.push(bd`c.sin_leer > 0`);
    if (q.ver === "esperan") f.push(bd`m.entra and not ${baja}`);
    if (q.ver === "interesados") f.push(bd`k.nivel = any(${INTERESADOS})`);
    if (q.ver === "bajas") f.push(baja);
    if (q.nivel) f.push(bd`k.nivel = ${q.nivel}`);
    if (q.etiqueta) f.push(bd`exists (select 1 from etiquetas_telefono e where e.telefono = c.telefono and e.etiqueta = ${q.etiqueta})`);
    if (q.texto) {
      const digitos = digitosDeTelefono(q.texto);
      const t = `%${escapar(q.texto)}%`;
      f.push(digitos ? bd`c.telefono like ${digitos}` : bd`(t.nombre ilike ${t} or c.nombre ilike ${t} or exists (select 1 from mensajes x where x.numero_id = c.numero_id and x.telefono = c.telefono and x.texto ilike ${t}))`);
    }
    return f.reduce((a, x) => bd`${a} and ${x}`, bd`true`);
  };

  app.get("/", async (c) => {
    const q = validar(consulta, c.req.query());
    const donde = condiciones(q);
    const [filas, n, cuentas] = await Promise.all([
      bd`
        select c.numero_id, c.telefono, coalesce(t.nombre, c.nombre) as nombre, t.tipo as segmento, coalesce(n.alias, n.nombre, n.telefono) as numero, c.ultimo_en, c.entro_en, c.sin_leer,
          m.entra, m.tipo, m.texto, m.estado, ${baja} as baja, k.nivel,
          array(select e.etiqueta from etiquetas_telefono e where e.telefono = c.telefono order by 1) as etiquetas
        ${desde()} where ${donde} order by c.ultimo_en desc, c.telefono limit ${q.cuantos}`,
      bd<{ n: number }[]>`select count(*)::int as n ${desde()} where ${donde}`,
      bd`
        select count(*) filter (where not ${soloCampana})::int as todos, count(*) filter (where ${soloCampana})::int as campana, count(*) filter (where c.sin_leer > 0)::int as sin_leer, count(*) filter (where m.entra and not ${baja})::int as esperan,
          count(*) filter (where k.nivel = any(${INTERESADOS}))::int as interesados, count(*) filter (where ${baja})::int as bajas
        ${desde()} where ${q.numero ? bd`c.numero_id = ${q.numero}` : bd`true`}`,
    ]);
    return c.json({ total: n[0]!.n, filas, cuentas: cuentas[0] });
  });

  // Quién es cada quien y qué quiere, para trabajarlo fuera de la app.
  app.get("/exportar", async (c) => {
    if (c.get("quien").permiso === "lectura") return c.json({ error: "Tu usuario no tiene permiso para hacer esto." }, 403);
    const q = validar(consulta, c.req.query());
    type F = Record<string, string | number | boolean | null>;
    const hora = (campo: string) => bd`to_char(${bd(campo)} at time zone ${ZONA}, 'YYYY-MM-DD HH24:MI')`;
    return enviarCsv<F>(`chats-${ahoraEnMexico().dia}`, [
      ["Nombre", (f) => f.nombre], ["Teléfono", (f) => f.telefono], ["Número", (f) => f.numero], ["Tipo", (f) => f.segmento], ["Interés", (f) => f.nivel], ["Resumen", (f) => f.resumen],
      ["Equipo", (f) => f.equipo], ["Siguiente paso", (f) => f.siguiente], ["Etiquetas", (f) => f.etiquetas], ["No contactar", (f) => (f.baja ? "Sí" : "")],
      ["Último mensaje", (f) => f.ultimo], ["Escribió por última vez", (f) => f.entro], ["Ejecutivo", (f) => f.ejecutivo], ["Esfera", (f) => f.esfera],
    ], bd<F[]>`
      select coalesce(t.nombre, c.nombre) as nombre, c.telefono, coalesce(n.alias, n.nombre, n.telefono) as numero, t.tipo as segmento, k.nivel, k.resumen, k.equipo, k.siguiente, ${baja} as baja,
        (select string_agg(e.nombre, ', ' order by e.nombre) from etiquetas_telefono x join etiquetas e on e.id = x.etiqueta where x.telefono = c.telefono) as etiquetas,
        ${hora("c.ultimo_en")} as ultimo, ${hora("c.entro_en")} as entro, t.registro->>'ejecutivo' as ejecutivo, t.registro->>'esfera' as esfera
      ${desde()} where ${condiciones(q)} order by c.ultimo_en desc, c.telefono`.cursor(500));
  });

  app.get("/adjuntos/:id", async (c) => {
    const [a] = await bd<{ mime: string; nombre: string | null; bytes: Buffer<ArrayBuffer> }[]>`select mime, nombre, bytes from adjuntos where id = ${validar(uuid, c.req.param("id"))}`;
    return a ? responderAdjunto(a, c.req.header("range"), c.req.query("bajar") === "si") : c.json({ error: "No existe ese archivo." }, 404);
  });

  app.post("/adjuntos", bodyLimit({ maxSize: MAXIMO_ENVIADO, onError: (c) => c.json({ error: "El archivo pesa más de 16 MB, lo máximo que acepta WhatsApp." }, 413) }), async (c) => {
    const bytes = Buffer.from(await c.req.arrayBuffer());
    const que = reconocer(bytes);
    if (!que) return c.json({ error: "Se pueden mandar fotos JPG o PNG, videos MP4 y documentos PDF." }, 400);
    if (bytes.length > que.maximo) return c.json({ error: `WhatsApp acepta fotos de hasta ${que.maximo / 1024 / 1024} MB.` }, 413);
    const nombre = validar(z.string().max(200), c.req.query("nombre") ?? "").replace(/[\u0000-\u001f/\\]/g, "").trim() || null;
    return c.json({ id: await guardarAdjunto(bd, { mime: que.mime, nombre, bytes }), tipo: que.tipo, nombre }, 201);
  });

  const conversacion = async (c: Context) => {
    const [x] = await bd<{ numero_id: string; telefono: string; entro_en: Date | null; activo: boolean }[]>`
      select c.numero_id, c.telefono, c.entro_en, n.activo from conversaciones c join numeros n on n.id = c.numero_id
      where c.numero_id = ${c.req.param("numero") ?? ""} and c.telefono = ${c.req.param("telefono") ?? ""}`;
    return x;
  };
  const noEsta = { error: "No existe esa conversación." };

  app.get("/:numero/:telefono", async (c) => {
    const x = await conversacion(c);
    if (!x) return c.json(noEsta, 404);
    const cuantos = validar(z.coerce.number().int().min(1).max(2000).default(60), c.req.query("cuantos"));
    const [persona, mensajes] = await Promise.all([
      bd`
        select c.numero_id, c.telefono, c.nombre as perfil, coalesce(t.nombre, c.nombre) as nombre, t.tipo as segmento, t.registro, t.turno, t.clave is not null as en_limenka, coalesce(n.alias, n.nombre, n.telefono) as numero,
          n.activo, n.via, c.entro_en, c.sin_leer, ${baja} as baja, array(select e.etiqueta from etiquetas_telefono e where e.telefono = c.telefono order by 1) as etiquetas,
          case when k.nivel is not null then jsonb_build_object('nivel', k.nivel, 'resumen', k.resumen, 'equipo', k.equipo, 'siguiente', k.siguiente, 'calificada_en', k.calificada_en, 'vieja', k.hasta < c.entro_en) end as calificacion
        ${desde()} where c.numero_id = ${x.numero_id} and c.telefono = ${x.telefono}`,
      bd`
        select m.id, m.entra, m.tipo, m.texto, m.baja, m.prueba, m.estado, m.error, m.fecha, m.autor, m.reaccion, m.adjunto, m.archivo, m.transcripcion, a.mime, octet_length(a.bytes) as peso,
          m.medio is not null and m.adjunto is null as falta_archivo, m.intentos >= 5 as sin_archivo,
          case when r.id is not null then jsonb_build_object('id', r.id, 'entra', r.entra, 'tipo', r.tipo, 'texto', left(r.texto, 200)) end as cita
        from mensajes m left join adjuntos a on a.id = m.adjunto left join mensajes r on r.id = m.responde_a
        where m.numero_id = ${x.numero_id} and m.telefono = ${x.telefono} order by m.fecha desc, m.recibido_en desc, m.id limit ${cuantos + 1}`,
    ]);
    return c.json({ persona: persona[0], mensajes: mensajes.slice(0, cuantos).reverse(), hay_mas: mensajes.length > cuantos });
  });

  // Lo escribe y lo manda una persona, y solo a quien escribió hace menos de 24 horas.
  app.post("/:numero/:telefono/mensajes", async (c) => {
    const d = await leerCuerpo(c, z.object({
      texto: z.string().max(4096, "WhatsApp acepta hasta 4,096 caracteres.").transform((t) => t.trim()),
      adjunto: uuid.nullable().default(null),
    }));
    if (!d.texto && !d.adjunto) return c.json({ error: "Escribe el mensaje." }, 400);
    const x = await conversacion(c);
    if (!x) return c.json(noEsta, 404);
    if (!x.activo) return c.json({ error: "Ese número ya no está conectado." }, 409);
    if (!x.entro_en || x.entro_en.getTime() < Date.now() - 24 * 3_600_000) return c.json({ error: PASARON }, 409);
    if (!/^\d{8,15}$/.test(x.telefono)) return c.json({ error: "WhatsApp oculta el teléfono de esta persona: contéstale desde el teléfono del número." }, 409);
    const salida = await abrirSalida(conexiones, x.numero_id);
    if (!salida) return c.json({ error: "Ese número ya no está conectado." }, 409);
    let mandar = () => salida.texto(x.telefono, d.texto, randomUUID());
    let tipo = "text";
    let archivo: string | null = null;
    if (d.adjunto) {
      const [a] = await bd<{ mime: string; nombre: string | null; bytes: Buffer<ArrayBuffer> }[]>`select mime, nombre, bytes from adjuntos where id = ${d.adjunto}`;
      const que = a && reconocer(a.bytes);
      if (!a || !que) return c.json({ error: "No existe ese archivo. Adjúntalo otra vez." }, 404);
      if (d.texto.length > 1024) return c.json({ error: "El texto que acompaña a un archivo lleva hasta 1,024 caracteres." }, 400);
      tipo = que.tipo;
      archivo = tipo === "document" ? (a.nombre ?? "documento.pdf") : null;
      const medio = await salida.subir({ mime: a.mime, nombre: a.nombre ?? `archivo.${a.mime.split("/")[1]}`, bytes: a.bytes });
      mandar = () => salida.archivo(x.telefono, tipo, { id: medio, ...(d.texto ? { caption: d.texto } : {}), ...(archivo ? { filename: archivo } : {}) });
    }
    const id = await mandar().catch((error: unknown) => {
      throw error instanceof MetaRechazo && error.codigo === 131047 ? new MetaRechazo(PASARON, error.codigo) : error;
    });
    await guardarSaliente(bd, { id, numero: x.numero_id, telefono: x.telefono, tipo, texto: d.texto || null, autor: c.get("quien").nombre, adjunto: d.adjunto, archivo });
    return c.json({ id }, 201);
  });

  // Solo aquí: a la persona no se le marca como leído.
  app.put("/:numero/:telefono/leido", async (c) => {
    const { leido } = await leerCuerpo(c, z.object({ leido: z.boolean() }));
    const r = await bd`
      update conversaciones set sin_leer = ${leido ? 0 : bd`greatest(sin_leer, 1)`}, cambio_en = clock_timestamp()
      where numero_id = ${c.req.param("numero")} and telefono = ${c.req.param("telefono")}`;
    return r.count ? c.json({ ok: true }) : c.json(noEsta, 404);
  });

  app.put("/:numero/:telefono/etiquetas", async (c) => {
    const { ids } = await leerCuerpo(c, z.object({ ids: z.array(z.number().int().positive()).max(20, "Una persona lleva hasta 20 etiquetas.") }));
    const x = await conversacion(c);
    if (!x) return c.json(noEsta, 404);
    await bd.begin(async (tx) => {
      await tx`delete from etiquetas_telefono where telefono = ${x.telefono} and not etiqueta = any(${ids}::int[])`;
      await tx`insert into etiquetas_telefono (telefono, etiqueta) select ${x.telefono}, id from etiquetas where id = any(${ids}::int[]) on conflict do nothing`;
      await tocarChat(tx, x.numero_id, x.telefono);
    });
    return c.json({ ok: true });
  });

  const nadaQueLeer = { error: "Esa persona todavía no ha escrito nada." };
  app.post("/:numero/:telefono/calificar", async (c) => {
    const x = await conversacion(c);
    if (!x) return c.json(noEsta, 404);
    return (await calificar({ bd, ia }, x.numero_id, x.telefono, c.get("quien").nombre)) ? c.json({ ok: true }) : c.json(nadaQueLeer, 409);
  });
  app.post("/:numero/:telefono/sugerir", async (c) => {
    const x = await conversacion(c);
    if (!x) return c.json(noEsta, 404);
    const r = await sugerir({ bd, ia }, x.numero_id, x.telefono, c.get("quien").nombre);
    return r ? c.json(r) : c.json(nadaQueLeer, 409);
  });
  app.post("/:numero/:telefono/transcribir", async (c) => {
    const { mensaje } = await leerCuerpo(c, z.object({ mensaje: z.string().min(1).max(300) }));
    return (await transcribir({ bd, ia }, mensaje, c.get("quien").nombre)) ? c.json({ ok: true }) : c.json({ error: "Esa nota de voz no se puede transcribir." }, 409);
  });

  return app;
}

export function rutasEtiquetas({ bd }: { bd: Bd }): Hono<Entorno> {
  const app = new Hono<Entorno>();
  const ver = async () => ({
    etiquetas: await bd`select e.id, e.nombre, e.tono, count(x.telefono)::int as personas from etiquetas e left join etiquetas_telefono x on x.etiqueta = e.id group by e.id order by lower(e.nombre)`,
  });
  const datos = z.object({ nombre: z.string().trim().min(1, "Escribe el nombre.").max(30, "El nombre lleva hasta 30 caracteres."), tono: z.number().int().min(0).max(7) });
  const repetida = { error: "Ya hay una etiqueta con ese nombre." };

  app.get("/", async (c) => c.json(await ver()));
  app.post("/", async (c) => {
    const d = await leerCuerpo(c, datos);
    const [e] = await bd<{ id: number }[]>`insert into etiquetas (nombre, tono) values (${d.nombre}, ${d.tono}) on conflict do nothing returning id`;
    return e ? c.json({ id: e.id, ...(await ver()) }, 201) : c.json(repetida, 409);
  });
  app.put("/:id", async (c) => {
    const id = numeroDeRuta(c, "id");
    const d = await leerCuerpo(c, datos);
    const [otra] = await bd`select 1 from etiquetas where lower(nombre) = lower(${d.nombre}) and id <> ${id}`;
    if (otra) return c.json(repetida, 409);
    const r = await bd`update etiquetas set nombre = ${d.nombre}, tono = ${d.tono} where id = ${id}`;
    return r.count ? c.json(await ver()) : c.json({ error: "No existe esa etiqueta." }, 404);
  });
  app.delete("/:id", async (c) => {
    await bd`delete from etiquetas where id = ${numeroDeRuta(c, "id")}`;
    return c.json(await ver());
  });
  return app;
}
