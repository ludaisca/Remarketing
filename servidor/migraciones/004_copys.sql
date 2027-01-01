-- Equipos que se promueven, mensajes que se preparan con ellos y las
-- plantillas que se mandan a revisión de Meta.

-- Van en la base y no en un volumen: son pocas y entran en el mismo respaldo.
create table imagenes (
  id         uuid primary key default gen_random_uuid(),
  mime       text not null check (mime in ('image/jpeg', 'image/png')),
  ancho      integer not null,
  alto       integer not null,
  bytes      bytea not null,
  huella     text not null unique,
  creada_en  timestamptz not null default now()
);
alter table imagenes alter column bytes set storage external;

create table empresas (
  id         integer generated always as identity primary key,
  nombre     text not null unique,
  logo       uuid references imagenes (id),
  -- Color de marca, para los artes.
  color      text not null default '#0b5d73' check (color ~ '^#[0-9a-f]{6}$'),
  creada_en  timestamptz not null default now()
);

create table equipos (
  id              integer generated always as identity primary key,
  -- Como se le dice al médico: "ultrasonido portátil EBit 50".
  nombre          text not null,
  familia         text,
  sku             text,
  moneda          text not null default 'MXN' check (moneda in ('MXN', 'USD')),
  precio          numeric(12, 2) check (precio > 0),
  promo_precio    numeric(12, 2) check (promo_precio > 0),
  promo_texto     text,
  -- Último día en que vale la promoción.
  promo_hasta     date,
  -- Lo único que un mensaje puede afirmar, y lo que no debe decir.
  se_puede_decir  text not null default '',
  no_decir        text not null default '',
  fotos           uuid[] not null default '{}',
  activo          boolean not null default true,
  actualizado_en  timestamptz not null default now(),
  check (promo_hasta is not null or (promo_precio is null and promo_texto is null))
);

create table copys (
  id              integer generated always as identity primary key,
  empresa         integer not null references empresas (id),
  equipo          integer not null references equipos (id),
  segmento        text not null check (segmento in ('lead', 'cotizado', 'negociacion', 'cliente')),
  -- Con qué abre: precio, uso o pregunta. Sirve para comparar después.
  enfoque         text not null check (enfoque in ('precio', 'uso', 'pregunta')),
  cuerpo          text not null,
  botones         jsonb not null,
  imagen          uuid references imagenes (id),
  origen          text not null check (origen in ('ia', 'persona')),
  -- Lo que encontró la IA al revisar este texto; null si no se ha revisado.
  revision        jsonb,
  archivado       boolean not null default false,
  creado_por      text not null,
  creado_en       timestamptz not null default now(),
  actualizado_en  timestamptz not null default now()
);

create table plantillas (
  id            integer generated always as identity primary key,
  copy          integer not null references copys (id),
  app           integer not null references meta_apps (id),
  waba_id       text not null,
  nombre        text not null,
  idioma        text not null default 'es_MX',
  meta_id       text not null unique,
  -- Como lo escribe Meta: PENDING, APPROVED, REJECTED, PAUSED, DISABLED…
  estado        text not null,
  categoria     text,
  motivo        text,
  calidad       text,
  enviada_por   text not null,
  enviada_en    timestamptz not null default now(),
  revisada_en   timestamptz not null default now(),
  unique (waba_id, nombre, idioma)
);
create index on plantillas (copy);

-- Una sola llave de Google para textos e imágenes.
create table ajustes_ia (
  unica          boolean primary key default true check (unica),
  llave_cifrada  text,
  tope_usd       numeric(8, 2) not null default 20 check (tope_usd >= 0)
);
insert into ajustes_ia default values;

create table consumos_ia (
  id          bigint generated always as identity primary key,
  fecha       timestamptz not null default now(),
  uso         text not null check (uso in ('copys', 'revision', 'fondo')),
  modelo      text not null,
  entrada     integer not null default 0,
  salida      integer not null default 0,
  costo_usd   numeric(10, 5) not null,
  usuario     text not null
);
create index on consumos_ia (fecha);
