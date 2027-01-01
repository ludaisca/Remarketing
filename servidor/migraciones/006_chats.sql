-- Conversaciones completas: archivos, respuestas escritas desde la app,
-- etiquetas y la opinión de la IA sobre cada persona.

-- Lo que mandan las personas y lo que se les manda. Va en la base por lo mismo
-- que las imágenes: entra en el mismo respaldo.
create table adjuntos (
  id         uuid primary key default gen_random_uuid(),
  mime       text not null,
  nombre     text,
  bytes      bytea not null,
  creado_en  timestamptz not null default now()
);
alter table adjuntos alter column bytes set storage external;

alter table mensajes
  -- Quién lo escribió, si salió de la app.
  add column autor          text,
  -- Con qué reaccionó la persona a este mensaje.
  add column reaccion       text,
  -- El archivo en Meta: se puede bajar durante 7 días.
  add column medio          text,
  add column archivo        text,
  add column adjunto        uuid references adjuntos (id),
  add column intentos       smallint not null default 0,
  add column transcripcion  text;
create index on mensajes (recibido_en) where medio is not null and adjunto is null;
create index on mensajes (adjunto) where adjunto is not null;

create table conversaciones (
  numero_id  text not null references numeros (id),
  telefono   text not null,
  -- Como se puso la persona en WhatsApp.
  nombre     text,
  ultimo     text not null references mensajes (id),
  ultimo_en  timestamptz not null,
  -- Última vez que escribió: desde ahí corren las 24 horas para contestarle.
  entro_en   timestamptz,
  sin_leer   integer not null default 0,
  cambio_en  timestamptz not null default now(),
  primary key (numero_id, telefono)
);
create index on conversaciones (ultimo_en desc);

insert into conversaciones (numero_id, telefono, nombre, ultimo, ultimo_en, entro_en)
select distinct on (m.numero_id, m.telefono) m.numero_id, m.telefono, x.nombre, m.id, m.fecha, x.entro_en
from mensajes m join (
  select numero_id, telefono, max(nombre) as nombre, max(fecha) filter (where entra) as entro_en from mensajes group by 1, 2
) x using (numero_id, telefono)
order by m.numero_id, m.telefono, m.fecha desc, m.id;

create table etiquetas (
  id      integer generated always as identity primary key,
  nombre  text not null,
  tono    smallint not null default 0 check (tono between 0 and 7)
);
create unique index on etiquetas (lower(nombre));

-- De la persona, no del chat: la sigue aunque escriba a otro número.
create table etiquetas_telefono (
  telefono  text not null,
  etiqueta  integer not null references etiquetas (id) on delete cascade,
  primary key (telefono, etiqueta)
);
create index on etiquetas_telefono (etiqueta);

create table calificaciones (
  numero_id      text not null,
  telefono       text not null,
  nivel          text not null check (nivel in ('descartado', 'frio', 'interesado', 'oportunidad', 'prioridad')),
  resumen        text not null,
  equipo         text,
  siguiente      text,
  -- Último mensaje de la persona que se tomó en cuenta.
  hasta          timestamptz not null,
  -- null: la hizo la app sola.
  pedida_por     text,
  calificada_en  timestamptz not null default now(),
  primary key (numero_id, telefono),
  foreign key (numero_id, telefono) references conversaciones (numero_id, telefono)
);

-- Lo que gasta sin que nadie lo pida nace apagado, y solo mira lo que llegue
-- después de encenderlo.
alter table ajustes_ia
  add column calificar_desde    timestamptz,
  add column transcribir_desde  timestamptz,
  add column criterio           text not null default '';
alter table consumos_ia drop constraint consumos_ia_uso_check;
alter table consumos_ia add constraint consumos_ia_uso_check check (uso in ('copys', 'revision', 'fondo', 'respuesta', 'calificar', 'transcribir'));
