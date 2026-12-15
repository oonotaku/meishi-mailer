-- encounters バケット（交流写真）を非公開にする
--
-- ※ 必ず新しいコードのデプロイ後に実行すること。旧コードは公開URLで写真を表示しているため、先に実行すると表示されなくなる。
--
-- ■ 既存ポリシーの確認（先に実行して結果を見ること）
--   select policyname, cmd, roles, permissive, qual, with_check
--   from pg_policies
--   where schemaname = 'storage' and tablename = 'objects'
--   order by cmd, policyname;
--
-- encounters には「public SELECT」と「authenticated INSERT」のポリシーがあるはず（CLAUDE.md の記載）。
-- public SELECT が残っていると、バケットを非公開にしても anon キーで一覧・ダウンロードできてしまう。
-- このファイルの実行後、encounters に関する次のポリシーを削除すること:
--   ・INSERT … このファイルのもの以外
--   ・SELECT / UPDATE / DELETE … すべて（閲覧は API の署名URL経由なので不要）
--   drop policy "<ポリシー名>" on storage.objects;

update storage.buckets set public = false where id = 'encounters';

drop policy if exists "encounters_insert_own_folder" on storage.objects;
create policy "encounters_insert_own_folder"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'encounters'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
