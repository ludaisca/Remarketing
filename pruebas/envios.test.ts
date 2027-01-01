import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { culpaDe } from "../servidor/envios/codigos.js";
import { sorteo } from "../servidor/envios/comparacion.js";
import { equipoEnFrase, nombreCorto } from "../servidor/envios/nombre.js";
import { mensajePara, type Mensaje, numerosPara, type Persona, repartir, segmentoDe, topeDe } from "../servidor/envios/reparto.js";
import type { Registro } from "../servidor/seleccion/reglas.js";
import { ahoraEnMexico } from "../servidor/tiempo.js";
import { montar } from "./apoyo.js";
import { imagenFalsa } from "./google-falso.js";
import { inventar } from "./limenka-falso.js";

test("saluda solo con un nombre que lo parezca", () => {
  for (const [completo, corto] of [
    ["DRA. LAURA PÉREZ", "Laura"], ["dr josé luis soto", "José"], ["Dr. J. Jesús Mora", "Jesús"], ["Ma. Elena Ríos", "María"], ["ÁNGEL", "Ángel"], ["Lic. Óscar Peña (compras)", "Óscar"], ["María-José Díaz", "María"], ["De la Cruz Ana", null],
    ["Clínica San José", null], ["Hospital del Sur", null], ["Dr 5512345678", null], ["ana@correo.mx", null], ["Dr.", null], ["X", null], ["", null], [null, null], ["jjjj", null], ["sin nombre", null], ["Ginecóloga Ruiz", null], ["Cruz Roja Centro", null], ["Cruz Hernández", "Cruz"],
  ] as const) assert.equal(nombreCorto(completo), corto, String(completo));
  assert.equal(equipoEnFrase("Anestesia"), "máquina de anestesia");
  assert.equal(equipoEnFrase(null), "equipo médico");
});

const persona = (d: Partial<Persona> & { familia?: string; esfera?: string; fase?: string } = {}): Persona => {
  const { familia = "Ultrasonido", esfera = "NORTE", fase = "cotizado", ...x } = d;
  return { telefono: "5500000001", nombre: "Ana Ruiz", contacto_id: "c1", tipo: "oportunidad", registro: { familia, esfera, fase } as Registro, ...x };
};
const num = (id: string, d: Partial<{ segmentos: Persona["tipo"][]; esferas: string[] }> = {}) => ({ id, segmentos: ["oportunidad", "cliente", "lead"] as Persona["tipo"][], esferas: [], ...d });
const msj = (clave: string, d: Partial<Mensaje> = {}): Mensaje => ({ clave, numeros: ["a", "b"], segmentos: ["cotizado"], familia: "Ultrasonido", usos: 0, ...d });

test("a cada persona le toca el número de su esfera y un mensaje de su equipo", () => {
  const ids = (p: Persona, n: ReturnType<typeof num>[]) => numerosPara(p, n).map((x) => x.id);
  assert.deepEqual(ids(persona({ esfera: "Norte" }), [num("a", { esferas: ["NORTE"] }), num("b")]), ["a"], "su esfera tiene número propio");
  assert.deepEqual(ids(persona({ esfera: "SUR" }), [num("a", { esferas: ["NORTE"] }), num("b")]), ["b"]);
  assert.deepEqual(ids(persona({ esfera: "SUR" }), [num("a", { esferas: ["NORTE"] })]), []);
  assert.deepEqual(ids(persona(), [num("a", { esferas: ["NORTE"], segmentos: ["cliente"] }), num("b")]), ["b"]);
  assert.deepEqual(ids(persona(), [num("a", { segmentos: [] })]), [], "sin decir a quién le escribe no manda nada");

  assert.equal(segmentoDe(persona({ fase: "Negociación" })), "negociacion");
  assert.equal(segmentoDe(persona({ tipo: "lead" })), "lead");
  const clave = (p: Persona, ...m: Mensaje[]) => mensajePara(p, "a", m)?.clave ?? null;
  assert.equal(clave(persona({ familia: "Rayos X" }), msj("m1")), null, "nunca uno de otro equipo");
  assert.equal(clave(persona({ familia: "Rayos X" }), msj("m1"), msj("c1", { familia: null })), "c1");
  assert.equal(clave(persona(), msj("c1", { familia: null }), msj("m1", { usos: 9 })), "m1", "primero el que habla de su equipo");
  assert.equal(clave(persona(), msj("m1", { usos: 2 }), msj("m2", { usos: 1 })), "m2", "se alternan");
  assert.equal(clave(persona({ fase: "negociacion" }), msj("m1")), "m1", "quien negocia también cotizó");
  assert.equal(clave(persona(), msj("m1", { segmentos: ["negociacion"] })), null);
  assert.equal(clave(persona(), msj("m1", { numeros: ["b"] })), null);
});

