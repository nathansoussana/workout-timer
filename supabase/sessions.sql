-- Historique des séances : à exécuter une fois dans Supabase (SQL Editor).
-- N'ajoute qu'une table « sessions » ; ne touche pas à celle des entraînements.
begin;

create table public.sessions (
  user_id     uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  id          text        not null,
  finished_at timestamptz not null,
  workout_id  text,
  name        text        not null,
  secs        integer     not null check (secs >= 0),
  primary key (user_id, id)
);

-- chacun ne voit, n'ajoute et ne supprime que ses propres séances (elles ne se modifient pas)
alter table public.sessions enable row level security;
create policy "sessions: read own"   on public.sessions for select to authenticated using (user_id = (select auth.uid()));
create policy "sessions: add own"    on public.sessions for insert to authenticated with check (user_id = (select auth.uid()));
create policy "sessions: delete own" on public.sessions for delete to authenticated using (user_id = (select auth.uid()));
revoke all on public.sessions from anon, authenticated;
grant select, insert, delete on public.sessions to authenticated;

-- mise à jour en direct sur les autres appareils, suppressions comprises
alter table public.sessions replica identity full;
alter publication supabase_realtime add table public.sessions;

commit;
