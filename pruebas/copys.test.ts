import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { type Equipo, montos, revisar } from "../servidor/copys/revisar.js";
import { medir } from "../servidor/imagenes.js";
import { ahoraEnMexico, sumarDias } from "../servidor/tiempo.js";
import { montar } from "./apoyo.js";
import { imagenFalsa } from "./google-falso.js";
import { inventar } from "./limenka-falso.js";

const HOY = "2027-01-10";
const EQUIPO: Equipo = {
  nombre: "ultrasonido portátil X100", familia: "Ultrasonido", moneda: "MXN", precio: 200_000, promo_precio: 180_000, promo_texto: "Incluye carro de regalo", promo_hasta: "2027-01-31",
  se_puede_decir: "Pesa 4 kilos. Dos transductores. Garantía de 2 años. Enganche de $20,000.", no_decir: "", activo: true,
};
const BUENO = "Hola, {{nombre}}:\n\nEl ultrasonido portátil X100 está en $180,000 MXN y pesa 4 kilos, así que puede llevarlo entre consultorios.\n\n¿Qué estudios hace más seguido?";
const graves = (cuerpo: string, e: Partial<Equipo> = {}, botones = ["Precio del ultrasonido"]) => revisar({ cuerpo, botones }, { ...EQUIPO, ...e }, HOY).filter((h) => h.grave).map((h) => h.texto);

test("encuentra las cantidades como las escribe la gente", () => {
  for (const [t, n] of [["$189,900 MXN", [189_900]], ["en 189 mil pesos", [189_000]], ["$ 189 mil", [189_000]], ["189,900", [189_900]], ["9,500 USD", [9500]], ["$1,250.50.", [1250.5]], ["cuesta $189.900", [189_900]], ["12 meses, 4 kilos, modelo 50, 24/7", []], ["de $200,000 a $180,000.", [200_000, 180_000]]] as const) assert.deepEqual(montos(t), n, t);
});

test("un mensaje solo dice precios, promociones y promesas que existen", () => {
  assert.deepEqual(graves(BUENO), []);
  assert.deepEqual(graves(`${BUENO}\n\nCon enganche de $20,000 y garantía.`), []);
  assert.match(graves(BUENO.replace("180,000", "150,000"))[0]!, /150,000 no es un precio/);
  assert.match(graves(BUENO, { precio: null, promo_precio: null, promo_hasta: null, promo_texto: null })[0]!, /no tiene precio guardado/);
  assert.match(graves(BUENO, { promo_hasta: "2027-01-09" })[0]!, /promoción que venció/);
  assert.match(graves(BUENO, { moneda: "USD" }).join(), /en dólares/);
  const con = (x: string) => graves(BUENO.replace("¿Qué estudios", `${x} ¿Qué estudios`));
  assert.deepEqual(con("Es un 10 % menos."), []);
  assert.match(con("Con 30% de descuento.")[0]!, /30 %/);
  assert.deepEqual(con("Incluye el carro de regalo."), []);
  assert.match(con("Envío a todo México.")[0]!, /envío o entrega/);
  assert.match(con("El envío va incluido.")[0]!, /envío o entrega/);
  assert.deepEqual(con("¿Le envío la ficha, o se la envío mañana?"), []);
  assert.match(con("Quedan pocas piezas.")[0]!, /pocas piezas/);
  assert.match(graves(BUENO.replace("180,000", "200,000").replace("El ", "En promoción: el "), { promo_precio: null, promo_texto: null, promo_hasta: null })[0]!, /no tiene/);
  assert.match(graves(BUENO, { activo: false })[0]!, /desactivado/);
});

