import { randomBytes } from "node:crypto";
import { type Context, Hono } from "hono";
import { z } from "zod";
import type { Bd } from "../bd.js";
import type { Cifrado } from "../cifrado.js";
import { type ClienteMeta, leer, MetaNoDisponible, MetaRechazo } from "../meta/cliente.js";
import { abrirApp, cuentaDe, numerosDe, revisarNumero, revisarToken } from "../meta/numeros.js";
import { sinLada } from "../seleccion/telefono.js";
import type { Entorno } from "../sesion.js";
import { leerCuerpo, numeroDeRuta, validar } from "./comun.js";

const secreto = (minimo: string, maximo = 1000) => z.string().trim().min(20, minimo).max(maximo).regex(/^[\x21-\x7e]+$/, "No lleva espacios ni saltos de línea.");
const idDeMeta = (mensaje: string) => z.string().trim().regex(/^\d{5,25}$/, mensaje);
const WABA = idDeMeta("El identificador de la cuenta de WhatsApp lleva solo números.");
const TEXTO_PRUEBA = "Mensaje de prueba de Remarketing. Si lo ves, este número quedó conectado.";

/** Convierte las fallas de Meta en una respuesta que se puede leer. */
export function fallaDeMeta(c: Context, error: unknown): Response {
  if (error instanceof MetaRechazo) return c.json({ error: error.message }, 422);
  if (error instanceof MetaNoDisponible) return c.json({ error: error.message }, 502);
  throw error;
}