test("el reparto respeta los cupos y dice qué falta", () => {
  const lista = Array.from({ length: 5 }, (_, i) => persona({ telefono: `550000000${i}` }));
  const r = repartir([...lista, persona({ telefono: "x", familia: "Rayos X" }), persona({ telefono: "y", tipo: "cliente" })], [num("a", { segmentos: ["oportunidad"] }), num("b", { segmentos: ["oportunidad"] })], [msj("m1"), msj("m2")], new Map([["a", 1], ["b", 3]]));
  assert.deepEqual(r.asignados.map((a) => a.numero).sort(), ["a", "b", "b", "b"]);
  assert.deepEqual(r.asignados.map((a) => a.mensaje), ["m1", "m2", "m1", "m2"]);
  assert.deepEqual(r.faltas.map((f) => f.falta), ["sin_cupo", "sin_mensaje", "sin_numero"]);
  const g = repartir(lista, [num("a")], [msj("m1")], new Map([["a", 2]]), Infinity, (t) => t === "5500000001" || t === "5500000004");
  assert.deepEqual([g.asignados, g.comparacion].map((x) => x.map((a) => a.persona.telefono)), [["5500000000", "5500000002"], ["5500000001"]], "no gasta cupo, y sin cupo no entra al grupo");
  assert.equal(repartir(lista, [num("a")], [msj("m1")], new Map([["a", 9]]), 2).asignados.length, 2, "tope de todos los números");

  const tope = (d: object) => topeDe({ por_dia: 500, limite: "TIER_2K", calidad: "GREEN", ...d });
  assert.deepEqual([tope({}), tope({ calidad: "YELLOW" }), tope({ calidad: "RED" }), tope({ limite: "TIER_250" }), tope({ limite: "TIER_UNLIMITED" }), tope({ limite: null })], [500, 250, 0, 250, 500, 500]);
  assert.deepEqual([131026, 131049, 132001, 130429, 131031, 190, 999999].map(culpaDe), ["persona", "persona", "plantilla", "espera", "numero", "numero", "numero"]);
});

// --- Con la app completa y un Meta simulado ---

let m: Awaited<ReturnType<typeof montar>>;
// Martes 15 de diciembre de 2026, 9:00 en México.
const INICIO = new Date("2026-12-15T15:00:00Z");
const DIA = "2026-12-15";
const A = "200000000000001";
let reloj = new Date(INICIO);
let plantilla = 0;
const CUERPO = "Hola, {{nombre}}:\n\nEl ultrasonido portátil X100 está en $200,000 MXN y pesa 4 kilos, así que puede llevarlo entre consultorios.\n\n¿Qué estudios hace más seguido?";
const tel = (i: number) => `55432187${String(i).padStart(2, "0")}`;
const envios = () => m.bd`select telefono, estado, codigo, error, mensaje, creado_en from envios order by id`;
const mandados = () => m.meta.peticiones.filter((p) => p.ruta === `${A}/messages`);
const ver = async () => (await m.pedir("GET", "/api/envios")).json;
const noticias = async () => (await m.bd`select titulo, texto from novedades order by id`).map((n) => `${n.titulo}: ${n.texto}`);

/** Da pasos adelantando el reloj lo que el cartero pide. */
async function trabajar(pasos = 500, cadaPaso?: () => Promise<unknown>): Promise<number> {
  let n = 0;
  for (; n < pasos; n++) {
    const espera = await m.cartero.paso();
    if (espera === null) break;
    reloj = new Date(reloj.getTime() + espera);
    await cadaPaso?.();
  }
  return n;
}
async function lista(cuantos: number, d: { tipo?: string; familia?: string; fase?: string; esfera?: string } = {}, desde = 0) {
  const registro = { familia: "Ultrasonido", fase: "cotizado", esfera: "NORTE", ejecutivo: "uno", ...d };
  for (let i = desde; i < desde + cuantos; i++) await m.bd`
    insert into lista_telefonos (dia, telefono, posicion, contacto_id, nombre, tipo, registro, turno) values (${DIA}, ${tel(i)}, ${i + 1}, ${`c${i}`}, ${i % 2 ? "DRA. LAURA PÉREZ" : "Clínica del Valle"}, ${d.tipo ?? "oportunidad"}, ${m.bd.json(registro)}, 1)`;
}

