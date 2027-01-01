import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Calculadora } from "../servidor/seleccion/calculadora.js";
import { montar } from "./apoyo.js";

// Miércoles 30 de diciembre de 2026, 10:00 en la Ciudad de México.
let ahora = new Date("2026-12-30T16:00:00Z");
let m: Awaited<ReturnType<typeof montar>>;
const dias = (n: number) => new Date(Date.parse("2026-12-30T16:00:00Z") - n * 86_400_000);
const tel = (n: number) => `55${String(23_416_907 + n * 7919).slice(0, 8)}`;

async function contacto(id: string, telefono: string | null, d: Record<string, unknown> = {}) {
  await m.bd`insert into contactos ${m.bd({ id, telefono, nombre: `Persona ${id}`, fase: "No contactado", categoria: "ULTRASONIDOS", esfera: "norte", creado_en: dias(200), visto_en: dias(0), ...d })}`;
}
async function nota(id: string, contacto_id: string, hace: number, observaciones: string, motivo = "Llamada") {
  await m.bd`insert into seguimientos ${m.bd({ id, contacto_id, fecha: dias(hace), canal: "Llamada", motivo, observaciones, visto_en: dias(0) })}`;
}
const calcular = async () => {
  await m.calculadora.pedir();
  await m.calculadora.esperar();
};
const lista = async () => (await m.bd<{ telefono: string }[]>`select telefono from lista_telefonos where dia = (select max(dia) from listas) order by posicion`).map((f) => f.telefono);
const fila = async (clave: string) => (await m.bd`select * from telefonos where clave = ${clave}`)[0];

before(async () => {
  m = await montar({ contactos: [], cotizaciones: [], seguimientos: [], pedidos: [], ejecutivos: [] }, () => ahora);
  await m.entrar();
  // 120 leads que pasan, del más reciente al más antiguo.
  for (let i = 0; i < 120; i++) await contacto(`l${i}`, tel(i), { creado_en: dias(100 + i) });
  await contacto("mismo1", "55 4321 9876");
  await contacto("mismo2", "+52 1 55 4321 9876", { creado_en: dias(60), esfera: "sur" });
  await contacto("mismo3", "525543219876");
  await contacto("baja", "8112340987");
  await nota("n1", "baja", 500, "respondió BAJA");
  await contacto("sin", null);
  await contacto("roto", "123", { telefono_alterno: "1234567" });
  await contacto("opo", "3312349876", { categoria: "AUTOCLAVE" });
  await m.bd`insert into cotizaciones ${m.bd({ id: "q1", contacto_id: "opo", folio: "A-1", fase: "cotizado", categorias: ["COLPOSCOPIO"], fecha: dias(90), visto_en: dias(0) })}`;
  await m.bd`insert into cotizaciones ${m.bd({ id: "q2", contacto_id: "mismo1", folio: "A-2", fase: "cotizado", categorias: ["ARCO EN C"], fecha: dias(300), visto_en: dias(0) })}`;
});
after(() => m.cerrar());

test("sin sesión no se ve ni se cambia nada de la selección", async () => {
  const galleta = m.galleta();
  m.olvidarSesion();
  for (const [metodo, ruta] of [
    ["GET", ""], ["POST", "/calcular"], ["PUT", "/ajustes"], ["GET", "/telefonos/lista"], ["GET", "/expediente/5543219876"], ["PUT", "/bloqueo/5543219876"], ["GET", "/revisiones"],
    ["POST", "/revisiones"], ["GET", "/revisiones/1"], ["PUT", "/revisiones/1/casos/1"], ["GET", "/opciones"],
  ] as const) assert.equal((await m.pedir(metodo, `/api/seleccion${ruta}`)).estado, 401, ruta);
  await m.pedir("GET", "/api/sesion", undefined, { cookie: galleta });
  await m.entrar();
});

test("cada contacto queda en una sola decisión y el teléfono se junta entre esferas", async () => {
  assert.equal((await m.pedir("PUT", "/api/seleccion/ajustes", { por_dia: 100, meses_ya_compro: null, meses_no_interesa: null, meses_lead_viejo: null, enfoque: [] })).estado, 200);
  await m.calculadora.esperar();
  const r = (await m.pedir("GET", "/api/seleccion")).json;
  assert.equal(r.calculo.dia, "2026-12-30");
  assert.equal(r.calculo.resumen.contactos, 127, "todos los contactos cuentan");
  assert.equal(r.calculo.resumen.telefonos, 123);
  assert.equal(r.calculo.resumen.enFila, 122);
  assert.deepEqual(r.calculo.resumen.motivos, { no_contactar: 1, sin_telefono: 1, telefono_invalido: 1 });
  assert.deepEqual(r.calculo.resumen.turnos, { 1: 1, 3: 120, 4: 1 });
  assert.equal(r.lista.total, 100);
  const x = (await fila("5543219876"))!;
  assert.equal(x.contactos, 3);
  assert.equal(x.contacto_id, "mismo1", "la oportunidad representa al teléfono");
  const l = await lista();
  assert.equal(l[0], "5543219876", "primero la oportunidad de prioridad 1");
  assert.deepEqual(l.slice(1, 4), [tel(0), tel(1), tel(2)], "después los leads, del más reciente al más antiguo");
  assert.ok(!l.includes("3312349876"), "la prioridad 2 va después de todos los leads de prioridad 1");
});