export function rutasNumeros({ bd, cifrado, meta }: { bd: Bd; cifrado: Cifrado; meta: ClienteMeta }): Hono<Entorno> {
  const app = new Hono<Entorno>();
  app.onError((error, c) => fallaDeMeta(c, error));

  const ver = async (c: Context<Entorno>) => {
    const [apps, numeros] = await Promise.all([
      bd`select id, app_id, nombre, vence_en, ruta, verificacion, verificada_en, ultimo_aviso_en, problema from meta_apps order by id`,
      bd`
        select n.id, n.app, n.waba_id, n.waba, n.telefono, n.nombre, n.alias, n.segmentos, n.estado, n.calidad, n.estado_nombre, n.limite, n.problema, n.revisado_en,
          m.fecha as ultima_respuesta
        from numeros n left join lateral (select fecha from mensajes where numero_id = n.id and entra order by fecha desc limit 1) m on true
        where n.activo order by n.conectado_en`,
    ]);
    // La dirección de los avisos y su palabra clave solo le sirven a quien configura Meta.
    const admin = c.get("quien").permiso === "administrador";
    return { apps: admin ? apps : apps.map(({ ruta: _r, verificacion: _v, ...a }) => a), numeros };
  };
  const numero = async (c: Context) => {
    const id = validar(idDeMeta("Ese número no es válido."), c.req.param("id"));
    const [n] = await bd<{ id: string; app: number; waba_id: string; nombre: string }[]>`
      select id, app, waba_id, coalesce(alias, nombre, telefono) as nombre from numeros where id = ${id} and activo`;
    return n ? { ...n, acceso: (await abrirApp(bd, cifrado, n.app))! } : null;
  };
  const noEsta = { error: "Ese número no está conectado." };

  app.get("/", async (c) => c.json(await ver(c)));

  const datosDeApp = z.object({
    appId: idDeMeta("El identificador de la App lleva solo números."),
    secreto: secreto("La clave secreta de la App tiene 32 caracteres."),
    token: secreto("Pega el token completo."),
  });

  // Se comprueban con Meta antes de guardarse y nunca se devuelven. Con una
  // App que ya existe, reemplaza el secreto y el token y conserva la dirección.
  app.put("/apps", async (c) => {
    const d = await leerCuerpo(c, datosDeApp);
    const r = await revisarToken(meta, d);
    await bd`
      insert into meta_apps (app_id, nombre, secreto_cifrado, token_cifrado, vence_en, ruta, verificacion)
      values (${d.appId}, ${r.nombre}, ${cifrado.cifrar(d.secreto)}, ${cifrado.cifrar(d.token)}, ${r.vence}, ${randomBytes(18).toString("base64url")}, ${randomBytes(18).toString("base64url")})
      on conflict (app_id) do update set nombre = excluded.nombre, secreto_cifrado = excluded.secreto_cifrado, token_cifrado = excluded.token_cifrado,
        vence_en = excluded.vence_en, problema = null`;
    return c.json(await ver(c));
  });

  app.delete("/apps/:app", async (c) => {
    const id = numeroDeRuta(c, "app");
    const [usada] = await bd`select 1 from numeros where app = ${id} and activo`;
    if (usada) return c.json({ error: "Primero desconecta los números que usan esta App." }, 409);
    // Si ya tuvo números, sus mensajes la necesitan: se queda guardada.
    const [historial] = await bd`select 1 from numeros where app = ${id}`;
    if (historial) return c.json({ error: "Esta App tuvo números conectados y guarda su historial, así que no se borra. Puedes cambiarle el token." }, 409);
    await bd`delete from meta_apps where id = ${id}`;
    return c.json(await ver(c));
  });

  // Los números que el token alcanza a ver. Si el token no dice a qué cuentas
  // llega, se pide el identificador de la cuenta.
  app.get("/apps/:app/disponibles", async (c) => {
    const a = await abrirApp(bd, cifrado, numeroDeRuta(c, "app"));
    if (!a) return c.json({ error: "No existe esa App." }, 404);
    const una = c.req.query("waba");
    const wabas = una ? [validar(WABA, una)] : (await revisarToken(meta, { appId: a.app_id, secreto: a.secreto, token: a.token })).wabas;
    const conectados = new Set((await bd<{ id: string }[]>`select id from numeros where activo`).map((n) => n.id));
    const cuentas = [];
    const fallas: { waba: string; error: string }[] = [];
    for (let i = 0; i < wabas.length; i += 4) {
      const grupo = wabas.slice(i, i + 4);
      for (const [j, r] of (await Promise.allSettled(grupo.map((w) => cuentaDe(meta, a, w)))).entries()) {
        if (r.status === "fulfilled") cuentas.push({ ...r.value, numeros: r.value.numeros.map((n) => ({ ...n, conectado: conectados.has(n.id) })) });
        else if (una || !(r.reason instanceof MetaRechazo || r.reason instanceof MetaNoDisponible)) throw r.reason;
        else fallas.push({ waba: grupo[j]!, error: r.reason.message });
      }
    }
    return c.json({ cuentas, fallas });
  });

  // Suscribe nuestra App a la cuenta. Las otras Apps que ya la usan siguen igual.
  app.post("/", async (c) => {
    const d = await leerCuerpo(c, z.object({ app: z.number().int().positive(), waba: WABA, id: idDeMeta("Ese número no es válido.") }));
    const a = await abrirApp(bd, cifrado, d.app);
    if (!a) return c.json({ error: "No existe esa App." }, 404);
    const [cuenta, numeros] = await Promise.all([
      meta.pedir("GET", d.waba, { token: a.token, consulta: { fields: "id,name" } }),
      numerosDe(meta, a.token, d.waba),
    ]);
    const n = numeros.find((x) => x.id === d.id);
    if (!n) return c.json({ error: "Ese número no está en esa cuenta de WhatsApp." }, 404);
    await meta.pedir("POST", `${d.waba}/subscribed_apps`, { token: a.token });
    await bd`
      insert into numeros (id, app, waba_id, waba, telefono, nombre) values (${d.id}, ${d.app}, ${d.waba}, ${leer.texto(cuenta.name)}, ${n.telefono}, ${n.nombre})
      on conflict (id) do update set app = excluded.app, waba_id = excluded.waba_id, waba = excluded.waba, activo = true, conectado_en = now()`;
    await revisarNumero({ bd, meta }, a.token, d.id);
    return c.json(await ver(c), 201);
  });

  app.put("/:id", async (c) => {
    const n = await numero(c);
    if (!n) return c.json(noEsta, 404);
    const d = await leerCuerpo(c, z.object({
      alias: z.string().trim().max(60, "El nombre lleva hasta 60 caracteres.").transform((t) => t || null),
      segmentos: z.array(z.enum(["lead", "oportunidad", "cliente"])).max(3),
    }));
    await bd`update numeros set alias = ${d.alias}, segmentos = ${[...new Set(d.segmentos)]} where id = ${n.id}`;
    return c.json(await ver(c));
  });

  app.post("/:id/revisar", async (c) => {
    const n = await numero(c);
    if (!n) return c.json(noEsta, 404);
    await revisarNumero({ bd, meta }, n.acceso.token, n.id);
    return c.json(await ver(c));
  });

  // Solo hace falta en un número recién agregado a Meta.
  app.post("/:id/activar", async (c) => {
    const n = await numero(c);
    if (!n) return c.json(noEsta, 404);
    const { pin } = await leerCuerpo(c, z.object({ pin: z.string().regex(/^\d{6}$/, "El PIN lleva 6 números.") }));
    await meta.pedir("POST", `${n.id}/register`, { token: n.acceso.token, cuerpo: { messaging_product: "whatsapp", pin } });
    await revisarNumero({ bd, meta }, n.acceso.token, n.id);
    return c.json(await ver(c));
  });

  // Deja de recibir y de enviar aquí. En Meta el número sigue igual, y lo que
  // ya llegó se conserva.
  app.delete("/:id", async (c) => {
    const n = await numero(c);
    if (!n) return c.json(noEsta, 404);
    const [otro] = await bd`select 1 from numeros where waba_id = ${n.waba_id} and app = ${n.app} and id <> ${n.id} and activo`;
    if (!otro) {
      await meta.pedir("DELETE", `${n.waba_id}/subscribed_apps`, { token: n.acceso.token }).catch((error: unknown) => {
        // Con el token revocado ya no llega nada: se puede desconectar igual.
        if (!(error instanceof MetaRechazo)) throw error;
      });
    }
    await bd`update numeros set activo = false where id = ${n.id}`;
    return c.json(await ver(c));
  });

  // Quién le ha escrito a este número en las últimas 24 horas: a esos se les
  // puede contestar con texto libre, así que sirven para probar.
  app.get("/:id/prueba", async (c) => {
    const n = await numero(c);
    if (!n) return c.json(noEsta, 404);
    return c.json({
      mensajes: await bd`
        select distinct on (telefono) telefono, nombre, tipo, texto, fecha from mensajes
        where numero_id = ${n.id} and entra and fecha > now() - interval '24 hours' order by telefono, fecha desc limit 50`,
      enviados: await bd`select id, telefono, estado, error, fecha from mensajes where numero_id = ${n.id} and prueba order by fecha desc limit 5`,
    });
  });

  app.post("/:id/prueba", async (c) => {
    const n = await numero(c);
    if (!n) return c.json(noEsta, 404);
    const d = await leerCuerpo(c, z.object({ telefono: z.string().min(8, "Escribe el teléfono.").max(20) }));
    const telefono = sinLada(d.telefono);
    if (telefono.length !== 10) return c.json({ error: "Escribe un teléfono de México de 10 dígitos." }, 400);
    const [abierta] = await bd`select 1 from mensajes where numero_id = ${n.id} and telefono = ${telefono} and entra and fecha > now() - interval '24 hours'`;
    if (!abierta) return c.json({ error: "Ese teléfono no le ha escrito a este número en las últimas 24 horas. Mándale primero un mensaje desde tu WhatsApp." }, 409);
    const r = await meta.pedir("POST", `${n.id}/messages`, {
      token: n.acceso.token,
      cuerpo: { messaging_product: "whatsapp", recipient_type: "individual", to: `52${telefono}`, type: "text", text: { body: TEXTO_PRUEBA } },
    });
    await guardarPrueba(bd, { respuesta: r, numero: n.id, telefono, tipo: "text", texto: TEXTO_PRUEBA });
    return c.json({ ok: true });
  });

  return app;
}

export async function guardarPrueba(bd: Bd, m: { respuesta: Record<string, unknown>; numero: string; telefono: string; tipo: string; texto: string }): Promise<void> {
  const id = leer.texto(leer.objeto((Array.isArray(m.respuesta.messages) ? m.respuesta.messages : [])[0]).id);
  if (!id) throw new MetaNoDisponible("Meta aceptó el mensaje pero no dio su identificador.");
  await bd`
    insert into mensajes (id, numero_id, telefono, entra, tipo, texto, prueba, estado, fecha)
    values (${id}, ${m.numero}, ${m.telefono}, false, ${m.tipo}, ${m.texto}, true, 'aceptado', now())`;
}
