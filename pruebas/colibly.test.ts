import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { montar } from "./apoyo.js";
import { CANAL, PLANTILLA } from "./colibly-falso.js";
import { inventar } from "./limenka-falso.js";

let m: Awaited<ReturnType<typeof montar>>;
let ruta = "";
const INICIO = new Date("2026-12-15T15:00:00Z");
let reloj = new Date(INICIO);
const TEL = "5543219876";
type Extra = Parameters<(typeof m)["colibly"]["aviso"]>[2];
const llave = (x = m.colibly.llave) => m.pedir("PUT", "/api/numeros/colibly", { llave: x });
const avisar = async (tipo: string, data: Record<string, unknown>, o: Extra = {}, donde = ruta) => {
  const a = m.colibly.aviso(tipo, data, { telefono: TEL, ...o });
  const r = await m.pedir("POST", donde, a.cuerpo, { origin: "", cookie: "", "x-colibly-signature": a.firma });
  await Promise.all([m.vigilante.esperar(), m.ayudante.esperar()]);
  return r.estado;
};
const de = (metodo: string, r: string) => m.colibly.peticiones.filter((p) => p.metodo === metodo && p.ruta === r);
const numero = async () => (await m.pedir("GET", "/api/numeros")).json.numeros.find((n: { id: string }) => n.id === CANAL);
const mensajes = () => m.bd`select id, entra, tipo, texto, autor, estado, codigo, baja, adjunto, transcripcion from mensajes order by recibido_en`;

before(async () => {
  m = await montar(inventar("2026-12-01", "2026-12-02", { contactos: 1, seguimientos: 1 }), () => reloj);
  await m.entrar();
});
after(() => m.cerrar());
beforeEach(() => {
  m.colibly.falla = () => undefined;
  m.colibly.peticiones = [];
  reloj = new Date(INICIO);
});

test("la llave se comprueba y nunca se devuelve", async () => {
  assert.match((await llave("sk_live_otra-que-no-existe")).json.error, /rechazó la llave/);
  m.colibly.permisos = ["conversations:read"];
  assert.match((await llave()).json.error, /enviar mensajes \(messages:send\), administrar webhooks/);
  m.colibly.permisos = ["conversations:read", "messages:send", "webhooks:manage"];
  m.colibly.soloAlgunos = [CANAL];
  assert.match((await llave()).json.error, /todos los números/);
  m.colibly.soloAlgunos = null;
  assert.equal((await m.bd`select 1 from colibly`).length, 0);
  const r = await llave();
  assert.equal(r.estado, 200, r.texto);
  assert.equal(r.json.colibly.organizacion, "Equipos de prueba");
  assert.ok(!r.texto.includes(m.colibly.llave));
  const [g] = await m.bd`select llave_cifrada, ruta from colibly`;
  assert.ok(!g!.llave_cifrada.includes("sk_live"));
  ruta = `/avisos/colibly/${g!.ruta}`;
  assert.equal(m.colibly.webhooks.length, 1, "sin números no crea avisos");
});

