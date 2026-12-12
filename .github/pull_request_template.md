<!-- タイトルは英語の Conventional Commits 形式でお願いします。例：fix: prevent duplicate submissions -->
<!-- 脆弱性の報告には SECURITY.md の非公開窓口を使ってください。 -->

## 変更の目的

<!-- どんな場面で誰が困っているか、関連する Issue があればその番号も書いてください。 -->

## 変更内容

<!-- 画面の変更があれば、サンプルデータで撮ったスクリーンショットを添えてください。 -->

## 確認したこと

<!-- 実行したテストや手元での確認手順、未確認の点を記載してください。該当しない項目は削除できます。 -->

- [ ] `node tools/check-policy.cjs`、`node --test`、`node tools/check-site.cjs` がすべて成功した
- [ ] `node tools/release.cjs --apps-script` と `node tools/release.cjs` でファイルを生成できた
- [ ] 差分や画像に個人情報、認証情報、本番の問題や正解、集計先の URL が含まれていない
- [ ] `private/` と `dist/` の生成物を commit していない
