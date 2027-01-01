import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { montar } from "./apoyo.js";
import { imagenFalsa } from "./google-falso.js";
import { inventar } from "./limenka-falso.js";

let m: Awaited<ReturnType<typeof montar>>;
let ruta = "";
const NUMERO = "200000000000001";
const PERSONA = "5543219876";
const CHAT = `/api/chats/${NUMERO}/${PERSONA}`;
const seg = (haceMin = 0) => String(Math.floor(Date.now() / 1000) - haceMin * 60);
const llega = async (...mensajes: Record<string, unknown>[]) => {
  const a = m.meta.aviso("messages", m.meta.mensajes(...mensajes));
  assert.equal((await m.pedir("POST", ruta, a.cuerpo, { origin: "", cookie: "", "x-hub-signature-256": a.firma })).estado, 200);
  await m.ayudante.esperar();
};
const texto = (id: string, body: string, minutos = 0, from = `521${PERSONA}`) => ({ id, from, timestamp: seg(minutos), type: "text", text: { body } });
const ver = async (cola = "") => (await m.pedir("GET", CHAT + cola)).json;
const lista = async (q = "") => (await m.pedir("GET", `/api/chats${q}`)).json;
const enviados = () => m.meta.peticiones.filter((p) => p.ruta === `${NUMERO}/messages`).map((p) => p.cuerpo);

before(async () => {
  m = await montar(inventar("2026-11-01", "2026-12-28", { contactos: 20, seguimientos: 20 }));
  await m.entrar();
  const r = await m.pedir("PUT", "/api/numeros/apps", { appId: m.meta.appId, secreto: m.meta.secreto, token: m.meta.token });
  ruta = `/avisos/meta/${r.json.apps[0].ruta}`;
  await m.pedir("POST", "/api/numeros", { app: r.json.apps[0].id, waba: "100000000000001", id: NUMERO });
});
after(() => m.cerrar());
beforeEach(() => {
  m.meta.falla = () => undefined;
  m.meta.peticiones = [];
  m.google.peticiones = [];
});

test("lo que llega arma la conversación y se cuenta sin leer una sola vez", async () => {
  await llega(texto("wamid.1", "Hola, ¿qué precio tiene el ultrasonido?", 30), texto("wamid.2", "El portátil", 29));
  await llega(texto("wamid.2", "El portátil", 29));
  const l = await lista();
  assert.equal(l.total, 1);
  assert.equal(l.filas[0].sin_leer, 2);
  assert.equal(l.filas[0].texto, "El portátil");
  assert.deepEqual(l.cuentas, { todos: 1, campana: 0, sin_leer: 1, esperan: 1, interesados: 0, bajas: 0 });
  assert.equal((await lista("?texto=precio")).total, 1, "busca en toda la conversación");
  assert.equal((await lista("?texto=5543219876")).total, 1);
  assert.equal((await lista("?texto=tomografo")).total, 0);
  const n = (await m.pedir("GET", "/api/novedades")).json;
  assert.equal(n.sin_leer, 1);
  await m.pedir("PUT", `${CHAT}/leido`, { leido: true });
  const d = (await m.pedir("GET", "/api/novedades")).json;
  assert.equal(d.sin_leer, 0);
  assert.notEqual(d.sello, n.sello);
});

