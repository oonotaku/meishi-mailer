-- cards バケット: ログインユーザーは自分のフォルダ（{user_id}/...）にだけアップロードできる
--
-- ■ 既存ポリシーの確認（先に実行して結果を見ること）
--   select policyname, cmd, roles, permissive, qual, with_check
--   from pg_policies
--   where schemaname = 'storage' and tablename = 'objects'
--   order by cmd, policyname;
--
-- ポリシーは OR で評価されるため、下の INSERT ポリシーを足しただけでは制限にならない。
-- 既存の「バケット名だけを条件にした」ポリシーが残っていると、今までどおり誰のフォルダにも書ける。
-- 新しいコードのデプロイ後に、cards に関する次のポリシーを削除すること:
--   ・INSERT … このファイルのもの以外
--   ・SELECT / UPDATE / DELETE … すべて（閲覧は API の署名URL経由なので不要。
--     SELECT が残っていると、非公開バケットでも anon キーで一覧・ダウンロードできてしまう）
--   drop policy "<ポリシー名>" on storage.objects;
-- ※ デプロイ前に既存の INSERT を消すと、旧コード（バケット直下に保存）のアップロードが失敗する。

drop policy if exists "cards_insert_own_folder" on storage.objects;
create policy "cards_insert_own_folder"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'cards'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