test("conectar un número pone un aviso propio y no toca los que había", async () => {
  const { canales } = (await m.pedir("GET", "/api/numeros/colibly/canales")).json;
  assert.deepEqual(canales.map((c: { nombre: string; conectado: boolean }) => [c.nombre, c.conectado]), [["Ventas Norte", false], ["Ventas Sur", false]], "solo los que mandan plantillas");
  assert.equal((await m.pedir("POST", "/api/numeros/colibly/canales", { id: "canal_qr_03" })).estado, 404);

  // Si los avisos no se pueden poner, el número no queda a medias.
  m.colibly.falla = (p) => (p.ruta === "webhooks" ? { estado: 402, clave: "plan_required" } : undefined);
  assert.match((await m.pedir("POST", "/api/numeros/colibly/canales", { id: CANAL })).json.error, /plan de Colibly/);
  assert.equal(await numero(), undefined);
  m.colibly.falla = () => undefined;

  const r = await m.pedir("POST", "/api/numeros/colibly/canales", { id: CANAL });
  assert.equal(r.estado, 201, r.texto);
  assert.deepEqual([r.json.numeros[0].via, r.json.numeros[0].nombre, r.json.numeros[0].estado, r.json.numeros[0].segmentos], ["colibly", "Ventas Norte", "CONNECTED", []]);
  assert.equal(m.colibly.webhooks.length, 2);
  const [ajeno, nuestro] = m.colibly.webhooks;
  assert.deepEqual([ajeno!.url, ajeno!.isActive], ["https://otro.ejemplo/aviso", true]);
  assert.deepEqual([nuestro!.url, nuestro!.channelIds], [`http://app.prueba${ruta}`, [CANAL]]);
  assert.ok(!r.texto.includes(m.colibly.secreto));
  assert.ok(m.colibly.peticiones.every((p) => !p.ruta.includes("wh_de_otro")));

  // Al mismo teléfono no se le conecta por los dos caminos.
  await m.bd`insert into meta_apps (app_id, nombre, secreto_cifrado, token_cifrado, ruta, verificacion) values ('1', 'x', 'x', 'x', 'x', 'x')`;
  await m.bd`insert into numeros (id, app, waba_id, telefono) values ('200000000000009', 1, '1', '+52 1 55 4000 0012')`;
  assert.match((await m.pedir("POST", "/api/numeros/colibly/canales", { id: "canal_sur_02" })).json.error, /directo a Meta/);
  await m.bd`delete from numeros where id = '200000000000009'`;
});

test("solo entran avisos firmados y recientes", async () => {
  const x = m.colibly.mensaje("m0");
  assert.equal(await avisar("message.received", x, { secreto: "otro-secreto-cualquiera" }), 403);
  assert.equal(await avisar("message.received", x, { hace: 900 }), 403);
  assert.equal(await avisar("message.received", x, {}, "/avisos/colibly/inventada"), 403);
  assert.equal(await avisar("message.received", x, { prueba: true }), 200);
  assert.equal(await avisar("message.received", x, { grupo: true }), 200);
  assert.equal(await avisar("message.received", x, { canal: "canal_sur_02" }), 200);
  assert.equal((await mensajes()).length, 0);
});

test("lo que escriben llega a Chats y se contesta por Colibly", async () => {
  const x = m.colibly.mensaje("m1", { text: "¿Qué precio tiene?" });
  await avisar("message.received", x);
  await avisar("message.received", x);
  const chats = (await m.pedir("GET", "/api/chats")).json;
  assert.deepEqual([chats.total, chats.filas[0].sin_leer, chats.filas[0].texto], [1, 1, "¿Qué precio tiene?"]);
  const r = await m.pedir("POST", `/api/chats/${CANAL}/${TEL}/mensajes`, { texto: "Con gusto" });
  assert.equal(r.estado, 201, r.texto);
  const [p] = de("POST", "messages");
  assert.deepEqual(p!.cuerpo, { channelId: CANAL, to: `+52${TEL}`, text: "Con gusto" });
  assert.ok(p!.cabeceras["idempotency-key"]);
  // El aviso de lo que mandamos no lo repite, y trae su entrega.
  await avisar("message.status_changed", m.colibly.mensaje(r.json.id, { direction: "outbound", status: "delivered", text: "Con gusto", origin: "api" }));
  const [, nuestro] = await mensajes();
  assert.deepEqual([nuestro!.texto, nuestro!.estado, nuestro!.autor], ["Con gusto", "entregado", m.config.adminUsuario]);

  m.colibly.falla = (q) => (q.metodo === "POST" && q.ruta === "messages" ? { estado: 422, clave: "window_closed" } : undefined);
  const tarde = await m.pedir("POST", `/api/chats/${CANAL}/${TEL}/mensajes`, { texto: "Hola" });
  assert.match(tarde.json.error, /24 horas/);

  // Lo que un ejecutivo manda desde su teléfono también se ve.
  m.colibly.falla = () => undefined;
  await avisar("message.sent", m.colibly.mensaje("m2", { direction: "outbound", status: "sent", text: "Le marco al rato", origin: "phone" }));
  assert.equal((await mensajes()).at(-1)!.autor, "Teléfono");
});

