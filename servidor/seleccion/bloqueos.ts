import type postgres from "postgres";

type Sql = postgres.Sql<{}> | postgres.TransactionSql<{}>;
export interface BloqueoNuevo { telefono: string; origen: "persona" | "respuesta" | "importado"; detalle: string; nota: string | null }

/**
 * Marca teléfonos como No contactar para todos los números. Salen de la fila
 * y de la lista de inmediato; el siguiente cálculo completa la lista. Lo
 * importado no cambia lo que ya se sabía o decidió aquí.
 */
export async function bloquear(bd: Sql, hoy: string, nuevos: BloqueoNuevo[]): Promise<void> {
  const unicos = [...new Map(nuevos.map((b) => [b.telefono, b])).values()];
  if (!unicos.length) return;
  const filas = bd`jsonb_to_recordset(${bd.json(unicos as unknown as postgres.JSONValue)}::jsonb) as x(telefono text, origen text, detalle text, nota text)`;
  // Una sola instrucción: queda todo o nada aunque no haya transacción.
  await bd`
    with b as (
      insert into bloqueos (telefono, activo, origen, detalle, nota) select telefono, true, origen, detalle, nota from ${filas}
      on conflict (telefono) do update set activo = true, origen = excluded.origen, detalle = excluded.detalle, nota = excluded.nota, cambiado_en = now()
        where excluded.origen <> 'importado'
      returning telefono, detalle, nota
    ), fuera as (
      delete from lista_telefonos l using b where l.telefono = b.telefono and l.dia >= ${hoy}
    )
    update telefonos t set turno = null, adelantado = false, motivo = 'no_contactar', libre = null,
      razones = jsonb_build_array(jsonb_build_object('motivo', 'no_contactar', 'detalle', b.detalle, 'nota', b.nota, 'libre', null)) || t.razones
    from b where t.clave = b.telefono and t.motivo is distinct from 'no_contactar'`;
}