test("respeta lo que Meta rechaza", () => {
  for (const [t, motivo] of [
    [`{{nombre}}, ${BUENO.slice(18)}`, /empiece o termine/], [BUENO.replace("{{nombre}}", "{{equipo}}"), /Solo se puede usar/], [BUENO.replace("{{nombre}}", "{nombre}"), /Solo se puede usar/],
    [`${BUENO} {{nombre}} ok`, /una sola vez/], ["Hola", /corto/], [BUENO.replace("\n\n", "\n\n\n"), /renglón vacío/], [`${BUENO} www.ejemplo.mx`, /liga/], [`${BUENO} 55 1234 5678`, /teléfono/], [BUENO.padEnd(1100, "x"), /1024/],
  ] as const) assert.match(graves(t).join(" "), motivo);
  assert.match(graves(BUENO, {}, []).join(), /uno a tres/);
  assert.match(graves(BUENO, {}, ["Precio", "precio"]).join(), /iguales/);
  assert.match(graves(BUENO, {}, ["Precio 💰"]).join(), /emojis/);
  assert.match(graves(BUENO, {}, ["x".repeat(26)]).join(), /25/);
  assert.deepEqual(revisar({ cuerpo: BUENO.replace("El ultrasonido portátil X100", "El equipo"), botones: ["Sí"] }, EQUIPO, HOY).map((h) => h.grave), [false, false]);
});

test("lee las medidas de una imagen sin abrirla", () => {
  assert.deepEqual(medir(imagenFalsa(1080, 1080)), { mime: "image/jpeg", ancho: 1080, alto: 1080 });
  assert.deepEqual(medir(imagenFalsa(1200, 628, "png")), { mime: "image/png", ancho: 1200, alto: 628 });
  for (const malo of ["", "GIF89a", "<svg xmlns='http://www.w3.org/2000/svg'/>", "\xff\xd8\xff"]) assert.equal(medir(Buffer.from(malo, "latin1")), null);
});

let m: Awaited<ReturnType<typeof montar>>;
const NUMERO = "200000000000001";
const CUENTA = "100000000000001";
const propuesta = (enfoque: string, cuerpo = BUENO) => ({ enfoque, cuerpo, botones: ["Precio del ultrasonido", "Otros equipos"] });
const TRES = { mensajes: [propuesta("precio"), propuesta("uso", BUENO.replace("Hola", "Buen día")), propuesta("pregunta", BUENO.replace("Hola", "Qué tal"))] };
const ver = async (id: number) => (await m.pedir("GET", `/api/copys/${id}`)).json.copy;
const generar = async () => (await m.pedir("POST", "/api/copys/generar", { empresa: 1, equipo: 1, segmento: "cotizado", indicaciones: "" })).json.ids as number[];

before(async () => {
  m = await montar(inventar("2026-12-01", "2026-12-02", { contactos: 1, seguimientos: 1 }));
  await m.entrar();
});
after(() => m.cerrar());
beforeEach(() => {
  m.google.peticiones = [];
  m.google.textos = [];
  m.meta.peticiones = [];
});

test("el catálogo guarda empresas, equipos y fotos", async () => {
  const subir = (b: Buffer, tipo = "image/jpeg") => m.pedir("POST", "/api/imagenes", new Uint8Array(b), { "content-type": tipo });
  const foto = await subir(imagenFalsa(1200, 900));
  assert.equal(foto.estado, 201, foto.texto);
  assert.equal((await subir(imagenFalsa(1200, 900))).json.id, foto.json.id, "la misma imagen se guarda una vez");
  assert.equal((await subir(Buffer.from("<svg/>"))).estado, 400);
  assert.equal((await subir(imagenFalsa(9000, 10))).estado, 400);
  assert.equal((await subir(Buffer.alloc(8 * 1024 * 1024 + 1))).estado, 413);
  const vista = await m.pedir("GET", `/api/imagenes/${foto.json.id}`);
  assert.equal(vista.cabeceras.get("content-type"), "image/jpeg");
  assert.match(vista.cabeceras.get("cache-control")!, /immutable/);
  assert.equal((await m.pedir("GET", `/api/imagenes/${foto.json.id}`, undefined, { cookie: "" })).estado, 401);

  assert.equal((await m.pedir("POST", "/api/empresas", { nombre: "Clínica Norte", color: "#0B5D73", logo: null })).estado, 201);
  assert.equal((await m.pedir("POST", "/api/empresas", { nombre: "Clínica Norte", color: "#000000", logo: null })).estado, 409);
  const { activo: _a, ...datos } = EQUIPO;
  const equipo = (d: object) => m.pedir("POST", "/api/equipos", { ...datos, sku: "", fotos: [foto.json.id], activo: true, promo_hasta: sumarDias(ahoraEnMexico().dia, 20), ...d });
  assert.match((await equipo({ promo_hasta: null })).json.error, /hasta qué día/);
  assert.match((await equipo({ promo_precio: 250_000 })).json.error, /menor/);
  assert.equal((await equipo({ familia: "Camas" })).estado, 400);
  const r = await equipo({});
  assert.equal(r.estado, 201, r.texto);
  assert.deepEqual([r.json.equipos[0].precio, r.json.equipos[0].promo_precio, r.json.equipos[0].fotos], [200_000, 180_000, [foto.json.id]]);
});