test("una persona contesta con texto dentro de las 24 horas", async () => {
  assert.equal((await m.pedir("POST", `${CHAT}/mensajes`, { texto: "  " })).estado, 400);
  const r = await m.pedir("POST", `${CHAT}/mensajes`, { texto: "Con gusto. ¿Para qué especialidad?" });
  assert.equal(r.estado, 201, r.texto);
  assert.deepEqual(enviados()[0], { messaging_product: "whatsapp", recipient_type: "individual", to: `52${PERSONA}`, type: "text", text: { body: "Con gusto. ¿Para qué especialidad?", preview_url: false } });
  const s = m.meta.aviso("messages", { metadata: { phone_number_id: NUMERO }, statuses: [{ id: r.json.id, status: "read", timestamp: seg(), recipient_id: `521${PERSONA}` }] });
  await m.pedir("POST", ruta, s.cuerpo, { origin: "", cookie: "", "x-hub-signature-256": s.firma });
  const ultimo = (await ver()).mensajes.at(-1);
  assert.equal(ultimo.estado, "leido");
  assert.equal(ultimo.autor, "admin@prueba.mx");
  assert.equal((await lista("?ver=esperan")).total, 0, "ya se le contestó");

  await llega(texto("wamid.viejo", "Información", 60 * 25, "5215587651122"));
  const tarde = await m.pedir("POST", `/api/chats/${NUMERO}/5587651122/mensajes`, { texto: "Hola" });
  assert.equal(tarde.estado, 409);
  assert.match(tarde.json.error, /más de 24 horas/);
  assert.equal(enviados().length, 1, "no se intenta con Meta");
  m.meta.falla = (p) => (p.ruta.endsWith("/messages") ? { estado: 400, codigo: 131026, mensaje: "undeliverable" } : undefined);
  assert.match((await m.pedir("POST", `${CHAT}/mensajes`, { texto: "Hola" })).json.error, /no se pudo entregar/);
  assert.equal((await ver()).mensajes.length, 3, "lo rechazado no se guarda como enviado");
});

test("los archivos que manda la gente se bajan y solo se abren los que son seguros", async () => {
  const voz = Buffer.from("OggS-una-nota-de-voz-inventada");
  m.meta.archivos = { "700000000000001": { mime: "audio/ogg; codecs=opus", bytes: voz }, "700000000000002": { mime: "text/html", bytes: Buffer.from("<script>alert(1)</script>") } };
  await llega(
    { id: "wamid.voz", from: `521${PERSONA}`, timestamp: seg(5), type: "audio", audio: { id: "700000000000001", mime_type: "audio/ogg; codecs=opus", voice: true } },
    { id: "wamid.doc", from: `521${PERSONA}`, timestamp: seg(4), type: "document", document: { id: "700000000000002", filename: "cotización \"2\".html", caption: "Mi cotización" } },
    { id: "wamid.no", from: `521${PERSONA}`, timestamp: seg(3), type: "image", image: { id: "700000000000009" } },
  );
  const todos = (await ver()).mensajes;
  const [audio, doc, perdida] = ["wamid.voz", "wamid.doc", "wamid.no"].map((id) => todos.find((x: { id: string }) => x.id === id));
  assert.equal(audio.peso, voz.length);
  assert.equal(doc.texto, "Mi cotización");
  assert.ok(perdida.sin_archivo, "Meta dijo que no existe: no se insiste");
  const r = await m.pedir("GET", `/api/chats/adjuntos/${audio.adjunto}`);
  assert.equal(r.cabeceras.get("content-type"), "audio/ogg");
  assert.equal(r.texto, voz.toString());
  const pedazo = await m.pedir("GET", `/api/chats/adjuntos/${audio.adjunto}`, undefined, { range: "bytes=0-3" });
  assert.equal(pedazo.estado, 206);
  assert.equal(pedazo.texto, "OggS");
  assert.equal(pedazo.cabeceras.get("content-range"), `bytes 0-3/${voz.length}`);
  assert.equal((await m.pedir("GET", `/api/chats/adjuntos/${audio.adjunto}`, undefined, { range: "bytes=900-" })).estado, 416);
  const h = await m.pedir("GET", `/api/chats/adjuntos/${doc.adjunto}`);
  assert.equal(h.cabeceras.get("content-type"), "application/octet-stream");
  assert.match(h.cabeceras.get("content-disposition")!, /^attachment; filename\*=UTF-8''cotizaci%C3%B3n%20%222%22\.html$/);
  assert.equal((await m.pedir("GET", `/api/chats/adjuntos/${audio.adjunto}`, undefined, { cookie: "" })).estado, 401);
});

