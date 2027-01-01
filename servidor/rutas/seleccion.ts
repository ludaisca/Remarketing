import { Hono } from "hono";
import type { Fragment } from "postgres";
import { z } from "zod";
import type { Bd } from "../bd.js";
import { bloquear } from "../seleccion/bloqueos.js";
import { type Calculadora, leerAjustes, paraReglas } from "../seleccion/calculadora.js";
import { FAMILIAS } from "../seleccion/categorias.js";
import { leerExpedientes } from "../seleccion/expedientes.js";
import { leerNota } from "../seleccion/notas.js";
import { decidir, MOTIVOS } from "../seleccion/reglas.js";
import type { Entorno } from "../sesion.js";
import { enviarCsv, escapar, leerCuerpo, numeroDeRuta, validar } from "./comun.js";
import { digitosDeTelefono } from "./datos.js";

const CASOS = 100;
const clave = z.string().regex(/^([2-9]\d{9}|c:.{1,100})$/, "Ese teléfono no es válido.");
const opcion = z.string().max(200).optional().transform((v) => v || undefined);
const meses = (minimo: number, maximo: number) => z.number().int().min(minimo).max(maximo).nullable();

const consulta = z.object({
  pagina: z.coerce.number().int().min(1).max(100_000).default(1),
  porPagina: z.coerce.number().int().min(10).max(200).default(50),
  texto: z.string().max(100).optional().transform((v) => v?.trim() || undefined),
  tipo: opcion, familia: opcion, esfera: opcion, motivo: opcion,
  turno: z.coerce.number().int().min(1).max(8).optional().or(z.literal("").transform(() => undefined)),
});