test("la llave de Google se comprueba, se guarda cifrada y no se devuelve", async () => {
  assert.match((await m.pedir("POST", "/api/copys/generar", { empresa: 1, equipo: 1, segmento: "lead", indicaciones: "" })).json.error, /Falta la llave/);
  assert.equal((await m.pedir("PUT", "/api/ia/llave", { llave: "llave-equivocada-0123456789" })).estado, 422);
  const r = await m.pedir("PUT", "/api/ia/llave", { llave: m.google.llave });
  assert.equal(r.json.activa, true);
  assert.ok(!r.texto.includes(m.google.llave));
  assert.ok(!(await m.bd`select llave_cifrada from ajustes_ia`)[0]!.llave_cifrada.includes(m.google.llave));
});

test("la IA propone tres, corrige lo grave y otra lectura los revisa", async () => {
  m.google.textos = [
    { mensajes: [propuesta("precio", BUENO.replace("180,000", "99,000")), ...TRES.mensajes.slice(1)] },
    { mensajes: [propuesta("precio")] },
    { revisiones: [{ mensaje: 2, hallazgos: [{ grave: true, texto: "«pesa 4 kilos» no está en los datos." }] }, { mensaje: 1, hallazgos: [] }] },
  ];
  const ids = await generar();
  assert.equal(ids.length, 3);
  assert.equal(m.google.peticiones.length, 3);
  assert.match(String(m.google.peticiones[1]!.input), /99,000 no es un precio/);
  assert.ok(m.google.peticiones.every((p) => p.store === false));
  const [precio, uso, pregunta] = await Promise.all(ids.map(ver));
  assert.match(precio.cuerpo, /180,000/);
  assert.deepEqual([precio.hallazgos, precio.revision.hallazgos], [[], []]);
  assert.equal(uso.revision.hallazgos.length, 1);
  assert.equal(pregunta.revision, null, "si la IA se salta uno, no se da por revisado");
  // 3 solicitudes de 1,000 de entrada y 2,000 de salida (contando lo que piensa).
  assert.equal((await m.pedir("GET", "/api/ia")).json.gastado.toFixed(4), "0.0495");
});

test("una promoción vencida no llega a la IA y el tope del mes la detiene", async () => {
  const ayer = sumarDias(ahoraEnMexico().dia, -1);
  const vigente = (await m.bd`select promo_hasta from equipos`)[0]!.promo_hasta;
  await m.bd`update equipos set promo_hasta = ${ayer}`;
  m.google.textos = [TRES, TRES];
  const [id] = await generar();
  assert.ok(!String(m.google.peticiones[0]!.input).includes("180,000"));
  assert.match((await ver(id!)).hallazgos[0].texto, /venció/);
  await m.bd`update equipos set promo_hasta = ${vigente}`;
  assert.deepEqual((await ver(id!)).hallazgos, [], "al corregir el equipo el aviso se quita solo");

  await m.pedir("PUT", "/api/ia/tope", { tope: 0.01 });
  m.google.peticiones = [];
  assert.match((await m.pedir("POST", `/api/copys/${id}/revisar`, {})).json.error, /tope/);
  assert.equal(m.google.peticiones.length, 0);
  await m.pedir("PUT", "/api/ia/tope", { tope: 20 });
  m.google.falla = [{ estado: 503, code: "overloaded", message: "x" }, { estado: 503, code: "overloaded", message: "x" }];
  assert.equal((await m.pedir("POST", `/api/copys/${id}/revisar`, {})).estado, 200, "espera y vuelve a intentar si Google está saturado");
});

