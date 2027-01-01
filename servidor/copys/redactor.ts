import { z } from "zod";
import type { IA } from "../ia/ia.js";
import { ENFOQUES, type Enfoque, enDinero, type Equipo, type Hallazgo, promocionVigente, revisar, type Segmento, type Texto, VARIABLE } from "./revisar.js";

const A_QUIEN: Record<Segmento, string> = {
  lead: "Pidió informes de este tipo de equipo y nunca llegó a cotizar. Apenas conoce a la empresa: recuérdale de qué se trata y ponle fácil el siguiente paso.",
  cotizado: "Ya recibió una cotización de este tipo de equipo y no contestó. No le repitas que existe: dale un motivo nuevo para retomarla o pregúntale qué le faltó.",
  negociacion: "Estuvo cerca de comprar este tipo de equipo y se detuvo. Háblale con más confianza y pregúntale qué necesita para decidir, sin presionar.",
  cliente: "Ya le compró a la empresa. Agradécelo sin exagerar y ofrécele este equipo como complemento de su consultorio o clínica. No lo trates como a un desconocido.",
};
const QUE_ES: Record<Enfoque, string> = {
  precio: "Abre con el precio o la promoción. Si no hay precio en los datos, abre ofreciendo mandarlo.",
  uso: "Abre con una sola ventaja concreta del equipo para el trabajo diario del médico.",
  pregunta: "Abre con una pregunta sobre su consultorio o sobre lo que buscaba, fácil de contestar con una frase.",
};

const SISTEMA = `Escribes mensajes de WhatsApp para vender equipo médico en México. Los recibe un médico o el dueño de una clínica que ya tuvo contacto con la empresa. El mensaje busca que conteste, no cerrar la venta.

Lo que se ha medido en campañas anteriores:
- Casi la mitad de los interesados pregunta primero el precio. Si los datos traen precio, el mensaje lo dice.
- Nombrar el equipo exacto funciona mejor que decir "equipo médico".
- El mismo molde de siempre ya no llama la atención: titular entre signos de admiración, "queremos presentarle", lista con iconos y una pregunta de sí o no al final.

Cómo se escribe:
- De usted, en español de México, como escribiría una persona del área de ventas que conoce el equipo.
- Entre 200 y 450 caracteres, en dos a cuatro párrafos cortos. Una sola idea.
- Usa ${VARIABLE} una vez, cerca del inicio y con algo antes, por ejemplo "Hola, ${VARIABLE}:". Nunca al principio ni al final del mensaje.
- Sin mayúsculas sostenidas, sin ligas ni teléfonos. Como mucho un signo de admiración y un emoji, o ninguno.
- Termina invitando a contestar o a tocar un botón.

Lo que se puede afirmar:
- Solo lo que viene en los datos del equipo. No agregues características, plazos, garantías, existencias, envíos, pagos ni certificados que no estén ahí.
- Los precios y las fechas se copian exactos, con su moneda. Si no hay precio, no escribas ninguna cantidad.
- No inventes urgencia. No digas cómo está registrada la persona ni que hay un sistema de por medio.

Botones: dos o tres, de hasta 25 caracteres, sin emojis. Quien responde solo ve el texto del botón, así que el primero nombra el equipo: "Precio del ultrasonido".`;

const SISTEMA_REVISOR = `Revisas mensajes de WhatsApp sobre equipo médico antes de que salgan. Comparas cada afirmación con los datos del equipo, que son la única fuente válida.

Reporta como grave:
- Una característica, precio, plazo, garantía, existencia, beneficio o fecha que no esté en los datos, o que diga más de lo que dicen.
- Algo que los datos piden no decir.
- Una promesa de resultado médico.

Reporta como detalle:
- Una frase que presiona, suena falsa o no se entiende a la primera.
- Algo que no le queda a la persona que lo recibe.

No propongas cambios de estilo por gusto y no reportes lo que está bien. Si un mensaje no tiene problemas, deja su lista vacía. Cada hallazgo es una frase corta en español que cita las palabras del mensaje.`;

export interface Encargo { empresa: string; equipo: Equipo; segmento: Segmento; indicaciones: string | null; hoy: string }

/** Lo que la IA puede saber del equipo. Una promoción vencida ni se menciona. */
function datosDe({ empresa, equipo: e, segmento, hoy }: Encargo): string {
  const vigente = promocionVigente(e, hoy);
  return JSON.stringify({
    empresa, equipo: e.nombre, tipo_de_equipo: e.familia,
    precio: e.precio === null ? "no hay precio: no escribas ninguna cantidad" : enDinero(e.precio, e.moneda),
    promocion: vigente ? { precio: e.promo_precio === null ? null : enDinero(e.promo_precio, e.moneda), en_que_consiste: e.promo_texto, ultimo_dia: e.promo_hasta } : "no hay promoción",
    se_puede_decir: e.se_puede_decir || "nada más que el nombre del equipo", no_decir: e.no_decir || null,
    quien_lo_recibe: A_QUIEN[segmento],
  }, null, 2);
}

