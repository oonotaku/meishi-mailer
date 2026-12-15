-- 全アクセスは API ルート（service role）経由のため、ポリシーなしで RLS を有効化する
alter table public.encounters enable row level security;
alter table public.profile_affiliations enable row level security;
alter table public.profile_blocks enable row level security;