test("al cambiar el texto se borra la revisión de la IA", async () => {
  m.google.textos = [TRES];
  const [id] = await generar();
  const c = await ver(id!);
  const guardar = (d: object) => m.pedir("PUT", `/api/copys/${id}`, { empresa: c.empresa, equipo: c.equipo, segmento: c.segmento, enfoque: c.enfoque, cuerpo: c.cuerpo, botones: c.botones, imagen: null, ...d });
  assert.ok((await guardar({ enfoque: "uso" })).json.copy.revision);
  assert.equal((await guardar({ cuerpo: `${c.cuerpo} Con gusto le ayudo.` })).json.copy.revision, null);
  assert.equal((await guardar({ imagen: "no-es-uuid" })).estado, 400);
});

test("manda a Meta con pie de baja, ejemplo e imagen, y sin repetir", async () => {
  await m.pedir("PUT", "/api/numeros/apps", { appId: m.meta.appId, secreto: m.meta.secreto, token: m.meta.token });
  await m.pedir("POST", "/api/numeros", { app: 1, waba: CUENTA, id: NUMERO });
  m.google.textos = [TRES];
  const [id, otro] = await generar();
  const imagen = (await m.pedir("POST", "/api/imagenes", new Uint8Array(imagenFalsa(1080, 1080)))).json.id;
  const c = await ver(id!);
  const cuerpo = { empresa: 1, equipo: 1, segmento: "cotizado", enfoque: "precio", cuerpo: c.cuerpo, botones: c.botones, imagen };
  await m.pedir("PUT", `/api/copys/${id}`, cuerpo);
  const mandar = (copy = id) => m.pedir("POST", "/api/plantillas", { copy, numero: NUMERO });

  await m.bd`update equipos set precio = 210000, promo_precio = 190000`;
  assert.match((await mandar()).json.error, /180,000/, "si el precio cambió, no sale");
  await m.bd`update equipos set precio = 200000, promo_precio = 180000`;

  // Meta la creó pero la respuesta se perdió: el segundo intento la reconoce.
  const normal = m.meta.plantillas;
  const r = await mandar();
  assert.equal(r.estado, 201, r.texto);
  const t = normal[0]!;
  assert.equal(t.name, `rmk_clinica_norte_ultrasonido_portatil_x100_cotizado_${id}`);
  const partes = t.components as { type: string; text?: string; example?: Record<string, unknown> }[];
  assert.deepEqual(partes.map((p) => p.type), ["HEADER", "BODY", "FOOTER", "BUTTONS"]);
  assert.match(String((partes[0]!.example!.header_handle as string[])[0]), /^4::/);
  assert.deepEqual(partes[1]!.example, { body_text_named_params: [{ param_name: "nombre", example: "Laura" }] });
  assert.match(partes[2]!.text!, /BAJA/);
  assert.equal((await mandar()).estado, 409);
  await m.bd`delete from plantillas where copy = ${id!}`;
  assert.equal((await mandar()).estado, 201);
  assert.equal(normal.length, 1, "no se crea dos veces");
  assert.equal((await m.pedir("PUT", `/api/copys/${id}`, cuerpo)).estado, 409, "lo que ya está en Meta no se cambia");

  // Meta avisa que la rechazó: se puede corregir y volver a mandar con otro nombre.
  const [app] = await m.bd`select ruta from meta_apps`;
  const avisar = async () => {
    const a = m.meta.aviso("message_template_status_update", { event: "x", message_template_id: 1 });
    await m.pedir("POST", `/avisos/meta/${app!.ruta}`, a.cuerpo, { cookie: "", "x-hub-signature-256": a.firma });
    await m.vigilante.esperar();
  };
  Object.assign(t, { status: "REJECTED", rejected_reason: "INVALID_FORMAT" });
  await avisar();
  const rechazada = await ver(id!);
  assert.deepEqual([rechazada.plantillas[0].estado, rechazada.plantillas[0].motivo, rechazada.editable], ["REJECTED", "INVALID_FORMAT", true]);
  assert.equal((await m.pedir("PUT", `/api/copys/${id}`, { ...cuerpo, cuerpo: `${c.cuerpo} Con gusto.` })).estado, 200);
  await mandar();
  assert.equal(normal[1]!.name, `${t.name}_2`);
  Object.assign(normal[1]!, { status: "APPROVED" });
  await m.pedir("POST", "/api/plantillas/actualizar", {});
  assert.equal((await ver(id!)).plantillas[0].estado, "APPROVED");
  assert.deepEqual((await m.pedir("GET", "/api/copys?estado=aprobado")).json.copys.map((x: { id: number }) => x.id), [id]);

  // Sin imagen ni nombre, la plantilla no lleva esas partes.
  await m.pedir("PUT", `/api/copys/${otro}`, { ...cuerpo, imagen: null, cuerpo: c.cuerpo.replace("Hola, {{nombre}}:", "Buen día:") });
  await mandar(otro);
  assert.deepEqual((normal[2]!.components as { type: string; example?: unknown }[]).map((p) => [p.type, p.example]), [["BODY", undefined], ["FOOTER", undefined], ["BUTTONS", undefined]]);
});

