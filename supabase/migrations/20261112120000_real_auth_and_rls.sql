/*
  Real accounts, roles and per-user access.

  Replaces the open "USING (true)" policies from the first migration, which let any
  signed-in user read, change and delete every document.

  Roles (stored in profiles, not chosen at sign-in):
    Admin      everything, manages roles
    Executive  reads every folder, cannot upload or delete
    Manager    Marketing and Website folders only; uploads there; deletes own files
  The first account created becomes Admin; everyone after starts as Manager.
*/

-- ── profiles ───────────────────────────────────────────────────────────────
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null default '',
  role text not null default 'Manager' check (role in ('Admin', 'Executive', 'Manager')),
  department text,
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;

create or replace function public.app_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid()
$$;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name, role)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', ''),
          case when exists (select 1 from public.profiles) then 'Manager' else 'Admin' end);
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

drop policy if exists "profiles read" on public.profiles;
create policy "profiles read" on public.profiles for select to authenticated
  using (id = auth.uid() or public.app_role() = 'Admin');
drop policy if exists "profiles update self" on public.profiles;
create policy "profiles update self" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid() and role = public.app_role()); -- can't promote yourself
drop policy if exists "profiles admin update" on public.profiles;
create policy "profiles admin update" on public.profiles for update to authenticated
  using (public.app_role() = 'Admin') with check (public.app_role() = 'Admin');

-- ── folders (access matrix) ────────────────────────────────────────────────
create table if not exists public.folders (
  id text primary key,
  name text not null,
  parent_id text references public.folders(id),
  allowed_roles text[] not null
);
alter table public.folders enable row level security;
insert into public.folders (id, name, parent_id, allowed_roles) values
  ('marketing', 'Marketing', null, '{Executive,Admin,Manager}'),
  ('marketing-online', 'Online campaigns', 'marketing', '{Executive,Admin,Manager}'),
  ('financial', 'Finance', null, '{Executive,Admin}'),
  ('financial-invoices', 'Invoices', 'financial', '{Executive,Admin}'),
  ('website', 'Website', null, '{Executive,Admin,Manager}'),
  ('customers', 'Customers', null, '{Executive,Admin}')
on conflict (id) do update set allowed_roles = excluded.allowed_roles;
drop policy if exists "folders read" on public.folders;
create policy "folders read" on public.folders for select to authenticated using (true);

create or replace function public.can_see_folder(f text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.folders where id = f and public.app_role() = any(allowed_roles))
$$;

-- ── documents: add ownership and app fields ────────────────────────────────
alter table public.documents add column if not exists owner_id uuid references auth.users(id) on delete cascade default auth.uid();
alter table public.documents add column if not exists folder_id text references public.folders(id) default 'marketing-online';
alter table public.documents add column if not exists uploaded_by text not null default '';
alter table public.documents add column if not exists include_in_dashboard boolean not null default true;
alter table public.documents add column if not exists include_in_assistant boolean not null default true;
alter table public.documents add column if not exists is_sample boolean not null default false;
alter table public.documents alter column storage_path set default '';
create index if not exists documents_owner_idx on public.documents(owner_id);
create index if not exists documents_folder_idx on public.documents(folder_id);
create index if not exists document_data_doc_idx on public.document_data(document_id, row_index);

drop policy if exists "Users can view all documents" on public.documents;
drop policy if exists "Users can insert documents" on public.documents;
drop policy if exists "Users can update own documents" on public.documents;
drop policy if exists "Users can delete own documents" on public.documents;
create policy "documents read" on public.documents for select to authenticated
  using (public.can_see_folder(folder_id));
create policy "documents insert" on public.documents for insert to authenticated
  with check (owner_id = auth.uid() and public.app_role() in ('Admin', 'Manager') and public.can_see_folder(folder_id));
create policy "documents update" on public.documents for update to authenticated
  using (owner_id = auth.uid() or public.app_role() = 'Admin') with check (public.can_see_folder(folder_id));
create policy "documents delete" on public.documents for delete to authenticated
  using (owner_id = auth.uid() or public.app_role() = 'Admin');

-- ── document_data: follows its document ────────────────────────────────────
drop policy if exists "Users can view all document data" on public.document_data;
drop policy if exists "Users can insert document data" on public.document_data;
drop policy if exists "Users can delete document data" on public.document_data;
create policy "document_data read" on public.document_data for select to authenticated
  using (exists (select 1 from public.documents d where d.id = document_id and public.can_see_folder(d.folder_id)));
create policy "document_data insert" on public.document_data for insert to authenticated
  with check (exists (select 1 from public.documents d where d.id = document_id and d.owner_id = auth.uid()));

-- ── document_embeddings: same rule (kept for future semantic search) ───────
drop policy if exists "Users can view all embeddings" on public.document_embeddings;
drop policy if exists "Users can insert embeddings" on public.document_embeddings;
create policy "embeddings read" on public.document_embeddings for select to authenticated
  using (exists (select 1 from public.documents d where d.id = document_id and public.can_see_folder(d.folder_id)));
create policy "embeddings insert" on public.document_embeddings for insert to authenticated
  with check (exists (select 1 from public.documents d where d.id = document_id and d.owner_id = auth.uid()));

-- ── per-user settings ──────────────────────────────────────────────────────
create table if not exists public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade default auth.uid(),
  settings jsonb not null default '{}'::jsonb,
  dismissed text[] not null default '{}',
  updated_at timestamptz not null default now()
);
alter table public.user_settings enable row level security;
drop policy if exists "settings own" on public.user_settings;
create policy "settings own" on public.user_settings for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ── AI usage log (written by the ask function) ─────────────────────────────
create table if not exists public.ai_usage (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users(id) on delete set null,
  model text not null,
  input_tokens int not null,
  output_tokens int not null,
  created_at timestamptz not null default now()
);
alter table public.ai_usage enable row level security;
drop policy if exists "ai_usage insert own" on public.ai_usage;
create policy "ai_usage insert own" on public.ai_usage for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "ai_usage admin read" on public.ai_usage;
create policy "ai_usage admin read" on public.ai_usage for select to authenticated using (public.app_role() = 'Admin');

-- ── private storage for original files: <owner_id>/<document_id>/<file> ────
insert into storage.buckets (id, name, public) values ('documents', 'documents', false) on conflict (id) do update set public = false;
drop policy if exists "doc files insert own" on storage.objects;
create policy "doc files insert own" on storage.objects for insert to authenticated
  with check (bucket_id = 'documents' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "doc files read" on storage.objects;
create policy "doc files read" on storage.objects for select to authenticated
  using (bucket_id = 'documents' and exists (select 1 from public.documents d where d.storage_path = name and public.can_see_folder(d.folder_id)));
drop policy if exists "doc files delete" on storage.objects;
create policy "doc files delete" on storage.objects for delete to authenticated
  using (bucket_id = 'documents' and ((storage.foldername(name))[1] = auth.uid()::text or public.app_role() = 'Admin'));
