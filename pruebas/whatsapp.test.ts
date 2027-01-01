import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { montar } from "./apoyo.js";
import { inventar } from "./limenka-falso.js";

let m: Awaited<ReturnType<typeof montar>>;
let ruta = "";
const NUMERO = "200000000000001";
const CUENTA = "100000000000001";
const seg = (haceMin = 0) => String(Math.floor(Date.now() / 1000) - haceMin * 60);
const conectarApp = () => m.pedir("PUT", "/api/numeros/apps", { appId: m.meta.appId, secreto: m.meta.secreto, token: m.meta.token });
const avisar = async (field: string, value: Record<string, unknown>, o: { secreto?: string; ruta?: string } = {}) => {
  const a = m.meta.aviso(field, value, CUENTA, o.secreto);
  const r = await m.pedir("POST", o.ruta ?? ruta, a.cuerpo, { origin: "", cookie: "", "x-hub-signature-256": a.firma });
  await m.vigilante.esperar();
  return r.estado;
};
const texto = (id: string, from: string, body: string, minutos = 0) => ({ id, from, timestamp: seg(minutos), type: "text", text: { body } });
const bloqueo = async (t: string) => (await m.bd`select activo, origen, detalle, nota from bloqueos where telefono = ${t}`)[0];

before(async () => {
  m = await montar(inventar("2026-11-01", "2026-12-28", { contactos: 20, seguimientos: 20 }));
  await m.entrar();
});
after(() => m.cerrar());
beforeEach(() => {
  m.meta.falla = () => undefined;
  m.meta.peticiones = [];
});

test("la App se comprueba con Meta y sus claves no se devuelven", async () => {
  const mandar = (d: Record<string, string>) => m.pedir("PUT", "/api/numeros/apps", { appId: m.meta.appId, secreto: m.meta.secreto, token: m.meta.token, ...d });
  const mal = await mandar({ secreto: "x".repeat(32) });
  assert.equal(mal.estado, 422);
  assert.match(mal.json.error, /clave secreta/);
  assert.match((await mandar({ token: "EAA".padEnd(40, "z") })).json.error, /token no es válido/);
  m.meta.permisos = ["whatsapp_business_messaging"];
  assert.match((await mandar({})).json.error, /falta permiso: whatsapp_business_management/);
  m.meta.permisos = ["whatsapp_business_management", "whatsapp_business_messaging"];
  assert.equal((await m.bd`select 1 from meta_apps`).length, 0, "nada se guarda hasta que todo coincide");

  const r = await conectarApp();
  assert.equal(r.estado, 200, r.texto);
  const [a] = r.json.apps;
  assert.equal(a.nombre, "App de prueba");
  assert.equal(a.vence_en, null);
  assert.ok(!r.texto.includes(m.meta.token) && !r.texto.includes(m.meta.secreto));
  const [g] = await m.bd`select token_cifrado, secreto_cifrado from meta_apps`;
  assert.ok(!g!.token_cifrado.includes(m.meta.token) && !g!.secreto_cifrado.includes(m.meta.secreto));
  ruta = `/avisos/meta/${a.ruta}`;
  // Guardar otra vez cambia las claves y conserva la dirección que ya está en Meta.
  assert.equal((await conectarApp()).json.apps[0].ruta, a.ruta);
  assert.ok(m.meta.peticiones.every((p) => !p.consulta.has("access_token")), "ningún token viaja en la dirección");
});

test("Meta comprueba la dirección con la palabra clave", async () => {
  const { verificacion } = (await m.pedir("GET", "/api/numeros")).json.apps[0];
  const pedir = (clave: string, r = ruta) => m.pedir("GET", `${r}?hub.mode=subscribe&hub.challenge=12345&hub.verify_token=${clave}`, undefined, { cookie: "" });
  assert.equal((await pedir("otra")).estado, 403);
  assert.equal((await pedir(verificacion, "/avisos/meta/inventada")).estado, 403);
  const r = await pedir(verificacion);
  assert.equal(r.estado, 200);
  assert.equal(r.texto, "12345");
  assert.ok((await m.pedir("GET", "/api/numeros")).json.apps[0].verificada_en);
});

