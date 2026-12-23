-- Community-synth schema.
-- The browser reads its own rows and the public final definition. Every write that matters
-- (assessment score, submissions, final definition) goes through an Edge Function with the service role,
-- so a member cannot set their own weight.

-- Candidates: one row per signed-in member, created on first sign-in and updated on each visit.
create table public.candidates (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  email text,
  provider text,
  avatar_url text,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  visits integer not null default 1
);

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.candidates (user_id, display_name, email, provider, avatar_url)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'),
    new.email,
    new.raw_app_meta_data ->> 'provider',
    coalesce(new.raw_user_meta_data ->> 'avatar_url', new.raw_user_meta_data ->> 'picture')
  )
  on conflict (user_id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Called by the page once per visit: logs the visit.
create or replace function public.touch_candidate() returns void
language sql security definer set search_path = public as $$
  update public.candidates set last_seen = now(), visits = visits + 1 where user_id = auth.uid();
$$;
revoke all on function public.touch_candidate() from public, anon;
grant execute on function public.touch_candidate() to authenticated;

-- Assessments: one per member, written by the submit-assessment function.
create table public.assessments (
  user_id uuid primary key references auth.users (id) on delete cascade,
  answers jsonb not null,
  score integer not null check (score between 0 and 100),
  weight numeric(4, 2) not null check (weight between 0.5 and 3),
  profile text not null,
  parts jsonb not null,
  patch_result text not null,
  created_at timestamptz not null default now()
);

-- Submissions: each text/tags/image input and the definition made from it.
create table public.submissions (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  text text not null default '',
  tags text[] not null default '{}',
  image_path text,
  status text not null default 'processing' check (status in ('processing', 'done', 'fallback')),
  definition jsonb,
  model text,
  error text,
  weight numeric(4, 2) not null,
  created_at timestamptz not null default now()
);
create index submissions_user_time on public.submissions (user_id, created_at desc);

-- Each member's latest definition, with their weight: the input of the merge.
create view public.latest_definitions with (security_invoker = true) as
  select distinct on (s.user_id) s.user_id, s.id as submission_id, s.definition, a.weight
  from public.submissions s join public.assessments a using (user_id)
  where s.definition is not null
  order by s.user_id, s.created_at desc;

-- Final definitions: a new version after every submission (and after a member deletes their data).
create table public.final_definitions (
  version bigint generated always as identity primary key,
  definition jsonb not null,
  contributors integer not null,
  total_weight numeric(8, 2) not null,
  trigger_submission bigint,
  created_at timestamptz not null default now()
);

alter table public.candidates enable row level security;
alter table public.assessments enable row level security;
alter table public.submissions enable row level security;
alter table public.final_definitions enable row level security;

create policy "own candidate row" on public.candidates for select to authenticated using (user_id = auth.uid());
create policy "own assessment" on public.assessments for select to authenticated using (user_id = auth.uid());
create policy "own submissions" on public.submissions for select to authenticated using (user_id = auth.uid());
create policy "final is public" on public.final_definitions for select to anon, authenticated using (true);

-- Image uploads: private bucket, each member writes and reads only their own folder (<user id>/...).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('submission-images', 'submission-images', false, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "upload own images" on storage.objects for insert to authenticated
  with check (bucket_id = 'submission-images' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "read own images" on storage.objects for select to authenticated
  using (bucket_id = 'submission-images' and (storage.foldername(name))[1] = auth.uid()::text);
