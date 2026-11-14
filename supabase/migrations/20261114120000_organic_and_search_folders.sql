-- Organic social posts and Search Console exports get their own folders (same access as Marketing / Website).
insert into public.folders (id, name, parent_id, allowed_roles) values
  ('marketing-organic', 'Organic social', 'marketing', '{Executive,Admin,Manager}'),
  ('website-search', 'Search Console', 'website', '{Executive,Admin,Manager}')
on conflict (id) do update set name = excluded.name, allowed_roles = excluded.allowed_roles;
update public.folders set name = 'Paid campaigns' where id = 'marketing-online';