test("busca los números y los conecta sin quitar a las otras apps", async () => {
  const r = (await m.pedir("GET", "/api/numeros/apps/1/disponibles")).json;
  assert.deepEqual(r.cuentas.map((c: { nombre: string; otrasApps: string[]; suscrita: boolean }) => [c.nombre, c.otrasApps, c.suscrita]), [["Clínica Norte", ["La otra app"], false], ["Clínica Sur", [], false]]);
  m.meta.alcance = [];
  assert.deepEqual((await m.pedir("GET", "/api/numeros/apps/1/disponibles")).json, { cuentas: [], fallas: [] });
  assert.equal((await m.pedir("GET", `/api/numeros/apps/1/disponibles?waba=${CUENTA}`)).json.cuentas.length, 1);
  assert.equal((await m.pedir("GET", "/api/numeros/apps/1/disponibles?waba=999999999")).estado, 422);

  assert.equal((await m.pedir("POST", "/api/numeros", { app: 1, waba: CUENTA, id: "200000000000002" })).estado, 404, "ese número es de otra cuenta");
  const c = await m.pedir("POST", "/api/numeros", { app: 1, waba: CUENTA, id: NUMERO });
  assert.equal(c.estado, 201, c.texto);
  const [n] = c.json.numeros;
  assert.deepEqual([n.calidad, n.limite, n.estado, n.waba], ["GREEN", "TIER_2K", "CONNECTED", "Clínica Norte"]);
  assert.deepEqual([...m.meta.cuentas[CUENTA]!.apps], ["800000000000009", m.meta.appId]);
  const e = await m.pedir("PUT", `/api/numeros/${NUMERO}`, { alias: "Recepción", segmentos: ["cliente", "cliente"] });
  assert.deepEqual([e.json.numeros[0].alias, e.json.numeros[0].segmentos], ["Recepción", ["cliente"]]);
});

test("un número nuevo se activa con su PIN", async () => {
  assert.equal((await m.pedir("POST", "/api/numeros", { app: 1, waba: "100000000000002", id: "200000000000002" })).json.numeros[1].estado, "PENDING");
  assert.equal((await m.pedir("POST", "/api/numeros/200000000000002/activar", { pin: "12" })).estado, 400);
  assert.equal((await m.pedir("POST", "/api/numeros/200000000000002/activar", { pin: "123456" })).json.numeros[1].estado, "CONNECTED");
});

test("los mensajes se guardan una vez y solo con la firma de Meta", async () => {
  const v = m.meta.mensajes(texto("wamid.1", "5215543219876", "Hola, ¿qué precio tiene?"));
  assert.equal(await avisar("messages", v, { secreto: "otro-secreto" }), 403);
  assert.equal(await avisar("messages", v, { ruta: "/avisos/meta/inventada" }), 403);
  assert.equal((await m.pedir("POST", ruta, JSON.stringify({ entry: [] }), { cookie: "" })).estado, 403, "sin firma");
  assert.equal((await m.bd`select 1 from mensajes`).length, 0);
  for (let i = 0; i < 3; i++) assert.equal(await avisar("messages", v), 200);
  const filas = await m.bd`select telefono, nombre, texto, entra, baja from mensajes`;
  assert.deepEqual([...filas], [{ telefono: "5543219876", nombre: "Nombre de WhatsApp", texto: "Hola, ¿qué precio tiene?", entra: true, baja: false }]);
  assert.equal(await bloqueo("5543219876"), undefined);

  // Lo de un número que no está conectado aquí se ignora; una parte rara no tira las demás.
  assert.equal(await avisar("messages", { ...v, metadata: { phone_number_id: "999" }, messages: [texto("wamid.x", "5215543219876", "ajeno")] }), 200);
  assert.equal(await avisar("messages", { ...v, messages: [{ sin: "forma" }, { id: "wamid.2", from: "5215543219876", timestamp: seg(), type: "image", image: { caption: "mi equipo" } }, { id: "wamid.3", from: "14155550000", timestamp: seg(), type: "audio" }] }), 200);
  assert.equal(await avisar("campo_nuevo", { lo: "que sea" }), 200);
  assert.deepEqual((await m.bd`select id, telefono, tipo, texto from mensajes where id <> 'wamid.1' order by id`).map((f) => Object.values(f)), [["wamid.2", "5543219876", "image", "mi equipo"], ["wamid.3", "14155550000", "audio", null]]);
});

