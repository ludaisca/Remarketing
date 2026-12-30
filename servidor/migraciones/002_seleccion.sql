-- Selección: a quién se le escribiría cada día y por qué los demás quedan
-- fuera. Todavía no se envía nada.

create table ajustes (
  id                 smallint primary key default 1 check (id = 1),
  por_dia            integer not null default 2000 check (por_dia between 50 and 5000),
  -- null = siempre; 0 = no se toma en cuenta.
  meses_ya_compro    smallint check (meses_ya_compro between 0 and 60),
  meses_no_interesa  smallint check (meses_no_interesa between 0 and 60),
  -- Leads con más meses que estos van al final. null = orden de la metodología.
  meses_lead_viejo   smallint check (meses_lead_viejo between 1 and 120),
  -- Equipos que se adelantan en la fila.
  enfoque            text[] not null default '{}'
);
insert into ajustes (id) values (1);

create table calculos (
  id               integer generated always as identity primary key,
  estado           text not null default 'pendiente' check (estado in ('pendiente', 'en_curso', 'terminado', 'fallido')),
  dia              date,
  -- Qué tan completos estaban los datos al calcular.
  contactos_desde  date,
  notas_desde      date,
  datos_hasta      date,
  ajustes          jsonb,
  resumen          jsonb,
  avance           smallint not null default 0,
  error            text,
  creado_en        timestamptz not null default now(),
  iniciado_en      timestamptz,
  terminado_en     timestamptz
);
create unique index un_calculo_en_espera on calculos ((true)) where estado = 'pendiente';

-- clave: el teléfono de diez dígitos, o "c:<id>" si el contacto no tiene uno
-- válido. Así cada contacto descargado aparece en alguna fila.
create table claves (
  contacto_id  text primary key,
  clave        text not null,
  problema     text,
  alterno      boolean not null default false
);
create index on claves (clave);

-- Una fila por clave. Solo se conserva el último cálculo terminado.
create table telefonos (
  calculo_id   integer not null references calculos (id),
  clave        text not null,
  telefono     text,
  contacto_id  text not null,
  nombre       text,
  contactos    integer not null,
  tipo         text not null check (tipo in ('lead', 'oportunidad', 'cliente')),
  registro     jsonb not null,
  familia      text,
  esfera       text,
  dia          date,
  -- Lugar en la fila; null si queda fuera.
  turno        smallint,
  adelantado   boolean not null default false,
  motivo       text,
  razones      jsonb not null default '[]',
  libre        date,
  primary key (calculo_id, clave)
);
create index on telefonos (calculo_id, adelantado desc, turno, dia desc nulls last, clave) where turno is not null;
create index on telefonos (calculo_id, motivo, dia desc nulls last, clave) where turno is null;

-- Quien pidió no ser contactado. Es permanente aunque la nota desaparezca de
-- Limenka; solo una persona lo quita, y entonces activo queda en false.
create table bloqueos (
  telefono     text primary key,
  activo       boolean not null,
  origen       text not null check (origen in ('nota', 'persona')),
  detalle      text not null,
  nota         text,
  cambiado_en  timestamptz not null default now()
);

-- La lista de cada día hábil. Volver a calcular el mismo día la reemplaza.
create table listas (
  dia         date primary key,
  calculo_id  integer not null,
  creada_en   timestamptz not null default now()
);
create table lista_telefonos (
  dia          date not null references listas (dia) on delete cascade,
  telefono     text not null,
  posicion     integer not null,
  contacto_id  text not null,
  nombre       text,
  tipo         text not null,
  registro     jsonb not null,
  turno        smallint not null,
  primary key (dia, telefono),
  unique (dia, posicion)
);

create table revisiones (
  id         integer generated always as identity primary key,
  origen     text not null check (origen in ('lista', 'fila', 'fuera')),
  dia        date not null,
  creada_en  timestamptz not null default now()
);
-- Guarda la decisión como estaba al sacar la muestra.
create table revision_casos (
  revision_id  integer not null references revisiones (id) on delete cascade,
  posicion     integer not null,
  clave        text not null,
  nombre       text,
  decision     jsonb not null,
  veredicto    text check (veredicto in ('bien', 'mal')),
  comentario   text,
  revisado_en  timestamptz,
  primary key (revision_id, posicion),
  unique (revision_id, clave)
);
