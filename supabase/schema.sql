create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  project_name text not null check (char_length(project_name) between 1 and 100),
  original_request text not null default '',
  analysis_data jsonb not null default '{"review":null}'::jsonb,
  user_answers jsonb not null default '{}'::jsonb,
  answers_saved boolean not null default false,
  final_brief jsonb,
  status text not null default 'Draft'
    check (status in ('Draft', 'In Progress', 'Completed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Safe upgrades for databases created by an earlier BriefReady schema.
alter table public.projects
  add column if not exists user_answers jsonb;
alter table public.projects
  alter column user_answers set default '{}'::jsonb;
update public.projects
set user_answers = coalesce(analysis_data->'answers', '{}'::jsonb)
where user_answers is null;
alter table public.projects
  alter column user_answers set not null;

alter table public.projects
  add column if not exists answers_saved boolean;
alter table public.projects
  alter column answers_saved set default false;
update public.projects
set answers_saved = coalesce((analysis_data->>'answersSaved')::boolean, false)
where answers_saved is null;
alter table public.projects
  alter column answers_saved set not null;

create index if not exists projects_user_id_idx
  on public.projects (user_id);
create index if not exists projects_updated_at_idx
  on public.projects (updated_at desc);
create index if not exists projects_user_updated_at_idx
  on public.projects (user_id, updated_at desc);

alter table public.projects enable row level security;
grant select, insert, update, delete on public.projects to authenticated;
revoke all on public.projects from anon;

drop policy if exists "Users can read their own projects" on public.projects;
create policy "Users can read their own projects"
  on public.projects for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can create their own projects" on public.projects;
create policy "Users can create their own projects"
  on public.projects for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update their own projects" on public.projects;
create policy "Users can update their own projects"
  on public.projects for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete their own projects" on public.projects;
create policy "Users can delete their own projects"
  on public.projects for delete
  to authenticated
  using ((select auth.uid()) = user_id);

create or replace function public.set_project_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists set_projects_updated_at on public.projects;
create trigger set_projects_updated_at
  before update on public.projects
  for each row execute function public.set_project_updated_at();

create table if not exists public.project_shares (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null unique references public.projects (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  status text not null default 'Shared'
    check (status in ('Not Shared', 'Shared', 'Awaiting Feedback', 'Changes Requested', 'Approved')),
  approval_status text not null default 'Awaiting Feedback'
    check (approval_status in ('Awaiting Feedback', 'Changes Requested', 'Approved')),
  feedback text not null default '' check (char_length(feedback) <= 5000),
  shared_at timestamptz not null default now(),
  first_viewed_at timestamptz,
  feedback_submitted_at timestamptz,
  approved_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists project_shares_owner_id_idx
  on public.project_shares (owner_id);
create index if not exists project_shares_status_idx
  on public.project_shares (owner_id, status);

alter table public.project_shares enable row level security;
grant select, insert, update, delete on public.project_shares to authenticated;
revoke all on public.project_shares from anon;

drop policy if exists "Owners can read their project shares" on public.project_shares;
create policy "Owners can read their project shares"
  on public.project_shares for select
  to authenticated
  using (
    (select auth.uid()) = owner_id
    and exists (
      select 1 from public.projects
      where projects.id = project_shares.project_id
        and projects.user_id = (select auth.uid())
    )
  );

drop policy if exists "Owners can create their project shares" on public.project_shares;
create policy "Owners can create their project shares"
  on public.project_shares for insert
  to authenticated
  with check (
    (select auth.uid()) = owner_id
    and exists (
      select 1 from public.projects
      where projects.id = project_shares.project_id
        and projects.user_id = (select auth.uid())
    )
  );

drop policy if exists "Owners can update their project shares" on public.project_shares;
create policy "Owners can update their project shares"
  on public.project_shares for update
  to authenticated
  using (
    (select auth.uid()) = owner_id
    and exists (
      select 1 from public.projects
      where projects.id = project_shares.project_id
        and projects.user_id = (select auth.uid())
    )
  )
  with check (
    (select auth.uid()) = owner_id
    and exists (
      select 1 from public.projects
      where projects.id = project_shares.project_id
        and projects.user_id = (select auth.uid())
    )
  );

drop policy if exists "Owners can revoke their project shares" on public.project_shares;
create policy "Owners can revoke their project shares"
  on public.project_shares for delete
  to authenticated
  using (
    (select auth.uid()) = owner_id
    and exists (
      select 1 from public.projects
      where projects.id = project_shares.project_id
        and projects.user_id = (select auth.uid())
    )
  );

create or replace function public.set_project_share_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists set_project_shares_updated_at on public.project_shares;
create trigger set_project_shares_updated_at
  before update on public.project_shares
  for each row execute function public.set_project_share_updated_at();

create or replace function public.get_shared_project(p_token_hash text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  share_id uuid;
  share_status text;
  result jsonb;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    return null;
  end if;

  select shares.id, shares.status
    into share_id, share_status
  from public.project_shares as shares
  join public.projects as projects on projects.id = shares.project_id
  where shares.token_hash = p_token_hash
    and shares.revoked_at is null
    and shares.status <> 'Not Shared'
    and projects.final_brief is not null;

  if share_id is null then
    return null;
  end if;

  if share_status = 'Shared' then
    update public.project_shares
    set status = 'Awaiting Feedback',
        first_viewed_at = coalesce(first_viewed_at, now())
    where id = share_id;
    share_status := 'Awaiting Feedback';
  else
    update public.project_shares
    set first_viewed_at = coalesce(first_viewed_at, now())
    where id = share_id and first_viewed_at is null;
  end if;

  select jsonb_build_object(
    'projectName', projects.project_name,
    'brief', projects.final_brief,
    'collaborationStatus', shares.status,
    'approvalStatus', shares.approval_status,
    'feedback', shares.feedback,
    'sharedAt', shares.shared_at,
    'feedbackSubmittedAt', shares.feedback_submitted_at,
    'approvedAt', shares.approved_at
  )
    into result
  from public.project_shares as shares
  join public.projects as projects on projects.id = shares.project_id
  where shares.id = share_id;

  return result;
end;
$$;

create or replace function public.submit_shared_project_feedback(
  p_token_hash text,
  p_feedback text,
  p_action text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  updated_status text;
  submitted_at timestamptz := now();
begin
  if p_token_hash is null
    or p_feedback is null
    or p_action is null
    or p_token_hash !~ '^[0-9a-f]{64}$'
    or p_action not in ('feedback', 'request_changes', 'approve')
    or (p_action <> 'approve' and char_length(trim(p_feedback)) < 1)
    or char_length(p_feedback) > 5000 then
    return null;
  end if;

  updated_status := case p_action
    when 'approve' then 'Approved'
    when 'request_changes' then 'Changes Requested'
    else 'Awaiting Feedback'
  end;

  update public.project_shares
  set feedback = trim(p_feedback),
      status = updated_status,
      approval_status = case p_action
        when 'approve' then 'Approved'
        when 'request_changes' then 'Changes Requested'
        else 'Awaiting Feedback'
      end,
      feedback_submitted_at = submitted_at,
      approved_at = case when p_action = 'approve' then submitted_at else null end
  where token_hash = p_token_hash
    and revoked_at is null
    and status <> 'Not Shared'
    and exists (
      select 1
      from public.projects
      where projects.id = project_shares.project_id
        and projects.final_brief is not null
    );

  if not found then
    return null;
  end if;

  return jsonb_build_object(
    'collaborationStatus', updated_status,
    'approvalStatus', updated_status,
    'feedbackSubmittedAt', submitted_at,
    'approvedAt', case when p_action = 'approve' then submitted_at else null end
  );
end;
$$;

revoke all on function public.get_shared_project(text) from public, anon, authenticated;
grant execute on function public.get_shared_project(text) to anon, authenticated;
revoke all on function public.submit_shared_project_feedback(text, text, text)
  from public, anon, authenticated;
grant execute on function public.submit_shared_project_feedback(text, text, text)
  to anon, authenticated;

notify pgrst, 'reload schema';