test("las bajas, las notas de voz y la calidad se atienden igual que con Meta", async () => {
  m.colibly.archivos.m3 = { mime: "audio/ogg", bytes: Buffer.from("OggS\0prueba") };
  await avisar("message.received", m.colibly.mensaje("m3", { type: "voice", text: "🎤 Nota de voz", media: { filename: null, status: "ready", ready: true } }));
  const voz = (await mensajes()).find((x) => x.id === "m3")!;
  assert.deepEqual([voz.tipo, voz.texto], ["audio", null]);
  assert.ok(voz.adjunto, "se guardó el archivo");
  await avisar("message.updated", m.colibly.mensaje("m3", { type: "voice", transcript: { text: "me interesa" }, media: { ready: true } }));
  assert.equal((await mensajes()).find((x) => x.id === "m3")!.transcripcion, "me interesa");

  await avisar("message.received", m.colibly.mensaje("m4", { text: "BAJA" }));
  assert.equal((await m.bd`select origen from bloqueos where telefono = ${TEL} and activo`)[0]!.origen, "respuesta");
  await avisar("contact.marketing_changed", { optedOut: true, by: "customer" }, { telefono: "5511112222", canal: null });
  assert.equal((await m.bd`select activo from bloqueos where telefono = '5511112222'`)[0]!.activo, true);

  await avisar("channel.quality_changed", { quality: "YELLOW", previousQuality: "GREEN" });
  assert.equal((await numero()).calidad, "YELLOW");
  await avisar("channel.status_changed", { status: "disconnected", reason: "Cerraron la sesión" });
  assert.deepEqual([(await numero()).estado, (await numero()).problema], ["DISCONNECTED", "Cerraron la sesión"]);
  assert.ok((await m.bd`select 1 from novedades where titulo like '%Ventas Norte%'`).length >= 2);

  // Una campaña mandada desde Colibly aparta a esa persona 30 días.
  await avisar("message.sent", m.colibly.mensaje("m5", { direction: "outbound", type: "template", status: "sent", text: "Promo", pricing: { category: "marketing" } }), { telefono: "5533334444" });
  assert.equal((await m.bd`select 1 from envios_previos where telefono = '5533334444'`).length, 1);
  assert.equal((await m.pedir("POST", `/api/numeros/${CANAL}/revisar`, {})).json.numeros[0].estado, "CONNECTED");
});

test("una plantilla de Colibly se elige, se llena y sale en los envíos", async () => {
  const poner = (d: Record<string, unknown>, clave = `c${PLANTILLA}`) => m.pedir("PUT", `/api/envios/mensajes/${clave}`, { usar: true, segmentos: ["cotizado"], familia: null, valores: {}, ...d });
  const lista = (await m.pedir("GET", "/api/envios/mensajes")).json.mensajes;
  assert.deepEqual(lista.map((x: { plantilla: string; estorba: string | null }) => [x.plantilla, Boolean(x.estorba)]), [["con_foto", true], ["seguimiento_general", true]]);
  assert.match((await poner({})).json.error, /se llena cada espacio/);
  assert.match((await poner({}, "cplt_foto")).json.error, /no las manda/);
  const valores = { "body:1": { de: "nombre" }, "body:2": { de: "equipo" }, sobra: { de: "texto", texto: "x" } };
  assert.match((await poner({ valores, segmentos: [] })).json.error, /a quién va/);
  const r = await poner({ valores });
  const t = r.json.mensajes.find((x: { clave: string }) => x.clave === `c${PLANTILLA}`);
  assert.deepEqual([t.usar, t.estorba, t.ejemplo, Object.keys(t.valores)], [true, null, "Hola Laura, ¿sigues buscando ultrasonido?", ["body:1", "body:2"]]);

  await m.pedir("PUT", `/api/numeros/${CANAL}`, { alias: "", segmentos: ["oportunidad"], esferas: [], por_dia: 50 });
  await m.bd`update numeros set reanudado_en = '2026-12-01', calidad = 'GREEN'`;
  await m.bd`insert into calculos (estado, dia, datos_hasta) values ('terminado', '2026-12-15', '2026-12-14')`;
  await m.bd`insert into listas (dia, calculo_id) values ('2026-12-15', 1)`;
  for (const [i, t2, familia] of [[1, "5512000001", "Arco en C"], [2, "5512000002", "Ultrasonido"]] as const) await m.bd`
    insert into lista_telefonos (dia, telefono, posicion, contacto_id, nombre, tipo, registro, turno) values ('2026-12-15', ${t2}, ${i}, 'c1', 'Dr. Luis Mora', 'oportunidad', ${m.bd.json({ familia, fase: "cotizado", esfera: "NORTE" })}, 1)`;
  const encendido = await m.pedir("POST", "/api/envios/encender", {});
  assert.equal(encendido.estado, 200, encendido.texto);
  for (let espera: number | null = 0; (espera = await m.cartero.paso()) !== null;) reloj = new Date(reloj.getTime() + espera);
  const p = de("POST", "messages");
  assert.deepEqual(p.map((x) => x.cuerpo), [["5512000001", "arco en C"], ["5512000002", "ultrasonido"]].map(([a, b]) => ({
    channelId: CANAL, to: `+52${a}`, template: { name: "seguimiento_general", language: "es_MX", values: { "body:1": "Luis", "body:2": b } },
  })));
  // El aviso de un envío nuestro no cuenta como campaña de otro sistema.
  const [e] = await m.bd`select mensaje from envios order by id`;
  await avisar("message.sent", m.colibly.mensaje(e!.mensaje as string, { direction: "outbound", type: "template", status: "sent", text: "Hola Luis", pricing: { category: "marketing" } }), { telefono: "5512000001" });
  assert.equal((await m.bd`select 1 from envios_previos where telefono = '5512000001'`).length, 0);
  assert.equal((await m.bd`select autor from mensajes where id = ${e!.mensaje}`)[0]!.autor, "Campaña");

  // Si en Colibly le cambian el texto, hay que volver a elegirla.
  m.colibly.plantillas[0]!.body = "Hola {{1}}, otro texto de {{2}}";
  await avisar("template.status_changed", {}, { canal: null });
  assert.equal((await m.bd`select usar_desde from plantillas_colibly where id = ${PLANTILLA}`)[0]!.usar_desde, null);
});

