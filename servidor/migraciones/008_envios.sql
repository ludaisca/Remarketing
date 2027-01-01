-- Envíos de la lista del día, apagados hasta que un administrador los encienda,
-- y Colibly como otro camino para conectar números.

-- Una sola cuenta de Colibly. Su llave y el secreto de sus avisos van cifrados.
create table colibly (
  unica            boolean primary key default true check (unica),
  llave_cifrada    text not null,
  organizacion     text not null,
  -- Final de la dirección a la que Colibly manda los avisos.
  ruta             text not null unique,
  webhook          text,
  secreto_cifrado  text,
  ultimo_aviso_en  timestamptz,
  problema         text,
  conectada_en     timestamptz not null default now()
);

alter table numeros
  -- Por dónde salen y entran sus mensajes. Con Colibly, `id` es el del canal.
  add column via            text not null default 'meta' check (via in ('meta', 'colibly')),
  -- A qué esferas les escribe; vacío = a las que no tengan un número propio.
  add column esferas        text[] not null default '{}',
  add column por_dia        integer not null default 100 check (por_dia between 1 and 5000),
  -- Por qué dejó de enviar. Solo una persona lo vuelve a poner en marcha.
  add column detenido       text,
  add column detenido_en    timestamptz,
  -- Las fallas de antes de esta fecha ya no cuentan.
  add column reanudado_en   timestamptz not null default now(),
  add column espera_hasta   timestamptz,
  alter column app drop not null,
  alter column waba_id drop not null,
  add constraint numeros_de_meta check (via = 'colibly' or (app is not null and waba_id is not null));

-- El código con que Meta explica por qué falló.
alter table mensajes add column codigo integer;
create index on mensajes (telefono, fecha desc);

-- Desde cuándo sale en los envíos. null: nadie la ha elegido, así que no sale.
alter table plantillas add column usar_desde timestamptz;

-- Las plantillas aprobadas que ya existen en Colibly. Su API no deja crearlas.
create table plantillas_colibly (
  id          text primary key,
  nombre      text not null,
  idioma      text not null,
  categoria   text,
  cuerpo      text not null,
  -- Los huecos que hay que llenar: [{key, label, example}].
  campos      jsonb not null default '[]',
  -- Los números que la pueden mandar.
  canales     text[] not null default '{}',
  -- false si lleva imagen o tarjetas: la API de Colibly no las manda.
  enviable    boolean not null,
  -- false si dejó de estar aprobada.
  vigente     boolean not null default true,
  -- Lo que se decide aquí: a quién va y con qué se llena cada hueco.
  usar_desde  timestamptz,
  segmentos   text[] not null default '{}',
  -- null = para cualquier equipo.
  familia     text,
  valores     jsonb not null default '{}',
  leida_en    timestamptz not null default now()
);

create table ajustes_envios (
  unica          boolean primary key default true check (unica),
  encendido      boolean not null default false,
  encendido_por  text,
  encendido_en   timestamptz,
  hora_desde     smallint not null default 9 check (hora_desde between 7 and 20),
  hora_hasta     smallint not null default 18 check (hora_hasta between 8 and 21),
  -- Con este porcentaje de fallas en los últimos mensajes, el número se detiene.
  max_fallas     smallint not null default 30 check (max_fallas between 5 and 100),
  -- Con qué se saluda a quien no tiene un nombre que se pueda usar.
  sin_nombre     text not null default 'doctor(a)',
  check (hora_desde < hora_hasta)
);
insert into ajustes_envios default values;

-- Cada mensaje de campaña. Se aparta antes de mandarlo: si la app se corta a la
-- mitad, no se manda dos veces.
create table envios (
  id                 bigint generated always as identity primary key,
  dia                date not null,
  telefono           text not null,
  numero_id          text not null references numeros (id),
  plantilla          integer references plantillas (id),
  plantilla_colibly  text references plantillas_colibly (id),
  -- Su identificador en «mensajes», cuando lo aceptaron.
  mensaje            text,
  contacto_id        text not null,
  nombre             text,
  tipo               text not null,
  registro           jsonb not null,
  -- incierto: no hubo respuesta, así que pudo haber salido.
  estado             text not null default 'apartado' check (estado in ('apartado', 'enviado', 'rechazado', 'incierto')),
  codigo             integer,
  error              text,
  creado_en          timestamptz not null,
  unique (dia, telefono),
  check ((plantilla is null) <> (plantilla_colibly is null))
);
create index on envios (telefono, dia desc);
create index on envios (numero_id, creado_en desc);
create index on envios (mensaje) where mensaje is not null;