test("una segunda corrida el mismo día no duplica", async () => {
  const antes = await lista();
  await calcular();
  await calcular();
  assert.deepEqual(await lista(), antes);
  assert.equal((await m.bd`select count(*)::int as n from listas`)[0]!.n, 1);
  assert.equal((await m.bd`select count(distinct calculo_id)::int as n from telefonos`)[0]!.n, 1, "solo se guarda el último cálculo");
});

test("adelantar un equipo cambia el orden, no el total ni las reglas", async () => {
  const guardar = (d: object) => m.pedir("PUT", "/api/seleccion/ajustes", { por_dia: 100, meses_ya_compro: null, meses_no_interesa: null, meses_lead_viejo: null, enfoque: [], ...d });
  assert.equal((await guardar({ enfoque: ["Colposcopio"] })).estado, 200);
  await m.calculadora.esperar();
  assert.equal((await lista())[0], "3312349876");
  assert.equal((await lista()).length, 100);
  assert.equal((await guardar({ enfoque: ["Refacciones"] })).estado, 400);
  assert.equal((await guardar({ por_dia: 10 })).estado, 400);
  assert.equal((await guardar({ meses_lead_viejo: 5 })).estado, 200);
  await m.calculadora.esperar();
  const l = (await m.bd<{ clave: string }[]>`select clave from telefonos where turno is not null order by adelantado desc, turno, dia desc, clave`).map((f) => f.clave);
  assert.equal(l.indexOf("3312349876"), l.indexOf(tel(51)) - 1, "la oportunidad de prioridad 2 pasa antes que los leads de más de 150 días");
  await guardar({});
  await m.calculadora.esperar();
});

test("las vistas filtran y buscan", async () => {
  const pedir = async (ruta: string) => (await m.pedir("GET", `/api/seleccion/telefonos/${ruta}`)).json;
  assert.equal((await pedir("lista?porPagina=10&pagina=2")).filas[0].posicion, 11);
  assert.equal((await pedir("fila")).total, 122);
  const csv = await m.pedir("GET", "/api/seleccion/telefonos/fila?formato=csv");
  assert.equal(csv.texto.trim().split("\r\n").length, 123, "el CSV lleva los 122, no una página");
  assert.equal((await pedir("fila?turno=4")).filas[0].clave, "3312349876");
  assert.equal((await pedir("fila?familia=Arco en C")).total, 1);
  assert.equal((await pedir("fuera")).total, 3);
  const f = (await pedir("fuera?motivo=no_contactar")).filas[0];
  assert.equal(f.razones[0].nota, "respondió BAJA");
  assert.equal((await pedir("fila?texto=52 55 4321 9876")).total, 1);
  assert.equal((await pedir("fila?texto=persona OPO")).total, 1);
  assert.equal((await pedir("fila?texto=%25")).total, 0, "los comodines se buscan como texto");
  assert.equal((await m.pedir("GET", "/api/seleccion/telefonos/otra")).estado, 400);
});

test("el expediente junta todo y explica la decisión", async () => {
  const r = (await m.pedir("GET", "/api/seleccion/expediente/5543219876")).json;
  assert.deepEqual(r.contactos.map((c: { id: string }) => c.id).sort(), ["mismo1", "mismo2", "mismo3"]);
  assert.equal(r.decision.turno, 1);
  const b = (await m.pedir("GET", "/api/seleccion/expediente/8112340987")).json;
  assert.equal(b.decision.razones[0].motivo, "no_contactar");
  assert.equal(b.seguimientos[0].senal, "no_contactar");
  assert.equal((await m.pedir("GET", "/api/seleccion/expediente/c:sin")).json.telefono, null);
  assert.equal((await m.pedir("GET", "/api/seleccion/expediente/5500000000")).estado, 404);
  assert.equal((await m.pedir("GET", "/api/seleccion/expediente/hola")).estado, 400);
});