test("quien pide la baja queda bloqueado en todos los números y sale de la lista", async () => {
  await m.conectarToken();
  assert.equal((await m.pedir("POST", "/api/descargas", { desde: "2026-11-01", hasta: "2026-12-28", notasDesde: "2026-11-01" })).estado, 201);
  await m.motor.esperar();
  await m.calculadora.pedir();
  await m.calculadora.esperar();
  const [hoy] = await m.bd`select dia::text from listas`;
  const [uno, dos] = await m.bd`select clave from telefonos where telefono is not null and motivo is distinct from 'no_contactar' order by clave limit 2`;
  await m.bd`insert into lista_telefonos (dia, telefono, posicion, contacto_id, tipo, registro, turno) values (${hoy!.dia}, ${uno!.clave}, 999, 'c', 'lead', '{}', 1) on conflict do nothing`;
  assert.equal(await avisar("messages", m.meta.mensajes(
    texto("wamid.b1", `521${uno!.clave}`, "Ya no me manden mensajes"),
    { id: "wamid.b2", from: `52${dos!.clave}`, timestamp: seg(), type: "button", button: { text: "No recibir más", payload: "BAJA" } },
  )), 200);
  for (const [t, nota] of [[uno!.clave, "Ya no me manden mensajes"], [dos!.clave, "No recibir más"]]) {
    assert.deepEqual(await bloqueo(t), { activo: true, origen: "respuesta", detalle: "Pidió la baja al contestarle a Recepción", nota });
    assert.equal((await m.bd`select motivo from telefonos where clave = ${t}`)[0]!.motivo, "no_contactar");
  }
  assert.equal((await m.bd`select 1 from lista_telefonos where telefono = ${uno!.clave}`).length, 0);
  assert.equal((await m.pedir("GET", "/api/respuestas?solo=bajas")).json.total, 2);

  // Si una persona lo libera, el aviso repetido de Meta no lo vuelve a bloquear.
  await m.pedir("PUT", `/api/seleccion/bloqueo/${uno!.clave}`, { activo: false });
  await avisar("messages", m.meta.mensajes(texto("wamid.b1", `521${uno!.clave}`, "Ya no me manden mensajes")));
  assert.equal((await bloqueo(uno!.clave))!.activo, false);

  await avisar("user_preferences", { metadata: { phone_number_id: NUMERO }, user_preferences: [{ wa_id: "5215587650021", category: "marketing_messages", value: "stop", timestamp: 1 }, { wa_id: "5215587650022", category: "marketing_messages", value: "resume", timestamp: 1 }] });
  assert.match((await bloqueo("5587650021"))!.detalle, /no recibir publicidad/);
  assert.equal(await bloqueo("5587650022"), undefined);
});

test("la prueba solo contesta a quien escribió, y los avisos llevan su entrega", async () => {
  const mandar = (telefono: string) => m.pedir("POST", `/api/numeros/${NUMERO}/prueba`, { telefono });
  assert.equal((await mandar("5599998888")).estado, 409);
  assert.equal((await mandar("123456789")).estado, 400);
  const r = await mandar("55 4321 9876");
  assert.equal(r.estado, 200, r.texto);
  const envios = m.meta.peticiones.filter((p) => p.ruta.endsWith("/messages"));
  assert.equal(envios.length, 1);
  assert.equal(envios[0]!.cuerpo.to, "525543219876");
  const [s] = await m.bd`select id from mensajes where not entra`;
  const estado = (status: string, x = {}) => avisar("messages", { metadata: { phone_number_id: NUMERO }, statuses: [{ id: s!.id, status, timestamp: seg(), recipient_id: "5215543219876", ...x }] });
  await estado("read");
  await estado("delivered");
  const leer = async () => (await m.bd`select estado, error, entregado_en is not null as entregado, leido_en is not null as leido from mensajes where id = ${s!.id}`)[0];
  assert.deepEqual(await leer(), { estado: "leido", error: null, entregado: true, leido: true }, "los avisos pueden llegar en desorden");
  await estado("failed", { errors: [{ code: 131049, title: "x", error_data: { details: "No entregado" } }] });
  assert.deepEqual([(await leer())!.estado, (await leer())!.error], ["fallido", "No entregado"]);
  assert.equal((await m.pedir("GET", `/api/numeros/${NUMERO}/prueba`)).json.enviados[0].estado, "fallido");

  m.meta.falla = (p) => (p.ruta.endsWith("/messages") ? { estado: 400, codigo: 131031, mensaje: "Account locked" } : undefined);
  assert.match((await mandar("5543219876")).json.error, /bloqueada o restringida/);
  m.meta.falla = (p) => (p.ruta.endsWith("/messages") ? { estado: 500, codigo: 2, mensaje: "x" } : undefined);
  m.meta.peticiones = [];
  assert.equal((await mandar("5543219876")).estado, 502);
  assert.equal(m.meta.peticiones.length, 1, "un envío que falla no se repite solo");
});

test("las campañas de otro sistema por el mismo número cuentan para la espera de 30 días", async () => {
  const ts = Math.floor(Date.parse("2026-12-20T18:00:00Z") / 1000);
  await avisar("messages", { metadata: { phone_number_id: NUMERO }, statuses: [
    { id: "wamid.ajeno", status: "delivered", timestamp: String(ts), recipient_id: "5215510004003", pricing: { category: "marketing" } },
    { id: "wamid.ajeno2", status: "delivered", timestamp: String(ts), recipient_id: "5215510004004", pricing: { category: "service" } },
  ] });
  assert.deepEqual([...(await m.bd`select telefono, dia::text from envios_previos`)], [{ telefono: "5510004003", dia: "2026-12-20" }]);
});