test("se mandan fotos y PDF; lo demás se rechaza antes de llegar a Meta", async () => {
  const subir = (b: Buffer, nombre = "") => m.pedir("POST", `/api/chats/adjuntos?nombre=${encodeURIComponent(nombre)}`, b, { "content-type": "application/octet-stream" });
  assert.equal((await subir(Buffer.from("MZ programa"))).estado, 400);
  const pdf = (await subir(Buffer.from("%PDF-1.7 inventado"), "../ficha técnica.pdf")).json;
  assert.deepEqual([pdf.tipo, pdf.nombre], ["document", "..ficha técnica.pdf"]);
  await m.pedir("POST", `${CHAT}/mensajes`, { texto: "Le comparto la ficha", adjunto: pdf.id });
  const foto = (await subir(imagenFalsa(800, 600), "foto.jpg")).json;
  await m.pedir("POST", `${CHAT}/mensajes`, { texto: "", adjunto: foto.id });
  const [a, b] = enviados() as { document: object; image: object }[];
  assert.match(JSON.stringify(a!.document), /^{"id":"medio\d+","caption":"Le comparto la ficha","filename":"\.\.ficha técnica\.pdf"}$/);
  assert.match(JSON.stringify(b!.image), /^{"id":"medio\d+"}$/);
  assert.equal((await m.pedir("POST", `${CHAT}/mensajes`, { texto: "x".repeat(1025), adjunto: foto.id })).estado, 400);
});

test("una reacción se pinta sobre el mensaje y una respuesta lleva su cita", async () => {
  const nuestro = (await ver()).mensajes.findLast((x: { entra: boolean }) => !x.entra).id;
  const antes = (await ver()).mensajes.length;
  const reaccion = (id: string, emoji?: string) => ({ id, from: `521${PERSONA}`, timestamp: seg(), type: "reaction", reaction: { message_id: nuestro, ...(emoji ? { emoji } : {}) } });
  await llega(reaccion("wamid.r1", "👍"));
  let c = await ver();
  assert.equal(c.mensajes.length, antes);
  assert.equal(c.mensajes.find((x: { id: string }) => x.id === nuestro).reaccion, "👍");
  await llega(reaccion("wamid.r2"), { ...texto("wamid.cita", "Esta me interesa"), context: { id: nuestro } });
  c = await ver();
  assert.equal(c.mensajes.find((x: { id: string }) => x.id === nuestro).reaccion, null);
  assert.equal(c.mensajes.at(-1).cita.id, nuestro);
  const corta = await ver("?cuantos=2");
  assert.equal(corta.mensajes.length, 2);
  assert.ok(corta.hay_mas);
});

test("las etiquetas son de la persona y filtran la lista", async () => {
  const e = await m.pedir("POST", "/api/etiquetas", { nombre: "Pide visita", tono: 3 });
  assert.equal(e.estado, 201);
  assert.equal((await m.pedir("POST", "/api/etiquetas", { nombre: "pide VISITA", tono: 1 })).estado, 409);
  await m.pedir("PUT", `${CHAT}/etiquetas`, { ids: [e.json.id, 9999] });
  assert.deepEqual((await ver()).persona.etiquetas, [e.json.id]);
  assert.equal((await lista(`?etiqueta=${e.json.id}`)).total, 1);
  assert.equal((await m.pedir("GET", "/api/etiquetas")).json.etiquetas[0].personas, 1);
  await m.pedir("DELETE", `/api/etiquetas/${e.json.id}`);
  assert.deepEqual((await ver()).persona.etiquetas, []);
});

