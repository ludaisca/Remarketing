import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { Fragment } from "postgres";
import { z } from "zod";
import type { Bd } from "../bd.js";
import { anotarEnvios } from "../meta/avisos.js";
import { bloquear } from "../seleccion/bloqueos.js";
import type { Calculadora } from "../seleccion/calculadora.js";
import { normalizar } from "../seleccion/telefono.js";
import { esDia } from "../tiempo.js";
import { escapar, ULTIMO_CALCULO, validar } from "./comun.js";
import { digitosDeTelefono } from "./datos.js";

const paginado = {
  pagina: z.coerce.number().int().min(1).max(100_000).default(1),
  porPagina: z.coerce.number().int().min(10).max(200).default(50),
  texto: z.string().max(100).optional().transform((v) => v?.trim() || undefined),
};

const MAX_IMPORTAR = 8 * 1024 * 1024;

export function rutasBajas({ bd, calculadora }: { bd: Bd; calculadora: Calculadora }): Hono {
  const app = new Hono();

  app.get("/", async (c) => {
    const q = validar(z.object({ ...paginado, origen: z.enum(["nota", "persona", "respuesta", "importado", ""]).optional() }), c.req.query());
    const filtros: Fragment[] = [];
    if (q.origen) filtros.push(bd`b.origen = ${q.origen}`);
    if (q.texto) {
      const digitos = digitosDeTelefono(q.texto);
      filtros.push(digitos ? bd`b.telefono like ${digitos}` : bd`t.nombre ilike ${`%${escapar(q.texto)}%`}`);
    }
    const desde = bd`from bloqueos b left join telefonos t on t.clave = b.telefono and t.calculo_id = ${ULTIMO_CALCULO(bd)} where ${filtros.reduce((a, f) => bd`${a} and ${f}`, bd`b.activo`)}`;
    const [filas, n, previos] = await Promise.all([
      bd`select b.telefono, b.origen, b.detalle, b.nota, b.cambiado_en, t.nombre ${desde} order by b.cambiado_en desc, b.telefono limit ${q.porPagina} offset ${(q.pagina - 1) * q.porPagina}`,
      bd<{ n: number }[]>`select count(*)::int as n ${desde}`,
      bd`select count(*)::int as total, max(dia)::text as ultimo from envios_previos`,
    ]);
    return c.json({ total: n[0]!.n, pagina: q.pagina, porPagina: q.porPagina, filas, previos: previos[0] });
  });

  // Un CSV con las columnas telefono, tipo y fecha. "baja" y "bloqueado" van a
  // No contactar; "envio" anota cuándo recibió su última campaña.
  app.post("/importar", bodyLimit({ maxSize: MAX_IMPORTAR, onError: (c) => c.json({ error: "El archivo pesa más de 8 MB." }, 413) }), async (c) => {
    const lineas = (await c.req.text()).replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim());
    const celdas = (l: string) => l.split(/[,;\t]/).map((x) => x.trim().replace(/^"|"$/g, ""));
    const titulos = celdas(lineas.shift() ?? "").map((t) => t.toLowerCase().normalize("NFD").replace(/\p{M}/gu, ""));
    const [iTelefono, iTipo, iFecha] = ["telefono", "tipo", "fecha"].map((t) => titulos.indexOf(t)) as [number, number, number];
    if (iTelefono < 0 || iTipo < 0) return c.json({ error: "El archivo necesita las columnas telefono y tipo en el primer renglón." }, 400);
    const bajas: { telefono: string; bloqueado: boolean }[] = [];
    const envios: { telefono: string; dia: string }[] = [];
    let omitidos = 0;
    for (const l of lineas) {
      const x = celdas(l);
      const t = normalizar(x[iTelefono] ?? "", null);
      const tipo = (x[iTipo] ?? "").toLowerCase();
      const dia = (x[iFecha] ?? "").slice(0, 10);
      if (!("telefono" in t)) omitidos++;
      else if (tipo === "baja" || tipo === "bloqueado") bajas.push({ telefono: t.telefono, bloqueado: tipo === "bloqueado" });
      else if (tipo === "envio" && esDia(dia) && dia <= calculadora.hoy()) envios.push({ telefono: t.telefono, dia });
      else omitidos++;
    }
    if (!bajas.length && !envios.length) return c.json({ error: "Ningún renglón sirve: revisa que los teléfonos tengan 10 dígitos y que el tipo sea baja, bloqueado o envio." }, 400);
    await bd.begin(async (tx) => {
      await bloquear(tx, calculadora.hoy(), bajas.map((b) => ({ telefono: b.telefono, origen: "importado", nota: null, detalle: b.bloqueado ? "Estaba bloqueado en WAB" : "Pidió la baja en WAB" })));
      if (envios.length) await anotarEnvios(tx, envios);
    });
    await calculadora.pedir();
    return c.json({ bajas: new Set(bajas.map((b) => b.telefono)).size, envios: new Set(envios.map((e) => e.telefono)).size, omitidos });
  });

  return app;
}