test("importa bajas y envíos sin pisar lo decidido aquí", async () => {
  const importar = (t: string) => m.pedir("POST", "/api/bajas/importar", t, { "content-type": "text/csv" });
  assert.equal((await importar("nombre\nAna")).estado, 400);
  assert.equal((await importar("telefono,tipo\n123,baja")).estado, 400);
  const [libre] = await m.bd`select telefono from bloqueos where not activo`;
  const r = await importar(`\uFEFFTeléfono;Tipo;Fecha\r\n5215511110042;baja;\n"5511110043";bloqueado;\n${libre!.telefono};baja;\n5510004003;envio;2026-12-01\n5510004005;envio;2026-12-24\n5510004006;envio;2999-01-01\nnada;baja;\n`);
  assert.equal(r.estado, 200, r.texto);
  assert.deepEqual(r.json, { bajas: 3, envios: 2, omitidos: 2 });
  await m.calculadora.esperar();
  assert.deepEqual([(await bloqueo("5511110042"))!.detalle, (await bloqueo("5511110043"))!.detalle], ["Pidió la baja en WAB", "Estaba bloqueado en WAB"]);
  assert.equal((await bloqueo(libre!.telefono))!.activo, false, "quien una persona liberó sigue libre");
  assert.deepEqual((await m.bd`select telefono, dia::text from envios_previos order by 1`).map((f) => f.dia), ["2026-12-20", "2026-12-24"], "gana el envío más reciente");
  const lista = (await m.pedir("GET", "/api/bajas?origen=importado")).json;
  assert.equal(lista.total, 2);
  assert.equal(lista.previos.total, 2);
  // Un archivo grande entra; el límite general es para lo demás.
  assert.equal((await importar(`telefono,tipo,fecha\n${Array.from({ length: 20_000 }, (_, i) => `55${33_412_000 + i},envio,2026-12-01`).join("\n")}`)).json.envios, 20_000);
  await m.calculadora.esperar();
});

test("las respuestas se ven por persona, con su conversación", async () => {
  const r = (await m.pedir("GET", "/api/respuestas")).json;
  assert.equal(r.total, r.filas.length);
  const f = r.filas.find((x: { telefono: string }) => x.telefono === "5543219876");
  assert.equal(f.numero, "Recepción");
  assert.equal((await m.pedir("GET", "/api/respuestas?texto=precio")).json.total, 1);
  assert.equal((await m.pedir("GET", "/api/respuestas?texto=5543219876")).json.total, 1);
  const c = (await m.pedir("GET", `/api/respuestas/${NUMERO}/5543219876`)).json.mensajes;
  assert.deepEqual(c.map((x: { entra: boolean }) => x.entra), [true, true, false]);
});

test("un cambio de calidad se lee de inmediato y un token revocado avisa", async () => {
  m.meta.cuentas[CUENTA]!.numeros[NUMERO]!.quality_rating = "RED";
  await avisar("phone_number_quality_update", { display_phone_number: "x", event: "FLAGGED" });
  assert.equal((await m.pedir("GET", "/api/numeros")).json.numeros[0].calidad, "RED");
  m.meta.falla = (p) => (p.ruta === NUMERO ? { estado: 401, codigo: 190, mensaje: "revoked" } : undefined);
  await avisar("account_update", { event: "x" });
  assert.match((await m.pedir("GET", "/api/numeros")).json.apps[0].problema, /rechazó el token/);
  m.meta.falla = () => undefined;
  assert.equal((await conectarApp()).json.apps[0].problema, null);
});

test("desconectar quita solo a nuestra app y conserva lo recibido", async () => {
  assert.equal((await m.pedir("DELETE", "/api/numeros/apps/1")).estado, 409);
  const antes = (await m.bd`select count(*)::int as n from mensajes`)[0]!.n;
  const r = await m.pedir("DELETE", `/api/numeros/${NUMERO}`);
  assert.equal(r.json.numeros.length, 1);
  assert.deepEqual([...m.meta.cuentas[CUENTA]!.apps], ["800000000000009"]);
  assert.equal(await avisar("messages", m.meta.mensajes(texto("wamid.tarde", "5215543219876", "¿hola?"))), 200);
  assert.equal((await m.bd`select count(*)::int as n from mensajes`)[0]!.n, antes, "lo que llega después ya no se guarda");
  assert.equal((await m.pedir("POST", "/api/numeros", { app: 1, waba: CUENTA, id: NUMERO })).json.numeros.length, 2, "se puede volver a conectar");
});
