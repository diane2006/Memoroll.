create table if not exists public.memoroll (
 id uuid primary key default gen_random_uuid(),
 created_at timestamptz not null default now(),
 title text not null check (char_length(title) between 1 and 70),
 memory_date date not null,
 description text not null check (char_length(description) between 1 and 600),
 author text not null check (char_length(author) between 1 and 40),
 photo text not null check (char_length(photo) <= 1200000)
);
create index if not exists memoroll_feed on public.memoroll (created_at desc, id desc);
alter table public.memoroll enable row level security;
revoke all on table public.memoroll from public, anon, authenticated;
grant select, insert, delete on table public.memoroll to service_role;