export function rutasSeleccion({ bd, calculadora }: { bd: Bd; calculadora: Calculadora }): Hono<Entorno> {
  const app = new Hono<Entorno>();
  const ultimo = async () => (await bd<{ id: number }[]>`select id from calculos where estado = 'terminado' order by id desc limit 1`)[0]?.id ?? null;

  app.get("/", async (c) => {
    const [ajustes, calculos, vivo, descarga, lista] = await Promise.all([
      leerAjustes(bd),
      bd`select id, dia::text, contactos_desde::text, notas_desde::text, datos_hasta::text, ajustes, resumen, terminado_en
        from calculos where estado = 'terminado' order by id desc limit 1`,
      bd`select id, estado, avance, error from calculos order by id desc limit 1`,
      bd`select 1 from descargas where estado in ('pendiente', 'en_curso')`,
      bd`select l.dia::text, (select count(*)::int from lista_telefonos t where t.dia = l.dia) as total from listas l order by l.dia desc limit 1`,
    ]);
    return c.json({
      hoy: calculadora.hoy(), familias: FAMILIAS, ajustes, calculo: calculos[0] ?? null, ultimoIntento: vivo[0] ?? null,
      descargando: descarga.length > 0, lista: lista[0] ?? null,
    });
  });

  app.post("/calcular", async (c) => {
    const [datos] = await bd`select 1 from contactos limit 1`;
    if (!datos) return c.json({ error: "Primero descarga los datos de Limenka." }, 409);
    await calculadora.pedir();
    return c.json({ ok: true }, 202);
  });

  app.put("/ajustes", async (c) => {
    const d = await leerCuerpo(c, z.object({
      por_dia: z.number("Escribe cuántos teléfonos lleva la lista.").int().min(50, "La lista lleva al menos 50 teléfonos.").max(5000, "La lista lleva como máximo 5,000 teléfonos."),
      meses_ya_compro: meses(0, 60), meses_no_interesa: meses(0, 60), meses_lead_viejo: meses(1, 120),
      enfoque: z.array(z.string().refine((f) => FAMILIAS.includes(f), "Uno de los equipos no está en el plan.")).max(FAMILIAS.length),
    }));
    await bd`
      update ajustes set por_dia = ${d.por_dia}, meses_ya_compro = ${d.meses_ya_compro}, meses_no_interesa = ${d.meses_no_interesa},
        meses_lead_viejo = ${d.meses_lead_viejo}, enfoque = ${d.enfoque}`;
    const [datos] = await bd`select 1 from contactos limit 1`;
    if (datos) await calculadora.pedir();
    return c.json(await leerAjustes(bd));
  });

  type Renglon = { telefono: string | null; nombre: string | null; tipo: string; registro: Record<string, string | null>; turno: number | null; motivo: string | null };
  const descargar = (vista: string, filas: AsyncIterable<readonly Renglon[]>) => enviarCsv<Renglon>(`${vista}-${calculadora.hoy()}`, [
    ["Teléfono", (f) => f.telefono], ["Nombre", (f) => f.nombre], ["Tipo", (f) => f.tipo], ["Equipo", (f) => f.registro.categoria], ["Fase", (f) => f.registro.fase], ["Ejecutivo", (f) => f.registro.ejecutivo],
    ["Esfera", (f) => f.registro.esfera], ["Registro", (f) => f.registro.dia], ["Turno", (f) => f.turno], ["Motivo", (f) => (f.motivo ? f.motivo.replaceAll("_", " ") : "")],
  ], filas);

  // Las tres vistas: la lista del día, la fila completa y los que quedan fuera.
  app.get("/telefonos/:vista", async (c) => {
    const vista = validar(z.enum(["lista", "fila", "fuera"], "No existe esa vista."), c.req.param("vista"));
    const q = validar(consulta, c.req.query());
    const id = await ultimo();
    const saltar = (q.pagina - 1) * q.porPagina;
    const filtros: Fragment[] = [];
    if (q.tipo) filtros.push(bd`t.tipo = ${q.tipo}`);
    if (q.texto) {
      const digitos = digitosDeTelefono(q.texto);
      filtros.push(digitos ? bd`t.telefono like ${digitos}` : bd`t.nombre ilike ${`%${escapar(q.texto)}%`}`);
    }
    if (q.turno && vista !== "fuera") filtros.push(bd`t.turno = ${q.turno}`);
    const csv = c.req.query("formato") === "csv";
    if (csv && c.get("quien").permiso === "lectura") return c.json({ error: "Tu usuario no tiene permiso para hacer esto." }, 403);
    const unir = (base: Fragment) => filtros.reduce((a, f) => bd`${a} and ${f}`, base);

    if (vista === "lista") {
      if (q.familia) filtros.push(bd`t.registro->>'familia' = ${q.familia}`);
      if (q.esfera) filtros.push(bd`t.registro->>'esfera' = ${q.esfera}`);
      const donde = unir(bd`t.dia = (select max(dia) from listas)`);
      if (csv) return descargar("lista", bd<Renglon[]>`select t.telefono, t.nombre, t.tipo, t.registro, t.turno, null as motivo from lista_telefonos t where ${donde} order by t.posicion`.cursor(1000));
      const [filas, n] = await Promise.all([
        bd`select t.telefono as clave, t.telefono, t.posicion, t.nombre, t.tipo, t.registro, t.turno from lista_telefonos t
          where ${donde} order by t.posicion limit ${q.porPagina} offset ${saltar}`,
        bd<{ n: number }[]>`select count(*)::int as n from lista_telefonos t where ${donde}`,
      ]);
      return c.json({ total: n[0]!.n, pagina: q.pagina, porPagina: q.porPagina, filas });
    }

    if (q.familia) filtros.push(bd`t.familia = ${q.familia}`);
    if (q.esfera) filtros.push(bd`t.esfera = ${q.esfera}`);
    if (q.motivo && vista === "fuera") filtros.push(bd`t.motivo = ${q.motivo}`);
    const donde = unir(bd`t.calculo_id = ${id ?? 0} and ${vista === "fila" ? bd`t.turno is not null` : bd`t.turno is null`}`);
    const orden = vista === "fila" ? bd`t.adelantado desc, t.turno, t.dia desc nulls last, t.clave` : bd`t.dia desc nulls last, t.clave`;
    if (csv) return descargar(vista, bd<Renglon[]>`select t.telefono, t.nombre, t.tipo, t.registro, t.turno, t.motivo from telefonos t where ${donde} order by ${orden}`.cursor(1000));
    const [filas, n] = await Promise.all([
      bd`select t.clave, t.telefono, t.nombre, t.contactos, t.tipo, t.registro, t.turno, t.motivo, t.razones, t.libre::text from telefonos t
        where ${donde} order by ${orden} limit ${q.porPagina} offset ${saltar}`,
      bd<{ n: number }[]>`select count(*)::int as n from telefonos t where ${donde}`,
    ]);
    return c.json({ total: n[0]!.n, pagina: q.pagina, porPagina: q.porPagina, filas });
  });

  // Todo lo que se sabe de un teléfono y qué deciden las reglas en este momento.
  app.get("/expediente/:clave", async (c) => {
    const k = validar(clave, c.req.param("clave"));
    const x = (await leerExpedientes(bd, [k])).get(k);
    if (!x) return c.json({ error: "Ese teléfono no está en lo descargado." }, 404);
    const [ajustes, crudos] = await Promise.all([
      leerAjustes(bd),
      bd<{ id: string; telefono: string | null; telefono_alterno: string | null }[]>`
        select c.id, c.telefono, c.telefono_alterno from claves k join contactos c on c.id = k.contacto_id where k.clave = ${k} and not c.ausente`,
    ]);
    const telefonoDe = new Map(crudos.map((f) => [f.id, f]));
    return c.json({
      clave: k,
      telefono: x.problema ? null : k,
      alterno: x.alterno,
      bloqueo: x.bloqueo,
      decision: decidir(x, calculadora.hoy(), paraReglas(ajustes)),
      contactos: x.contactos.map((f) => ({ ...f, telefono: telefonoDe.get(f.id)?.telefono ?? null, telefono_alterno: telefonoDe.get(f.id)?.telefono_alterno ?? null })),
      cotizaciones: x.cotizaciones, pedidos: x.pedidos,
      seguimientos: x.seguimientos.slice(0, 100).map((s) => ({ ...s, ...leerNota(s) })),
      totalSeguimientos: x.seguimientos.length,
    });
  });

  app.put("/bloqueo/:telefono", async (c) => {
    const t = validar(clave, c.req.param("telefono"));
    const d = await leerCuerpo(c, z.object({ activo: z.boolean() }));
    if (t.startsWith("c:")) return c.json({ error: "Ese contacto no tiene un teléfono válido." }, 400);
    if (d.activo) await bloquear(bd, calculadora.hoy(), [{ telefono: t, origen: "persona", detalle: "Se marcó en la app como No contactar", nota: null }]);
    else {
      await bd`
        insert into bloqueos (telefono, activo, origen, detalle) values (${t}, false, 'persona', 'Se quitó en la app la marca No contactar')
        on conflict (telefono) do update set activo = false, origen = 'persona', detalle = excluded.detalle, nota = null, cambiado_en = now()`;
      await calculadora.pedir();
    }
    return c.json({ ok: true });
  });

  app.get("/revisiones", async (c) =>
    c.json({
      revisiones: await bd`
        select r.id, r.origen, r.dia::text, r.creada_en, count(*)::int as casos, count(k.veredicto)::int as revisados,
          count(*) filter (where k.veredicto = 'mal')::int as mal
        from revisiones r join revision_casos k on k.revision_id = r.id group by r.id order by r.id desc limit 20`,
    }));

  app.post("/revisiones", async (c) => {
    const d = await leerCuerpo(c, z.object({ origen: z.enum(["lista", "fila", "fuera"]) }));
    const id = await ultimo();
    if (id === null) return c.json({ error: "Todavía no hay una lista calculada." }, 409);
    const nueva = await bd.begin(async (tx) => {
      const [r] = await tx<{ id: number }[]>`insert into revisiones (origen, dia) values (${d.origen}, ${calculadora.hoy()}) returning id`;
      const n = await tx`
        insert into revision_casos (revision_id, posicion, clave, nombre, decision)
        select ${r!.id}::int, row_number() over (), m.clave, m.nombre,
          jsonb_build_object('tipo', m.tipo, 'registro', m.registro, 'turno', m.turno, 'razones', m.razones, 'libre', m.libre)
        from (
          select * from telefonos t where t.calculo_id = ${id} and ${
            d.origen === "fuera" ? tx`t.turno is null`
            : d.origen === "fila" ? tx`t.turno is not null`
            : tx`t.telefono in (select telefono from lista_telefonos where dia = (select max(dia) from listas))`}
          order by random() limit ${CASOS}
        ) m`;
      if (!n.count) throw new SinCasos();
      return r!.id;
    }).catch((error: unknown) => {
      if (error instanceof SinCasos) return null;
      throw error;
    });
    return nueva === null ? c.json({ error: "No hay teléfonos de donde sacar la muestra." }, 409) : c.json({ id: nueva }, 201);
  });

  app.get("/revisiones/:id", async (c) => {
    const id = numeroDeRuta(c, "id");
    const [r] = await bd`select id, origen, dia::text, creada_en from revisiones where id = ${id}`;
    if (!r) return c.json({ error: "No existe esa revisión." }, 404);
    const casos = await bd`
      select posicion, clave, nombre, decision, veredicto, comentario, revisado_en from revision_casos where revision_id = ${id} order by posicion`;
    return c.json({ ...r, casos });
  });

  app.put("/revisiones/:id/casos/:posicion", async (c) => {
    const id = numeroDeRuta(c, "id");
    const posicion = numeroDeRuta(c, "posicion");
    const d = await leerCuerpo(c, z.object({
      veredicto: z.enum(["bien", "mal"]).nullable(),
      comentario: z.string().max(1000, "El comentario es demasiado largo.").nullable().transform((t) => t?.trim() || null),
    }));
    const r = await bd`
      update revision_casos set veredicto = ${d.veredicto}, comentario = ${d.comentario}, revisado_en = ${d.veredicto ? bd`now()` : null}
      where revision_id = ${id} and posicion = ${posicion}`;
    return r.count ? c.json({ ok: true }) : c.json({ error: "No existe ese caso." }, 404);
  });

  app.get("/opciones", async (c) => {
    const esferas = await bd<{ v: string }[]>`select distinct esfera as v from ejecutivos where esfera is not null order by 1`;
    return c.json({ esferas: esferas.map((f) => f.v), familias: FAMILIAS, motivos: Object.keys(MOTIVOS) });
  });

  return app;
}

class SinCasos extends Error {}