const cadena = { type: "string" };
const ESQUEMA_COPYS = {
  type: "object", required: ["mensajes"],
  properties: { mensajes: { type: "array", items: { type: "object", required: ["enfoque", "cuerpo", "botones"], properties: { enfoque: { type: "string", enum: [...ENFOQUES] }, cuerpo: cadena, botones: { type: "array", items: cadena } } } } },
};
const FORMA_COPYS = z.object({ mensajes: z.array(z.object({ enfoque: z.enum(ENFOQUES), cuerpo: z.string().min(1), botones: z.array(z.string()) })).min(1) });
const ESQUEMA_REVISION = {
  type: "object", required: ["revisiones"],
  properties: {
    revisiones: {
      type: "array", items: {
        type: "object", required: ["mensaje", "hallazgos"],
        properties: { mensaje: { type: "integer" }, hallazgos: { type: "array", items: { type: "object", required: ["grave", "texto"], properties: { grave: { type: "boolean" }, texto: cadena } } } },
      },
    },
  },
};
const FORMA_REVISION = z.object({ revisiones: z.array(z.object({ mensaje: z.number(), hallazgos: z.array(z.object({ grave: z.boolean(), texto: z.string().min(1).max(500) })) })) });

export type Propuesta = Texto & { enfoque: Enfoque };
const ordenar = (m: z.output<typeof FORMA_COPYS>["mensajes"]): Propuesta[] =>
  ENFOQUES.flatMap((enfoque) => {
    const x = m.find((y) => y.enfoque === enfoque);
    return x ? [{ enfoque, cuerpo: x.cuerpo.replace(/\r/g, "").replace(/\n{3,}/g, "\n\n").trim(), botones: x.botones.map((b) => b.trim()).filter(Boolean).slice(0, 3) }] : [];
  });

/** Un mensaje por enfoque. Si alguno falla las comprobaciones, se pide corregirlo una vez. */
export async function redactar(ia: IA, usuario: string, e: Encargo): Promise<Propuesta[]> {
  const pedir = (texto: string) => ia.pedir({ uso: "copys", usuario }, { sistema: SISTEMA, texto, esquema: ESQUEMA_COPYS, forma: FORMA_COPYS });
  const base = `Datos:\n${datosDe(e)}\n\n${e.indicaciones ? `Indicaciones de quien lo pide:\n${e.indicaciones}\n\n` : ""}Escribe tres mensajes que no se parezcan entre sí, uno por enfoque:\n${ENFOQUES.map((x) => `- ${x}: ${QUE_ES[x]}`).join("\n")}`;
  const propuestas = ordenar((await pedir(base)).mensajes);
  const graves = (p: Propuesta) => revisar(p, e.equipo, e.hoy).filter((h) => h.grave);
  const malos = propuestas.filter((p) => graves(p).length);
  if (!malos.length) return propuestas;
  const arreglo = `${base}\n\nEstos mensajes tienen problemas. Devuelve solo estos, corregidos y con el mismo enfoque:\n${JSON.stringify(malos.map((p) => ({ ...p, problemas: graves(p).map((h) => h.texto) })), null, 2)}`;
  const corregidos = await pedir(arreglo).then((r) => ordenar(r.mensajes), () => []);
  return propuestas.map((p) => {
    const nuevo = malos.includes(p) ? corregidos.find((c) => c.enfoque === p.enfoque) : undefined;
    return nuevo && graves(nuevo).length < graves(p).length ? nuevo : p;
  });
}

/** Una segunda lectura, sin saber quién escribió los mensajes. Una lista de hallazgos por texto. */
export async function revisarConIA(ia: IA, usuario: string, e: Encargo, textos: Texto[]): Promise<(Hallazgo[] | null)[]> {
  const r = await ia.pedir({ uso: "revision", usuario }, {
    sistema: SISTEMA_REVISOR, esquema: ESQUEMA_REVISION, forma: FORMA_REVISION,
    texto: `Datos:\n${datosDe(e)}\n\nHoy es ${e.hoy}. La app agrega al final de cada mensaje cómo darse de baja y cambia ${VARIABLE} por el nombre: eso no es un problema.\n\nMensajes:\n${JSON.stringify(textos.map((t, i) => ({ mensaje: i + 1, cuerpo: t.cuerpo, botones: t.botones })), null, 2)}`,
  });
  return textos.map((_, i) => r.revisiones.find((x) => x.mensaje === i + 1)?.hallazgos ?? null);
}
