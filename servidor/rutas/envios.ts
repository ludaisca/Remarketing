import { randomUUID } from "node:crypto";
import { type Context, Hono } from "hono";
import type { Fragment } from "postgres";
import { z } from "zod";
import { guardarSaliente } from "../chats/guardar.js";
import { SEGMENTOS } from "../copys/revisar.js";
import type { Cartero } from "../envios/cartero.js";
import { armar, type Disponible, faltaLlenar, leerMensajes } from "../envios/mensajes.js";
import { nombreCorto } from "../envios/nombre.js";
import { type Falta, segmentoDe } from "../envios/reparto.js";
import { leerSituacion } from "../envios/situacion.js";
import { senales } from "../resultados/senales.js";
import { abrirSalida, type Conexiones } from "../salida.js";
import { FAMILIAS } from "../seleccion/categorias.js";
import { sinLada } from "../seleccion/telefono.js";
import type { Entorno } from "../sesion.js";
import { ahoraEnMexico, esDia, sumarDias, ZONA } from "../tiempo.js";
import { enviarCsv, escapar, leerCuerpo, validar } from "./comun.js";
import { digitosDeTelefono } from "./datos.js";
import { fallaDeMeta } from "./numeros.js";

const MUESTRA = 12;
const DIAS = 14;
/** Los espacios que nadie ha llenado se ven tal cual. */
const conHuecos = (m: Disponible): Disponible["valores"] => Object.fromEntries(m.campos.map((c) => [c.key, m.valores[c.key] ?? { de: "texto", texto: c.label }]));
const RESULTADOS = ["entregado", "leido", "respondio", "interesado", "cotizo", "compro", "baja", "fallido", "incierto"] as const;
const dia = z.string().refine((d) => !d || esDia(d), "Esa fecha no es válida.").optional();
const consulta = z.object({
  pagina: z.coerce.number().int().min(1).max(100_000).default(1), porPagina: z.coerce.number().int().min(10).max(200).default(50),
  texto: z.string().max(100).optional().transform((v) => v?.trim() || undefined), numero: z.string().max(64).optional(), mensaje: z.string().max(100).optional(),
  resultado: z.enum([...RESULTADOS, ""]).optional(), desde: dia, hasta: dia,
});

