import type { Bd } from "../bd.js";
import type { bloquear } from "../seleccion/bloqueos.js";

export type Sql = Parameters<typeof bloquear>[0];

/** Pone al día el renglón de la conversación con un mensaje que acaba de guardarse. */
export async function anotarEnChat(bd: Sql, m: { id: string; numero: string; telefono: string; nombre: string | null; entra: boolean; fecha: Date }): Promise<void> {
  await bd`
    insert into conversaciones as c (numero_id, telefono, nombre, ultimo, ultimo_en, entro_en, sin_leer, cambio_en)
    values (${m.numero}, ${m.telefono}, ${m.nombre}, ${m.id}, ${m.fecha}, ${m.entra ? m.fecha : null}, ${m.entra ? 1 : 0}, clock_timestamp())
    on conflict (numero_id, telefono) do update set
      nombre = coalesce(excluded.nombre, c.nombre),
      ultimo = case when excluded.ultimo_en >= c.ultimo_en then excluded.ultimo else c.ultimo end,
      ultimo_en = greatest(c.ultimo_en, excluded.ultimo_en),
      entro_en = greatest(c.entro_en, excluded.entro_en),
      -- Quien contesta ya leyó lo anterior.
      sin_leer = case when ${m.entra} then c.sin_leer + 1 else 0 end,
      cambio_en = clock_timestamp()`;
}

/** Algo cambió en el chat (entregado, leído, un archivo que llegó): las pantallas abiertas lo vuelven a leer. */
export async function tocarChat(bd: Sql, numero: string, telefono: string): Promise<void> {
  await bd`update conversaciones set cambio_en = clock_timestamp() where numero_id = ${numero} and telefono = ${telefono}`;
}

/** Guarda un mensaje que WhatsApp aceptó. */
export async function guardarSaliente(bd: Bd, m: {
  id: string; numero: string; telefono: string; tipo: string; texto: string | null; autor: string; fecha?: Date; prueba?: boolean; adjunto?: string | null; archivo?: string | null;
}): Promise<void> {
  // WhatsApp cuenta en segundos: con milésimas, lo que contesten enseguida quedaría antes.
  const fecha = new Date(Math.floor((m.fecha?.getTime() ?? Date.now()) / 1000) * 1000);
  await bd.begin(async (tx) => {
    // Colibly avisa de todo lo que sale y a veces llega antes que su respuesta: aquí se sabe quién lo mandó.
    await tx`
      insert into mensajes as m (id, numero_id, telefono, entra, tipo, texto, prueba, estado, fecha, autor, adjunto, archivo)
      values (${m.id}, ${m.numero}, ${m.telefono}, false, ${m.tipo}, ${m.texto}, ${m.prueba ?? false}, 'aceptado', ${fecha}, ${m.autor}, ${m.adjunto ?? null}, ${m.archivo ?? null})
      on conflict (id) do update set tipo = excluded.tipo, texto = excluded.texto, prueba = excluded.prueba, autor = excluded.autor`;
    await anotarEnChat(tx, { id: m.id, numero: m.numero, telefono: m.telefono, nombre: null, entra: false, fecha });
  });
}