before(async () => {
  m = await montar(inventar("2026-12-01", "2026-12-02", { contactos: 1, seguimientos: 1 }), () => reloj);
  await m.entrar();
  await m.pedir("PUT", "/api/numeros/apps", { appId: m.meta.appId, secreto: m.meta.secreto, token: m.meta.token });
  await m.pedir("POST", "/api/numeros", { app: 1, waba: "100000000000001", id: A });
  await m.bd`insert into empresas (nombre) values ('Equipos Norte')`;
  await m.bd`insert into equipos (nombre, familia, precio, se_puede_decir) values ('ultrasonido portátil X100', 'Ultrasonido', 200000, 'Pesa 4 kilos.')`;
  const foto = (await m.pedir("POST", "/api/imagenes", new Uint8Array(imagenFalsa(1200, 628)), { "content-type": "image/jpeg" })).json.id as string;
  await m.bd`insert into copys (empresa, equipo, segmento, enfoque, cuerpo, botones, imagen, origen, creado_por) values (1, 1, 'cotizado', 'precio', ${CUERPO}, ${m.bd.json(["Precio del ultrasonido", "No recibir más"])}, ${foto}, 'persona', 'Admin')`;
  plantilla = (await m.bd`insert into plantillas (copy, app, waba_id, nombre, meta_id, estado, categoria, enviada_por) values (1, 1, '100000000000001', 'x100_cotizado', '1', 'APPROVED', 'MARKETING', 'Admin') returning id`)[0]!.id as number;
  await m.bd`insert into calculos (estado, dia, datos_hasta) values ('terminado', ${DIA}, '2026-12-14')`;
  await m.bd`insert into listas (dia, calculo_id) values (${DIA}, 1)`;
});
after(() => m.cerrar());
beforeEach(async () => {
  reloj = new Date(INICIO);
  m.meta.falla = () => undefined;
  m.meta.peticiones = [];
  await m.bd`delete from envios`;
  await m.bd`delete from conversaciones`;
  await m.bd`delete from mensajes`;
  await m.bd`delete from bloqueos`;
  await m.bd`delete from envios_previos`;
  await m.bd`update listas set calculo_id = 1`;
  await m.bd`delete from novedades`;
  await m.bd`delete from lista_telefonos`;
  await m.bd`update numeros set segmentos = '{oportunidad}', esferas = '{}', por_dia = 100, detenido = null, espera_hasta = null, calidad = 'GREEN', estado = 'CONNECTED', reanudado_en = '2026-12-01'`;
  await m.bd`update plantillas set usar_desde = '2026-12-01', estado = 'APPROVED', calidad = null`;
  await m.bd`update ajustes_envios set encendido = true, hora_desde = 9, hora_hasta = 18, max_fallas = 30, comparacion = 0, sal = 'prueba'`;
  await m.bd`delete from comparacion`;
});

