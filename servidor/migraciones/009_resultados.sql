-- Resultados: qué pasó después de cada mensaje, y un grupo al que no se le
-- escribe a propósito para saber cuánto aporta escribirle.

alter table ajustes_envios
  -- A cuántas de cada 100 personas no se les manda. 0 = sin comparación.
  add column comparacion  smallint not null default 10 check (comparacion between 0 and 50),
  -- Con esto se sortea quién queda. Siempre sale lo mismo para el mismo teléfono.
  add column sal          text not null default gen_random_uuid()::text;

-- A quién le tocaba mensaje y no se le mandó.
create table comparacion (
  dia          date not null,
  telefono     text not null,
  -- El número que le habría escrito.
  numero_id    text not null references numeros (id),
  contacto_id  text not null,
  nombre       text,
  tipo         text not null,
  registro     jsonb not null,
  creado_en    timestamptz not null,
  primary key (dia, telefono)
);
create index on comparacion (telefono, dia desc);
