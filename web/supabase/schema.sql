create table if not exists public.tournaments (
  id text primary key,
  room text not null check (room in ('GGPoker', 'ACR', 'WPT', 'PokerStars', '888poker', 'PartyPoker', 'CoinPoker', 'RedStar', 'PPPoker', 'Suprema', '7K Poker', 'ChampionPoker', 'KKPoker', 'PokerKing', 'Ignition', 'YaPoker', 'BetOnline', 'TigerGaming')),
  name text not null,
  start_at timestamptz not null,
  guaranteed_usd numeric,
  password text,
  password_status text not null check (password_status in ('available', 'pending', 'none', 'unknown')),
  password_available_at timestamptz,
  source_name text not null,
  source_url text not null,
  updated_at timestamptz not null
);

alter table public.tournaments add column if not exists password_available_at timestamptz;

alter table public.tournaments drop constraint if exists tournaments_room_check;
alter table public.tournaments add constraint tournaments_room_check
  check (room in ('GGPoker', 'ACR', 'WPT', 'PokerStars', '888poker', 'PartyPoker', 'CoinPoker', 'RedStar', 'PPPoker', 'Suprema', '7K Poker', 'ChampionPoker', 'KKPoker', 'PokerKing', 'Ignition', 'YaPoker', 'BetOnline', 'TigerGaming'));

create index if not exists tournaments_start_at_idx on public.tournaments (start_at);
alter table public.tournaments enable row level security;

create table if not exists public.alert_deliveries (
  id uuid primary key default gen_random_uuid(),
  tournament_id text not null references public.tournaments (id) on delete cascade,
  lead_minutes integer not null,
  status text not null check (status in ('pending', 'sent')),
  sent_at timestamptz,
  telegram_message_id bigint,
  created_at timestamptz not null default now(),
  unique (tournament_id, lead_minutes)
);

create index if not exists alert_deliveries_tournament_idx
  on public.alert_deliveries (tournament_id, lead_minutes);
alter table public.alert_deliveries enable row level security;

grant usage on schema public to service_role;
grant all privileges on table public.tournaments, public.alert_deliveries to service_role;