test("nace apagado y solo un administrador lo enciende, cuando hay con qué", async () => {
  await lista(3);
  await m.bd`update ajustes_envios set encendido = false`;
  await m.bd`update plantillas set usar_desde = null`;
  assert.equal((await ver()).clave, "apagado");
  assert.equal(await m.cartero.paso(), null);
  const encender = () => m.pedir("POST", "/api/envios/encender", {});
  assert.match((await encender()).json.error, /elige al menos un mensaje/);
  const usar = await m.pedir("PUT", `/api/envios/mensajes/m${plantilla}`, { usar: true });
  assert.equal(usar.json.mensajes[0].usar, true, usar.texto);
  await m.bd`update numeros set segmentos = '{}'`;
  assert.match((await encender()).json.error, /Falta elegir a quién le escribe/);
  await m.bd`update numeros set segmentos = '{oportunidad}'`;
  assert.equal(mandados().length, 0, "elegir y probar no manda nada");

  const antes = await ver();
  assert.deepEqual([antes.clave, antes.pendientes, antes.asignados], ["apagado", 3, 3], "enseña lo que mandaría");
  assert.match(antes.siguientes[0].texto, /^Hola, doctor\(a\):/);
  assert.match(antes.siguientes[1].texto, /^Hola, Laura:/);

  await m.pedir("POST", "/api/usuarios", { usuario: "edita", nombre: "Edita", clave: "una-clave-larga", permiso: "editor" });
  await m.entrar("edita", "una-clave-larga");
  assert.equal((await encender()).estado, 403);
  assert.equal((await m.pedir("PUT", "/api/envios/ajustes", {})).estado, 403);
  assert.equal((await m.pedir("PUT", `/api/envios/mensajes/m${plantilla}`, { usar: false })).estado, 403);
  await m.bd`update ajustes_envios set encendido = true`;
  assert.equal((await m.pedir("POST", "/api/envios/pausar", {})).json.clave, "apagado", "un editor sí puede pausar");
  await m.entrar();
  assert.equal((await encender()).json.ajustes.encendido, true);
});

test("manda la lista repartida en el día, una vez a cada quien", async () => {
  await lista(10);
  await trabajar();
  const e = await envios();
  assert.deepEqual(e.map((x) => x.telefono), Array.from({ length: 10 }, (_, i) => tel(i)), "en el orden de la lista");
  assert.ok(e.every((x) => x.estado === "enviado" && x.mensaje));
  const horas = e.map((x) => ahoraEnMexico(x.creado_en as Date).hora);
  assert.ok(horas[9]! >= 15 && horas[9]! < 18, `el último salió a las ${horas[9]}`);
  for (let i = 1; i < 10; i++) assert.ok((e[i]!.creado_en as Date).getTime() - (e[i - 1]!.creado_en as Date).getTime() > 20 * 60_000, "no salen de golpe");
  const p = mandados();
  assert.equal(p.length, 10);
  assert.equal(p[1]!.cuerpo.to, `52${tel(1)}`);
  const t = p[1]!.cuerpo.template as { name: string; components: { type: string; parameters: unknown[] }[] };
  assert.equal(t.name, "x100_cotizado");
  assert.deepEqual(t.components.find((c) => c.type === "body")!.parameters, [{ type: "text", parameter_name: "nombre", text: "Laura" }]);
  assert.equal(m.meta.peticiones.filter((x) => x.ruta === `${A}/media`).length, 1, "la imagen se sube una vez");
  assert.equal((await ver()).clave, "terminada");
  assert.equal(await m.cartero.paso(), null);

  // En Chats no estorban hasta que contestan, pero se pueden ver.
  const chats = async (q = "") => (await m.pedir("GET", `/api/chats${q}`)).json;
  const todos = await chats();
  assert.deepEqual([todos.total, todos.cuentas.todos, todos.cuentas.campana], [0, 0, 10]);
  assert.equal((await chats("?ver=campana")).total, 10);
  const { mensajes } = (await m.pedir("GET", `/api/chats/${A}/${tel(1)}`)).json;
  assert.match(mensajes[0].texto, /^Hola, Laura:/);
  assert.ok(mensajes[0].adjunto, "la imagen se ve en el chat");

  const h = (await m.pedir("GET", "/api/envios/historial?texto=laura")).json;
  assert.equal(h.total, 5);
  assert.deepEqual([h.filas[0].numero, h.filas[0].mensaje, h.filas[0].estado, h.filas[0].familia], ["Equipos Norte", "x100_cotizado", "aceptado", "Ultrasonido"]);
  const csv = await m.pedir("GET", "/api/envios/historial/exportar");
  assert.equal(csv.texto.trim().split("\n").length, 11);
});