test("la plantilla aprobada se prueba solo en quien escribió", async () => {
  const [p] = await m.bd`select id, nombre from plantillas where estado = 'APPROVED'`;
  const probar = (telefono: string) => m.pedir("POST", `/api/plantillas/${p!.id}/prueba`, { numero: NUMERO, telefono });
  assert.equal((await probar("5543219876")).estado, 409);
  await m.bd`insert into mensajes (id, numero_id, telefono, nombre, entra, tipo, texto, fecha) values ('w1', ${NUMERO}, '5543219876', 'Luisa Prueba', true, 'text', 'hola', now())`;
  const r = await probar("55 4321 9876");
  assert.equal(r.estado, 200, r.texto);
  const envio = m.meta.peticiones.filter((x) => x.ruta === `${NUMERO}/messages`);
  assert.equal(envio.length, 1);
  const t = envio[0]!.cuerpo.template as { name: string; components: unknown[] };
  assert.equal(t.name, p!.nombre);
  assert.deepEqual(t.components[1], { type: "body", parameters: [{ type: "text", parameter_name: "nombre", text: "Luisa" }] });
  assert.equal((await m.bd`select tipo, prueba from mensajes where not entra`)[0]!.prueba, true);
});

test("un editor prepara; solo el administrador manda a Meta", async () => {
  await m.pedir("POST", "/api/usuarios", { usuario: "edita", nombre: "Edita", clave: "una-clave-larga", permiso: "editor" });
  await m.entrar("edita", "una-clave-larga");
  m.google.textos = [TRES];
  const [id] = await generar();
  assert.equal((await ver(id!)).creado_por, "Edita");
  const copia = await m.pedir("POST", `/api/copys/${id}/duplicar`, {});
  assert.equal(copia.estado, 201);
  assert.equal((await m.pedir("PUT", `/api/copys/${id}/archivado`, { archivado: true })).estado, 200);
  assert.ok((await m.pedir("GET", "/api/copys?estado=archivado")).json.copys.some((x: { id: number }) => x.id === id));
  assert.equal((await m.pedir("POST", "/api/plantillas", { copy: copia.json.id, numero: NUMERO })).estado, 403);
  assert.equal((await m.pedir("PUT", "/api/ia/tope", { tope: 500 })).estado, 403);
  await m.entrar();
});