test("la IA no hace nada sola hasta que se enciende, y solo mira lo nuevo", async () => {
  await m.pedir("PUT", "/api/ia/llave", { llave: m.google.llave });
  await llega(texto("wamid.antes", "¿Aceptan tarjeta?", 1));
  assert.equal(m.google.peticiones.length, 0);

  // WhatsApp cuenta en segundos: se separa lo de las pruebas anteriores de lo que sigue.
  await m.bd`update conversaciones set entro_en = entro_en - interval '5 seconds'`;
  const ia = await m.pedir("PUT", "/api/ia/automatico", { calificar: true, transcribir: true, criterio: "prioridad: dice que compra hoy." });
  assert.ok(ia.json.calificar_desde);
  m.ayudante.despertar();
  await m.ayudante.esperar();
  assert.equal(m.google.peticiones.length, 0, "lo que llegó antes de encenderla no se cobra");

  m.meta.archivos["700000000000003"] = { mime: "audio/ogg; codecs=opus", bytes: Buffer.from("OggS otra") };
  m.google.textos = [{ texto: "Quiero comprarlo hoy mismo" }, { nivel: "prioridad", resumen: "Quiere comprar el ultrasonido hoy.", equipo: "Ultrasonido portátil", siguiente: "Llamarle hoy." }];
  await llega({ id: "wamid.voz2", from: `521${PERSONA}`, timestamp: seg(), type: "audio", audio: { id: "700000000000003", mime_type: "audio/ogg; codecs=opus" } });
  const [voz, nivel] = m.google.peticiones as { input: unknown; system_instruction: string }[];
  assert.deepEqual((voz!.input as object[])[1], { type: "audio", data: Buffer.from("OggS otra").toString("base64"), mime_type: "audio/ogg" });
  assert.match(nivel!.input as string, /manda una nota de voz\) Quiero comprarlo hoy mismo/);
  assert.match(nivel!.system_instruction, /prioridad: dice que compra hoy/);
  const c = await ver();
  assert.equal(c.mensajes.at(-1).transcripcion, "Quiero comprarlo hoy mismo");
  assert.equal(c.persona.calificacion.nivel, "prioridad");
  assert.equal(c.persona.calificacion.vieja, false);
  assert.equal((await lista("?ver=interesados")).total, 1);
  const nueva = (await m.pedir("GET", "/api/novedades/lista")).json.novedades[0];
  assert.equal(nueva.titulo, "Nombre de WhatsApp: prioridad alta");
  assert.equal(nueva.ruta, `/chats/${NUMERO}/${PERSONA}`);

  m.google.peticiones = [];
  m.ayudante.despertar();
  await m.ayudante.esperar();
  assert.equal(m.google.peticiones.length, 0, "no se paga dos veces por lo mismo");
  assert.equal((await m.bd`select count(*)::int as n from consumos_ia where uso in ('calificar', 'transcribir') and usuario = 'Automático'`)[0]!.n, 2);

  // Quien pide la baja ya no se califica.
  await llega(texto("wamid.baja", "BAJA", 0, "5215587651133"));
  assert.equal(m.google.peticiones.length, 0);
  await m.pedir("PUT", "/api/ia/automatico", { calificar: false, transcribir: false, criterio: "" });
});

test("el borrador de la IA no se manda y avisa de un precio que no existe", async () => {
  await m.pedir("POST", "/api/empresas", { nombre: "Clínica Norte", color: "#0b5d73", logo: null });
  const equipo = { nombre: "Ultrasonido portátil", familia: null, sku: "", moneda: "MXN", precio: 189_900, promo_precio: null, promo_texto: "", promo_hasta: null, se_puede_decir: "", no_decir: "", fotos: [], activo: true };
  const alta = await m.pedir("POST", "/api/equipos", equipo);
  assert.equal(alta.estado, 201, alta.texto);
  m.google.textos = [{ respuesta: "Cuesta $189,900 MXN, o $150,000 MXN de contado. ¿Se lo aparto?", por_revisar: "Confirma si hay existencias." }];
  const r = await m.pedir("POST", `${CHAT}/sugerir`);
  assert.equal(r.estado, 200, r.texto);
  assert.deepEqual(r.json.avisos, ["$150,000 no es el precio de ningún equipo guardado.", "Confirma si hay existencias."]);
  assert.equal(enviados().length, 0);
});