test("antes de cada mensaje vuelve a mirar a la persona", async () => {
  await lista(8);
  await m.bd`insert into bloqueos (telefono, activo, origen, detalle) values (${tel(0)}, true, 'persona', 'x')`;
  await m.bd`insert into envios_previos values (${tel(1)}, '2026-12-01')`;
  await m.bd`insert into envios_previos values (${tel(2)}, '2026-11-01')`;
  await m.bd`insert into mensajes (id, numero_id, telefono, entra, tipo, texto, fecha) values ('e1', ${A}, ${tel(3)}, true, 'text', 'hola', '2026-12-10'), ('e2', ${A}, ${tel(4)}, true, 'text', 'hola', '2026-10-10')`;
  let listo = false;
  await trabajar(500, async () => {
    if (listo || mandados().length < 1) return;
    listo = true;
    // A media mañana, uno pide la baja en otro lado y otro escribe.
    await m.bd`insert into bloqueos (telefono, activo, origen, detalle) values (${tel(5)}, true, 'respuesta', 'x')`;
    await m.bd`insert into mensajes (id, numero_id, telefono, entra, tipo, texto, fecha) values ('e3', ${A}, ${tel(6)}, true, 'text', 'hola', ${reloj})`;
  });
  assert.deepEqual((await envios()).map((x) => x.telefono), [tel(2), tel(4), tel(7)]);
});

test("no manda fuera de horario, en festivo, con datos viejos ni sin lista", async () => {
  await lista(2);
  const clave = async (cuando: string) => {
    reloj = new Date(cuando);
    assert.equal(await m.cartero.paso(), null);
    return (await ver()).clave;
  };
  assert.equal(await clave("2026-12-15T14:59:00Z"), "fuera_de_horario");
  assert.equal(await clave("2026-12-16T00:00:00Z"), "fuera_de_horario");
  assert.equal(await clave("2026-12-19T18:00:00Z"), "no_habil");
  assert.equal(await clave("2026-12-25T18:00:00Z"), "no_habil");
  assert.equal(await clave("2026-12-16T18:00:00Z"), "sin_lista");
  await m.bd`update calculos set datos_hasta = '2026-12-11'`;
  assert.equal(await clave("2026-12-15T18:00:00Z"), "datos_viejos");
  await m.bd`update calculos set datos_hasta = '2026-12-14'`;
  await m.bd`update numeros set segmentos = '{}'`;
  assert.equal(await clave("2026-12-15T18:00:00Z"), "sin_numeros");
  await m.bd`update numeros set segmentos = '{oportunidad}'`;
  await m.bd`update equipos set precio = 210000`;
  assert.equal(await clave("2026-12-15T18:00:00Z"), "sin_mensajes", "si el precio cambió, el mensaje ya no sale");
  assert.match((await m.pedir("GET", "/api/envios/mensajes")).json.mensajes[0].estorba, /200,000/);
  await m.bd`update equipos set precio = 200000`;
  assert.equal(mandados().length, 0);
});

test("lo que se topa con una persona no detiene a los demás", async () => {
  await lista(3);
  const codigos: Record<string, number> = { [tel(0)]: 131026, [tel(1)]: 131050 };
  m.meta.falla = (p) => (codigos[String(p.cuerpo.to ?? "").slice(2)] ? { estado: 400, codigo: codigos[String(p.cuerpo.to).slice(2)]!, mensaje: "no" } : undefined);
  await trabajar();
  assert.deepEqual((await envios()).map((x) => [x.estado, x.codigo]), [["rechazado", 131026], ["rechazado", 131050], ["enviado", null]]);
  const [b] = await m.bd`select origen, detalle from bloqueos where telefono = ${tel(1)}`;
  assert.deepEqual([b!.origen, b!.detalle], ["respuesta", "Pidió en WhatsApp no recibir publicidad"]);
  assert.equal((await ver()).numeros[0].detenido, null);
});

test("si el problema es del número o de la plantilla, se detiene, avisa y nadie pierde su lugar", async () => {
  await lista(3);
  m.meta.falla = (p) => (p.ruta.endsWith("/messages") ? { estado: 400, codigo: 131031, mensaje: "Account locked" } : undefined);
  await trabajar();
  assert.equal(mandados().length, 1, "no insiste");
  assert.equal((await envios()).length, 0);
  let s = await ver();
  assert.deepEqual([s.clave, s.pendientes], ["sin_numeros", 3]);
  assert.ok(s.numeros[0].detenido);
  assert.match((await noticias()).join(), /Equipos Norte dejó de enviar/);

  m.meta.falla = (p) => (p.ruta.endsWith("/messages") ? { estado: 400, codigo: 132001, mensaje: "Template does not exist" } : undefined);
  s = (await m.pedir("POST", `/api/envios/numeros/${A}/reanudar`, {})).json;
  await m.bd`update numeros set reanudado_en = '2026-12-01'`;
  await trabajar();
  assert.equal((await envios()).length, 0);
  assert.equal((await m.bd`select usar_desde from plantillas`)[0]!.usar_desde, null);
  assert.match((await noticias()).join(), /Un mensaje salió de los envíos: x100_cotizado/);
  assert.equal((await ver()).clave, "sin_mensajes");
});