/** Los envíos de la lista del día: cómo van, qué mensajes salen y el historial. */
export function rutasEnvios({ cartero, ahora, ...conexiones }: Conexiones & { cartero: Cartero; ahora: () => Date }): Hono<Entorno> {
  const { bd } = conexiones;
  const app = new Hono<Entorno>();
  app.onError((error, c) => fallaDeMeta(c, error));

  const { entregado, leido, respondio, baja: pidioBaja, fallo, interesado, cotizo, compro } = senales(bd);
  const hoy = () => ahoraEnMexico(ahora()).dia;
  const ver = async () => {
    const x = await leerSituacion(bd, ahora());
    // Cuántas personas se quedan sin mensaje y por qué, juntas por lo que hay que arreglar.
    const faltas = new Map<string, { falta: Falta; segmento: string; familia: string | null; esfera: string | null; personas: number }>();
    for (const { persona: p, falta } of x.faltas) {
      if (falta === "sin_cupo") continue;
      const esfera = falta === "sin_numero" ? p.registro.esfera : null;
      const clave = [falta, segmentoDe(p), falta === "sin_mensaje" ? p.registro.familia : "", esfera].join("|");
      const f = faltas.get(clave) ?? { falta, segmento: segmentoDe(p), familia: falta === "sin_mensaje" ? p.registro.familia : null, esfera, personas: 0 };
      f.personas++;
      faltas.set(clave, f);
    }
    const [dias, revisados, sinMensaje] = await Promise.all([
      bd`
        select e.dia::text, count(*) filter (where e.estado <> 'rechazado')::int as mandados, count(*) filter (where ${entregado()})::int as entregados, count(*) filter (where ${leido()})::int as leidos,
          count(*) filter (where ${respondio()})::int as respondieron, count(*) filter (where ${fallo()})::int as fallidos, count(*) filter (where ${pidioBaja()})::int as bajas
        from envios e left join mensajes m on m.id = e.mensaje where e.dia > ${sumarDias(x.hoy, -DIAS)} group by e.dia order by e.dia desc`,
      bd<{ n: number }[]>`select coalesce(max(n), 0)::int as n from (select count(veredicto) as n from revision_casos group by revision_id) r`,
      bd<{ n: number }[]>`select count(*)::int as n from comparacion where dia = ${x.hoy}`,
    ]);
    return {
      clave: x.clave, traba: x.traba, hoy: x.hoy, hora: x.hora, ajustes: x.ajustes, lista: x.lista, pendientes: x.pendientes, asignados: x.asignados.length, comparacion: { van: sinMensaje[0]!.n, faltan: x.comparacion.length }, sin_cupo: x.faltas.filter((f) => f.falta === "sin_cupo").length,
      faltas: [...faltas.values()].sort((a, b) => b.personas - a.personas).slice(0, 30), elegidos: x.mensajes.filter((m) => m.usar).length, revisados: revisados[0]!.n, dias,
      numeros: x.numeros.map((n) => ({ ...n, le_tocan: x.asignados.filter((a) => a.numero === n.id).length })),
      siguientes: x.asignados.slice(0, MUESTRA).map(({ persona: p, numero, mensaje }) => {
        const m = x.mensajes.find((y) => y.clave === mensaje)!;
        const saludo = nombreCorto(p.nombre);
        return {
          telefono: p.telefono, nombre: p.nombre, saludo, segmento: segmentoDe(p), familia: p.registro.familia, esfera: p.registro.esfera, numero: x.numeros.find((n) => n.id === numero)!.nombre, mensaje: m.plantilla,
          texto: armar(m, p, saludo ?? x.ajustes.sin_nombre, null).texto, botones: m.botones, imagen: m.imagen,
        };
      }),
    };
  };

  app.get("/", async (c) => c.json(await ver()));

  // Lo único que hace que la app mande mensajes sola. Nadie más que un administrador.
  app.post("/encender", async (c) => {
    const s = await leerSituacion(bd, ahora());
    if (!s.mensajes.some((m) => m.usar && !m.estorba)) return c.json({ error: "Primero elige al menos un mensaje aprobado en Mensajes que salen." }, 409);
    if (s.numeros.every((n) => n.impide)) return c.json({ error: s.numeros.length ? `Ningún número puede enviar. ${s.numeros[0]!.nombre}: ${s.numeros[0]!.impide}` : "Primero conecta un número." }, 409);
    await bd`update ajustes_envios set encendido = true, encendido_por = ${c.get("quien").nombre}, encendido_en = now() where not encendido`;
    cartero.despertar();
    return c.json(await ver());
  });
  app.post("/pausar", async (c) => {
    await bd`update ajustes_envios set encendido = false`;
    cartero.despertar();
    return c.json(await ver());
  });

  app.put("/ajustes", async (c) => {
    const d = await leerCuerpo(c, z.object({
      hora_desde: z.number().int().min(7, "No se manda antes de las 7 de la mañana.").max(20), hora_hasta: z.number().int().min(8).max(21, "No se manda después de las 9 de la noche."),
      comparacion: z.number("Elige el tamaño del grupo de comparación.").int().min(0).max(50, "Lleva a lo más la mitad de la lista."),
      max_fallas: z.number("Escribe el porcentaje.").int("Escribe un número entero.").min(5, "El mínimo es 5 %.").max(100, "El máximo es 100 %."),
      sin_nombre: z.string().trim().min(2, "Escribe cómo se saluda a quien no tiene nombre.").max(30, "Lleva hasta 30 caracteres."),
    }).refine((x) => x.hora_desde < x.hora_hasta, "La hora de terminar va después de la de empezar."));
    await bd`update ajustes_envios set ${bd(d)}`;
    cartero.despertar();
    return c.json(await ver());
  });

  const marcha = async (c: Context<Entorno>, cambio: Fragment) => {
    const r = await bd`update numeros set ${cambio} where id = ${c.req.param("id") ?? ""} and activo`;
    if (!r.count) return c.json({ error: "Ese número no está conectado." }, 404);
    cartero.despertar();
    return c.json(await ver());
  };
  // Al reanudar se empieza a contar de nuevo: las fallas de antes ya las vio alguien.
  app.post("/numeros/:id/reanudar", (c) => marcha(c, bd`detenido = null, detenido_en = null, espera_hasta = null, reanudado_en = ${ahora()}`));
  app.post("/numeros/:id/detener", (c) => marcha(c, bd`detenido = ${`Lo detuvo ${c.get("quien").nombre}.`}, detenido_en = ${ahora()}`));

  // --- Qué mensajes salen ---

  const verMensajes = async () => {
    const [mensajes, totales] = await Promise.all([
      leerMensajes(bd, hoy()),
      bd<{ clave: string; mandados: number; respondieron: number; fallidos: number }[]>`
        select coalesce('m' || e.plantilla, 'c' || e.plantilla_colibly) as clave, count(*) filter (where e.estado <> 'rechazado')::int as mandados, count(*) filter (where ${respondio()})::int as respondieron,
          count(*) filter (where ${fallo()})::int as fallidos from envios e left join mensajes m on m.id = e.mensaje group by 1`,
    ]);
    const suyos = new Map(totales.map(({ clave, ...t }) => [clave, t]));
    return {
      familias: FAMILIAS, numeros: await bd`select id, via, coalesce(alias, nombre, telefono) as nombre from numeros where activo order by conectado_en`,
      mensajes: mensajes.map((m) => ({ ...m, familia: m.familia || null, ejemplo: armar({ ...m, valores: conHuecos(m) }, { registro: { familia: m.familia || "Ultrasonido" } as never }, "Laura", null).texto, ...(suyos.get(m.clave) ?? { mandados: 0, respondieron: 0, fallidos: 0 }) })),
    };
  };
  const uno = async (c: Context): Promise<Disponible | undefined> => (await leerMensajes(bd, hoy())).find((m) => m.clave === c.req.param("clave"));
  const noEsta = { error: "Esa plantilla ya no está aprobada o su número se desconectó." };

  app.get("/mensajes", async (c) => c.json(await verMensajes()));

  app.put("/mensajes/:clave", async (c) => {
    const m = await uno(c);
    if (!m) return c.json(noEsta, 404);
    const d = await leerCuerpo(c, z.object({
      usar: z.boolean(),
      // Solo las de Colibly: las de Meta salen de un copy, que ya dice a quién va.
      segmentos: z.array(z.enum(SEGMENTOS)).max(4).default([]), familia: z.string().refine((f) => FAMILIAS.includes(f), "Ese equipo no está en el plan.").nullable().default(null),
      valores: z.record(z.string(), z.object({ de: z.enum(["nombre", "equipo", "texto"]), texto: z.string().trim().max(300, "Ese texto es demasiado largo.").optional() })).default({}),
    }));
    if (m.via === "meta") {
      if (d.usar && m.estorba) return c.json({ error: m.estorba }, 409);
      await bd`update plantillas set usar_desde = ${d.usar ? bd`coalesce(usar_desde, ${ahora()})` : null} where id = ${m.id}`;
    } else {
      if (d.usar) {
        const falta = m.estorba && m.campos.length === 0 ? m.estorba : !d.segmentos.length ? "Elige a quién va este mensaje." : faltaLlenar(m.campos, d.valores);
        if (falta) return c.json({ error: falta }, 409);
      }
      const valores = Object.fromEntries(m.campos.flatMap((x) => (d.valores[x.key] ? [[x.key, d.valores[x.key]]] : [])));
      await bd`
        update plantillas_colibly set usar_desde = ${d.usar ? bd`coalesce(usar_desde, ${ahora()})` : null}, segmentos = ${[...new Set(d.segmentos)]}, familia = ${d.familia}, valores = ${bd.json(valores as never)}
        where id = ${m.id} and (enviable or not ${d.usar})`;
    }
    cartero.despertar();
    return c.json(await verMensajes());
  });

  // Solo a quien le escribió a ese número en las últimas 24 horas: sirve para verlo en el propio teléfono.
  app.post("/mensajes/:clave/prueba", async (c) => {
    const d = await leerCuerpo(c, z.object({ numero: z.string("Elige el número.").min(1), telefono: z.string().max(20) }));
    const m = await uno(c);
    if (!m || !m.numeros.includes(d.numero)) return c.json(noEsta, 404);
    if (m.via === "meta" || m.estorba) return c.json({ error: m.estorba ?? "Ese mensaje se prueba desde su copy." }, 409);
    const telefono = sinLada(d.telefono);
    const [quien] = await bd<{ nombre: string | null }[]>`
      select nombre from mensajes where numero_id = ${d.numero} and telefono = ${telefono} and entra and fecha > now() - interval '24 hours' order by fecha desc limit 1`;
    if (!quien) return c.json({ error: "Ese teléfono no le ha escrito a este número en las últimas 24 horas. Mándale primero un mensaje desde tu WhatsApp." }, 409);
    const { texto, plantilla } = armar(m, { registro: { familia: m.familia ?? "Ultrasonido" } as never }, nombreCorto(quien.nombre) ?? "Laura", null);
    const id = await (await abrirSalida(conexiones, d.numero))!.plantilla(telefono, plantilla, randomUUID());
    await guardarSaliente(bd, { id, numero: d.numero, telefono, tipo: "template", texto, autor: c.get("quien").nombre, prueba: true });
    return c.json({ ok: true });
  });

  // --- Historial ---

  const desde = bd`from envios e left join mensajes m on m.id = e.mensaje join numeros n on n.id = e.numero_id left join plantillas p on p.id = e.plantilla left join plantillas_colibly q on q.id = e.plantilla_colibly`;
  const condiciones = (q: z.output<typeof consulta>): Fragment => {
    const f: Fragment[] = [];
    if (q.numero) f.push(bd`e.numero_id = ${q.numero}`);
    if (q.mensaje) f.push(bd`coalesce('m' || e.plantilla, 'c' || e.plantilla_colibly) = ${q.mensaje}`);
    if (q.desde) f.push(bd`e.dia >= ${q.desde}`);
    if (q.hasta) f.push(bd`e.dia <= ${q.hasta}`);
    if (q.texto) {
      const digitos = digitosDeTelefono(q.texto);
      f.push(digitos ? bd`e.telefono like ${digitos}` : bd`e.nombre ilike ${`%${escapar(q.texto)}%`}`);
    }
    const r = {
      entregado, leido, respondio, interesado, cotizo, compro, baja: pidioBaja, fallido: fallo, incierto: () => bd`e.estado = 'incierto'`,
    };
    if (q.resultado) f.push(r[q.resultado]());
    return f.reduce((a, x) => bd`${a} and ${x}`, bd`true`);
  };
  const columnas = () => bd`
    e.telefono, e.nombre, e.tipo, e.registro->>'familia' as familia, e.registro->>'fase' as fase, e.registro->>'esfera' as esfera, e.registro->>'ejecutivo' as ejecutivo, coalesce(n.alias, n.nombre, n.telefono) as numero,
    coalesce(p.nombre, q.nombre) as mensaje, case when e.estado = 'rechazado' then 'fallido' when e.estado = 'incierto' then 'incierto' else coalesce(m.estado, 'aceptado') end as estado,
    coalesce(m.error, e.error) as error, ${respondio()} as respondio, ${interesado()} as interesado, ${cotizo()} as cotizo, ${compro()} as compro, ${pidioBaja()} as baja`;

  app.get("/historial", async (c) => {
    const q = validar(consulta, c.req.query());
    const donde = condiciones(q);
    const [filas, total] = await Promise.all([
      bd`select e.id::float8 as id, e.numero_id, e.creado_en, m.id is not null as hay_chat, ${columnas()} ${desde} where ${donde} order by e.id desc limit ${q.porPagina} offset ${(q.pagina - 1) * q.porPagina}`,
      bd<{ n: number }[]>`select count(*)::int as n ${desde} where ${donde}`,
    ]);
    return c.json({ total: total[0]!.n, pagina: q.pagina, porPagina: q.porPagina, filas });
  });
  app.get("/historial/exportar", async (c) => {
    if (c.get("quien").permiso === "lectura") return c.json({ error: "Tu usuario no tiene permiso para hacer esto." }, 403);
    type F = Record<string, string | boolean | null>;
    return enviarCsv<F>(`envios-${hoy()}`, [
      ["Fecha", (f) => f.fecha], ["Teléfono", (f) => f.telefono], ["Nombre", (f) => f.nombre], ["Tipo", (f) => f.tipo], ["Equipo", (f) => f.familia], ["Fase", (f) => f.fase], ["Esfera", (f) => f.esfera], ["Ejecutivo", (f) => f.ejecutivo],
      ["Número", (f) => f.numero], ["Plantilla", (f) => f.mensaje], ["Estado", (f) => f.estado], ["Respondió", (f) => (f.respondio ? "Sí" : "")], ["Interesado", (f) => (f.interesado ? "Sí" : "")], ["Cotizó en 30 días", (f) => (f.cotizo ? "Sí" : "")], ["Compró en 60 días", (f) => (f.compro ? "Sí" : "")], ["Baja", (f) => (f.baja ? "Sí" : "")], ["Error", (f) => f.error],
    ], bd<F[]>`select to_char(e.creado_en at time zone ${ZONA}, 'YYYY-MM-DD HH24:MI') as fecha, ${columnas()} ${desde} where ${condiciones(validar(consulta, c.req.query()))} order by e.id desc`.cursor(500));
  });

  return app;
}