test("al llegar al tope del mes la IA se detiene y lo avisa una vez", async () => {
  await m.pedir("PUT", "/api/ia/tope", { tope: 0.02 });
  m.google.textos = [{ nivel: "frio", resumen: "Saludó.", equipo: "", siguiente: "" }];
  const r = await m.pedir("POST", `${CHAT}/calificar`);
  assert.match(r.json.error ?? "", /tope de 0.02/);
  await m.pedir("PUT", "/api/ia/tope", { tope: 0.12 });
  while ((await m.pedir("POST", `${CHAT}/calificar`)).estado === 200) m.google.textos = [{ nivel: "frio", resumen: "Saludó.", equipo: "", siguiente: "" }];
  const topes = (await m.pedir("GET", "/api/novedades/lista")).json.novedades.filter((n: { titulo: string }) => n.titulo === "Se alcanzó el tope de la IA");
  assert.equal(topes.length, 1);
});

test("cada quien guarda su apariencia y sus avisos vistos; solo lectura no contesta ni exporta", async () => {
  assert.equal((await m.pedir("PUT", "/api/preferencias", { tema: "azul" })).estado, 400);
  await m.pedir("PUT", "/api/preferencias", { tema: "oscuro", acento: 300 });
  assert.deepEqual((await m.pedir("GET", "/api/sesion")).json.apariencia, { tema: "oscuro", acento: 300 });
  const { novedades } = (await m.pedir("GET", "/api/novedades/lista")).json;
  await m.pedir("PUT", "/api/novedades/vistas", { hasta: novedades[0].id });
  assert.equal((await m.pedir("GET", "/api/novedades")).json.novedades, 0);

  const csv = await m.pedir("GET", "/api/chats/exportar?texto=5543219876");
  assert.match(csv.texto, /^Nombre,Teléfono,Número/);
  assert.match(csv.texto, /\r\nNombre de WhatsApp,5543219876,Equipos Norte/);

  await m.pedir("POST", "/api/usuarios", { usuario: "ana", clave: "una-clave-larga", nombre: "Ana", permiso: "lectura" });
  await m.entrar("ana", "una-clave-larga");
  assert.equal((await m.pedir("GET", "/api/sesion")).json.apariencia, null);
  assert.ok((await m.pedir("GET", "/api/novedades")).json.novedades > 0);
  assert.equal((await m.pedir("PUT", "/api/preferencias", { tema: "claro" })).estado, 200);
  assert.equal((await m.pedir("PUT", "/api/novedades/vistas", { hasta: 1 })).estado, 200);
  assert.equal((await lista()).total > 0, true);
  for (const [metodo, r] of [["POST", `${CHAT}/mensajes`], ["PUT", `${CHAT}/leido`], ["POST", `${CHAT}/calificar`], ["POST", "/api/etiquetas"]] as const) assert.equal((await m.pedir(metodo, r, { texto: "x" })).estado, 403, r);
  for (const r of ["/api/chats/exportar", "/api/seleccion/telefonos/fila?formato=csv"]) assert.equal((await m.pedir("GET", r)).estado, 403, r);
  await m.entrar();
});

test("el inicio dice qué falta y cuenta los mensajes por día", async () => {
  const i = (await m.pedir("GET", "/api/inicio")).json;
  assert.deepEqual([i.numeros, i.equipos, i.ia, i.plantillas, i.revisados, i.dias.length], [1, 1, true, 0, 0, 14]);
  const n = (await m.bd`select count(*) filter (where entra)::int as a, count(*) filter (where not entra)::int as b from mensajes`)[0]!;
  const suma = (k: string) => i.dias.reduce((a: number, d: Record<string, number>) => a + d[k]!, 0);
  assert.deepEqual([suma("llegaron"), suma("contestados")], [n.a, n.b]);
});

test("una celda del CSV nunca queda como fórmula", async () => {
  await llega({ ...texto("wamid.f", "hola", 0, "5215587651155") });
  await m.bd`update conversaciones set nombre = '=HYPERLINK("x")' where telefono = '5587651155'`;
  assert.match((await m.pedir("GET", "/api/chats/exportar?texto=5587651155")).texto, /"'=HYPERLINK\(""x""\)"/);
});