test("si WhatsApp pide esperar o no contesta, descansa sin repetir a nadie", async () => {
  await lista(3);
  m.meta.falla = (p) => (p.ruta.endsWith("/messages") ? { estado: 400, codigo: 130429, mensaje: "Rate limit" } : undefined);
  assert.equal(await m.cartero.paso(), 0);
  const espera = (await m.cartero.paso())!;
  assert.ok(espera > 9 * 60_000 && espera <= 10 * 60_000, String(espera));
  assert.equal((await envios()).length, 0);

  reloj = new Date(reloj.getTime() + espera);
  // Un 500 deja la duda de si salió.
  m.meta.falla = (p) => (p.ruta.endsWith("/messages") ? { estado: 500, codigo: 0, mensaje: "x" } : undefined);
  m.meta.peticiones = [];
  assert.equal(await m.cartero.paso(), 0);
  assert.equal(mandados().length, 1, "un envío no se reintenta solo");
  assert.equal((await envios())[0]!.estado, "incierto");
  m.meta.falla = () => undefined;
  await trabajar();
  const e = await envios();
  assert.deepEqual(e.map((x) => x.estado), ["incierto", "enviado", "enviado"]);
  assert.ok((e[1]!.creado_en as Date).getTime() - (e[0]!.creado_en as Date).getTime() >= 5 * 60_000);
});

test("se detiene solo cuando fallan muchos o baja la calidad", async () => {
  await lista(40);
  let fallados = 0;
  await trabajar(500, async () => {
    // Las fallas llegan después, en los avisos de Meta.
    for (const e of await m.bd`select mensaje from envios where estado = 'enviado' order by id offset ${fallados * 2} limit 1`) {
      fallados++;
      await m.bd`update mensajes set estado = 'fallido', codigo = 131049, error = 'x' where id = ${e.mensaje}`;
    }
  });
  const [n] = await m.bd`select detenido from numeros where id = ${A}`;
  assert.match(n!.detenido, /No se entregaron \d+ de sus últimos 20 mensajes/);
  assert.equal(mandados().length, 20, "con menos de veinte todavía no se sabe");
  assert.equal((await ver()).clave, "sin_numeros");

  // Al reanudar cuenta desde cero.
  await m.pedir("POST", `/api/envios/numeros/${A}/reanudar`, {});
  assert.equal((await ver()).numeros[0].detenido, null);
  const antes = mandados().length;
  await m.bd`update numeros set calidad = 'YELLOW', por_dia = 50`;
  assert.equal((await ver()).numeros[0].tope, 25, "con calidad media, la mitad");
  await m.bd`update numeros set calidad = 'RED'`;
  await trabajar();
  assert.equal(mandados().length, antes);
  assert.match((await ver()).numeros[0].detenido, /calidad a roja/);
});

