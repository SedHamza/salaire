-- Server side of the sync: one encrypted copy, reachable only with the secret code.
-- The table is closed to everybody; the three functions below are the only way in.
create table public.vault (
  id int primary key default 1 check (id = 1),
  code bytea not null,
  rev bigint not null,
  blob text not null check (length(blob) < 3000000),
  at timestamptz not null default now()
);
alter table public.vault enable row level security;
revoke all on public.vault from public, anon, authenticated;

create function public.sync_get(p_code text, p_rev bigint) returns json
language sql stable security definer set search_path = '' as $$
  select json_build_object('rev', rev, 'blob', case when rev = p_rev then null else blob end)
  from public.vault where code = sha256(convert_to(p_code, 'UTF8'));
$$;

-- Saves only on top of the version the device has already seen, so nobody's change is overwritten.
create function public.sync_put(p_code text, p_rev bigint, p_blob text) returns json
language plpgsql security definer set search_path = '' as $$
declare h bytea := sha256(convert_to(p_code, 'UTF8')); r bigint;
begin
  if length(p_code) < 20 then return json_build_object('ok', false); end if;
  if p_rev = 0 then
    insert into public.vault (code, rev, blob) values (h, 1, p_blob) on conflict do nothing returning rev into r;
  else
    update public.vault set rev = rev + 1, blob = p_blob, at = now() where code = h and rev = p_rev returning rev into r;
  end if;
  return json_build_object('ok', r is not null, 'rev', r);
end $$;

create function public.sync_drop(p_code text) returns boolean
language sql security definer set search_path = '' as $$
  with d as (delete from public.vault where code = sha256(convert_to(p_code, 'UTF8')) returning 1) select exists (select 1 from d);
$$;

revoke all on function public.sync_get(text, bigint), public.sync_put(text, bigint, text), public.sync_drop(text) from public, authenticated;
grant execute on function public.sync_get(text, bigint), public.sync_put(text, bigint, text), public.sync_drop(text) to anon;
