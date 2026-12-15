-- Eén rij per speltafel. De server schrijft met de service-sleutel; schermen lezen via de API
-- en krijgen updates via Realtime broadcast op kanaal room:<code>.
create table if not exists public.rooms (
  code text primary key,
  version integer not null default 0,
  state jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.rooms enable row level security;
-- Geen policies: alleen de service-sleutel (server) mag lezen en schrijven.

-- Oude tafels opruimen kan met:
-- delete from public.rooms where updated_at < now() - interval '7 days';