test("al grupo de comparación no se le manda, y entra cuando le habría tocado", async () => {
  await lista(40);
  await m.bd`update ajustes_envios set comparacion = 30`;
  const leToca = sorteo("prueba", 30);
  const sin = Array.from({ length: 40 }, (_, i) => tel(i)).filter(leToca);
  assert.ok(sin.length > 5 && sin.length < 20);
  const antes = await ver();
  assert.deepEqual([antes.asignados, antes.comparacion], [40 - sin.length, { van: 0, faltan: sin.length }]);
  assert.ok(!("sal" in antes.ajustes), "el sorteo no sale del servidor");

  // Con tope de diez solo entran los que iban antes del último que lo recibió.
  await m.bd`update numeros set por_dia = 10`;
  await trabajar();
  const enviados = (await envios()).map((e) => e.telefono as string);
  assert.equal(enviados.length, 10);
  assert.ok(!enviados.some(leToca));
  const ultimo = Math.max(...enviados.map((t) => Number(t.slice(-2))));
  const grupo = async () => (await m.bd`select telefono, numero_id, tipo, registro->>'familia' as familia from comparacion order by telefono`).map((x) => x.telefono as string);
  assert.deepEqual(await grupo(), sin.filter((t) => Number(t.slice(-2)) < ultimo));

  // Sigue fuera aunque la comparación se apague: su plazo de medición no se corta.
  await m.bd`update ajustes_envios set comparacion = 0`;
  await m.bd`update numeros set por_dia = 100`;
  const yaEstaban = await grupo();
  await trabajar();
  assert.equal((await envios()).length, 40 - yaEstaban.length);
  assert.deepEqual(await grupo(), yaEstaban);

  // Quien pidió la baja justo antes tampoco entra al grupo.
  await m.bd`delete from envios`;
  await m.bd`delete from comparacion`;
  await m.bd`update ajustes_envios set comparacion = 30`;
  await m.bd`insert into bloqueos (telefono, activo, origen, detalle) values (${sin[0]!}, true, 'persona', 'x')`;
  await trabajar();
  assert.ok(!(await grupo()).includes(sin[0]!));

  const con = (comparacion: number) => m.pedir("PUT", "/api/envios/ajustes", { hora_desde: 9, hora_hasta: 18, max_fallas: 30, sin_nombre: "doctor(a)", comparacion });
  assert.equal((await con(20)).json.ajustes.comparacion, 20);
  assert.match((await con(51)).json.error, /mitad/);
});

test("pausar surte efecto en el siguiente mensaje", async () => {
  await lista(4);
  await m.cartero.paso();
  await m.pedir("POST", "/api/envios/pausar", {});
  assert.equal(await m.cartero.paso(), null);
  assert.equal(mandados().length, 1);
});

test("al recalcular, los envíos cuentan como campaña o como teléfono sin WhatsApp", async () => {
  await lista(4);
  for (let i = 0; i < 4; i++) await m.bd`
    insert into contactos ${m.bd({ id: `z${i}`, telefono: tel(i), nombre: "Ana", fase: "No contactado", categoria: "ULTRASONIDOS", esfera: "NORTE", creado_en: new Date("2026-05-01"), visto_en: INICIO })}`;
  await trabajar();
  const e = await envios();
  await m.bd`update mensajes set estado = 'fallido', codigo = 131026 where id = ${e[0]!.mensaje}`;
  await m.bd`update mensajes set estado = 'fallido', codigo = 131049 where id = ${e[1]!.mensaje}`;
  await m.bd`update mensajes set estado = 'fallido', codigo = 131031 where id = ${e[2]!.mensaje}`;
  const r = await m.pedir("POST", "/api/seleccion/calcular", {});
  assert.ok(r.estado < 300, r.texto);
  await m.calculadora.esperar();
  const [x] = await m.bd`select estado, error, resumen from calculos order by id desc limit 1`;
  assert.equal(x!.estado, "terminado", JSON.stringify(x));
  const motivos = Object.fromEntries((await m.bd`select clave, motivo from telefonos where calculo_id = (select max(id) from calculos) and clave like '55432187%'`).map((t) => [t.clave, t.motivo]));
  assert.deepEqual(motivos, { [tel(0)]: "numero_inexistente", [tel(1)]: "envio_fallido", [tel(2)]: null, [tel(3)]: "campana_reciente" });
});

// La última: deja al cartero trabajando solo.
test("encendido trabaja solo, y un corte a la mitad no manda doble", async () => {
  await lista(3);
  await m.bd`update ajustes_envios set encendido = false`;
  // La app se cortó justo después de apartar al primero.
  await m.bd`insert into envios (dia, telefono, numero_id, plantilla, contacto_id, tipo, registro, creado_en) values (${DIA}, ${tel(0)}, ${A}, ${plantilla}, 'c0', 'oportunidad', '{}', ${new Date(INICIO.getTime() - 9 * 3_600_000)})`;
  m.cartero.iniciar();
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(mandados().length, 0, "apagado no manda aunque esté corriendo");
  await m.pedir("POST", "/api/envios/encender", {});
  for (let i = 0; i < 100 && !mandados().length; i++) await new Promise((r) => setTimeout(r, 20));
  await m.pedir("POST", "/api/envios/pausar", {});
  await m.cartero.detener();
  assert.deepEqual((await envios()).map((x) => [x.telefono, x.estado]), [[tel(0), "incierto"], [tel(1), "enviado"]]);
  assert.equal(mandados().length, 1);
});