test("una llave revocada se avisa una vez y deja de insistir", async () => {
  m.colibly.falla = () => ({ estado: 401, clave: "invalid_api_key" });
  await avisar("template.status_changed", {}, { canal: null });
  const { colibly } = (await m.pedir("GET", "/api/numeros")).json;
  assert.match(colibly.problema, /rechazó la llave/);
  assert.equal((await m.bd`select 1 from novedades where titulo = 'Colibly rechazó la llave'`).length, 1);
  assert.match((await m.pedir("GET", "/api/envios")).json.numeros[0].impide, /rechazó la llave/);
  const antes = m.colibly.peticiones.length;
  await avisar("template.status_changed", {}, { canal: null });
  assert.equal(m.colibly.peticiones.length, antes);
  m.colibly.falla = () => undefined;
  assert.equal((await llave()).json.colibly.problema, null);
});

test("con 429 espera y repite sin mandar doble; un 502 con código de Meta es un no", async () => {
  let veces = 0;
  m.colibly.falla = (p) => (p.metodo === "POST" && p.ruta === "messages" && ++veces === 1 ? { estado: 429, clave: "rate_limited", cabeceras: { "retry-after": "0" } } : undefined);
  assert.equal((await m.pedir("POST", `/api/chats/${CANAL}/${TEL}/mensajes`, { texto: "Hola" })).estado, 201);
  const claves = de("POST", "messages").map((p) => p.cabeceras["idempotency-key"]);
  assert.equal(claves.length, 2);
  assert.equal(claves[0], claves[1]);
  m.colibly.falla = (p) => (p.ruta === "messages" ? { estado: 502, clave: "provider_error", codigo: 131049, mensaje: "x" } : undefined);
  assert.match((await m.pedir("POST", `/api/chats/${CANAL}/${TEL}/mensajes`, { texto: "Hola" })).json.error, /24 horas/);
});

test("al desconectar quita solo su aviso y conserva los mensajes", async () => {
  assert.match((await m.pedir("DELETE", "/api/numeros/colibly")).json.error, /Primero desconecta/);
  assert.equal((await m.pedir("DELETE", `/api/numeros/${CANAL}`)).json.numeros.length, 0);
  assert.deepEqual(m.colibly.webhooks.map((w) => w.id), ["wh_de_otro"]);
  assert.ok((await mensajes()).length > 3);
  assert.equal((await m.pedir("DELETE", "/api/numeros/colibly")).json.colibly, null);
});
