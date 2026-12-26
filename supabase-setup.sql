-- 하루집: 기기 간 연동용 표 만들기
-- Supabase > SQL Editor 에 전체를 붙여넣고 Run 을 누르세요.
-- 새 표(haru_items) 하나만 추가합니다. 기존 표는 건드리지 않으며, 여러 번 실행해도 안전합니다.

create table if not exists public.haru_items (
  user_id    uuid        not null default auth.uid() references auth.users(id) on delete cascade,
  id         text        not null,
  kind       text        not null,
  data       jsonb       not null default '{}'::jsonb,
  updated_at bigint      not null,
  deleted    boolean     not null default false,
  synced_at  timestamptz not null default clock_timestamp(),
  primary key (user_id, id)
);

create index if not exists haru_items_sync_idx on public.haru_items (user_id, synced_at);

-- 로그인한 본인의 기록만 읽고 쓸 수 있게 잠금
alter table public.haru_items enable row level security;

drop policy if exists "haru_items_own" on public.haru_items;
create policy "haru_items_own" on public.haru_items
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

revoke all on public.haru_items from anon;
grant select, insert, update on public.haru_items to authenticated;

-- 두 기기에서 같은 항목을 고치면 더 나중에 고친 쪽을 남김
create or replace function public.haru_items_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.updated_at < old.updated_at then
    new := old;
  end if;
  new.synced_at := clock_timestamp();
  return new;
end $$;

drop trigger if exists haru_items_touch on public.haru_items;
create trigger haru_items_touch before insert or update on public.haru_items
  for each row execute function public.haru_items_touch();

-- 다른 기기에 바로 반영되도록 실시간 알림 켜기
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'haru_items') then
    alter publication supabase_realtime add table public.haru_items;
  end if;
end $$;