test("no contactar es permanente aunque la nota desaparezca, y solo una persona lo quita", async () => {
  await m.bd`update seguimientos set ausente = true where id = 'n1'`;
  await calcular();
  assert.equal((await fila("8112340987"))!.motivo, "no_contactar");
  assert.equal((await fila("8112340987"))!.razones[0].nota, "respondió BAJA", "se conserva lo que decía");
  assert.equal((await m.pedir("PUT", "/api/seleccion/bloqueo/8112340987", { activo: false })).estado, 200);
  await m.calculadora.esperar();
  assert.equal((await fila("8112340987"))!.motivo, null);

  assert.equal((await m.pedir("PUT", `/api/seleccion/bloqueo/${tel(0)}`, { activo: true })).estado, 200);
  assert.ok(!(await lista()).includes(tel(0)), "sale de la lista al momento");
  assert.equal((await fila(tel(0)))!.turno, null);
  await calcular();
  assert.ok(!(await lista()).includes(tel(0)));
  assert.equal((await lista()).length, 100, "el siguiente cálculo completa la lista");
  assert.equal((await m.pedir("PUT", "/api/seleccion/bloqueo/c:sin", { activo: true })).estado, 400);
});

test("la revisión saca casos al azar y guarda el veredicto", async () => {
  const { id } = (await m.pedir("POST", "/api/seleccion/revisiones", { origen: "lista" })).json;
  let r = (await m.pedir("GET", `/api/seleccion/revisiones/${id}`)).json;
  assert.equal(r.casos.length, 100);
  assert.equal(new Set(r.casos.map((c: { clave: string }) => c.clave)).size, 100);
  assert.notDeepEqual(r.casos.map((c: { clave: string }) => c.clave), await lista(), "en desorden");
  const poner = (posicion: number, d: object) => m.pedir("PUT", `/api/seleccion/revisiones/${id}/casos/${posicion}`, d);
  assert.equal((await poner(1, { veredicto: "bien", comentario: null })).estado, 200);
  assert.equal((await poner(2, { veredicto: "mal", comentario: "  ya es cliente " })).estado, 200);
  assert.equal((await poner(101, { veredicto: "bien", comentario: null })).estado, 404);
  assert.equal((await poner(3, { veredicto: "quizá", comentario: null })).estado, 400);
  await calcular();
  r = (await m.pedir("GET", `/api/seleccion/revisiones/${id}`)).json;
  assert.equal(r.casos[1].comentario, "ya es cliente", "otro cálculo no borra lo revisado");
  const [resumen] = (await m.pedir("GET", "/api/seleccion/revisiones")).json.revisiones;
  assert.deepEqual([resumen.casos, resumen.revisados, resumen.mal], [100, 2, 1]);
  assert.equal((await m.pedir("POST", "/api/seleccion/revisiones", { origen: "fuera" })).estado, 201, "también de los que quedan fuera");
});

test("calcula sola al terminar una descarga y al cambiar el día, nunca a media descarga", async () => {
  const cuantos = async () => (await m.bd`select count(*)::int as n from calculos`)[0]!.n as number;
  const vuelta = async () => { m.calculadora.despertar(); await m.calculadora.esperar(); };
  const antes = await cuantos();
  await m.bd`insert into descargas (origen, estado, desde, hasta) values ('manual', 'en_curso', '2019-01-01', '2026-12-30')`;
  await calcular();
  assert.equal((await m.bd`select estado from calculos order by id desc limit 1`)[0]!.estado, "pendiente", "espera a que termine la descarga");
  await m.bd`update descargas set estado = 'terminada', terminado_en = now()`;
  await vuelta();
  assert.equal(await cuantos(), antes + 1);
  await vuelta();
  assert.equal(await cuantos(), antes + 1, "sin novedades no repite");
  await m.bd`update descargas set terminado_en = now()`;
  await vuelta();
  assert.equal(await cuantos(), antes + 2, "una descarga nueva dispara otro cálculo");
  ahora = new Date("2027-01-02T16:00:00Z");
  await vuelta();
  assert.equal(await cuantos(), antes + 3);
  assert.deepEqual((await m.bd`select dia::text from listas order by dia`).map((f) => f.dia), ["2026-12-30", "2027-01-04"], "en sábado se arma la del lunes");
});

test("un cálculo interrumpido se rehace completo", async () => {
  await m.bd`update calculos set estado = 'en_curso' where id = (select max(id) from calculos)`;
  await m.bd`delete from telefonos where clave < '55'`;
  const otra = new Calculadora({ bd: m.bd, bdUrl: m.config.bdUrl, ahora: () => ahora });
  otra.despertar();
  await otra.esperar();
  assert.deepEqual((await m.bd`select estado from calculos order by id desc limit 2`).map((f) => f.estado), ["terminado", "fallido"]);
  assert.equal((await m.bd`select sum(contactos)::int as n from telefonos`)[0]!.n, 127);
});
