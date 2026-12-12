# Contributing

不具合の報告や機能の提案、ドキュメントの修正も歓迎します。参加する前に [Code of Conduct](./CODE_OF_CONDUCT.md) をご確認ください。

結婚式でクイズを使う方は、[README の手順](./README.md#新郎新婦にまつわるクイズを作成する)に沿って **Use this template** をお使いください。キット本体の改善に参加する場合は、以下の手順で進めます。

## Issues

- [既存の Issue](https://github.com/usuginus/wedding-quiz-kit/issues) を検索し、同じ内容がなければ [新しい Issue](https://github.com/usuginus/wedding-quiz-kit/issues/new/choose) を作成してください。
- 不具合を報告するときは、サンプルの問題で再現する手順、使った端末とブラウザ、期待した動作と実際の動作を添えてください。
- 大きな仕様変更は、実装前に Issue で相談すると方針を合わせやすくなります。小さな修正なら、直接 Pull Request（PR）を送っても構いません。
- 正解や個人情報が漏れるおそれがある場合は、[非公開の窓口](./SECURITY.md)からお知らせください。

## 開発環境のセットアップ

1. [公式 Repository](https://github.com/usuginus/wedding-quiz-kit) の **Fork** から自分のアカウントにコピーし、手元に clone します。動作確認にはサンプルデータを使ってください。
2. 最新の `main` から作業用の branch を作成します。
3. `custom-content.js` の `APPS_SCRIPT_ENDPOINT` が空欄であることを確認し、`index.html` をブラウザで開きます。回答は外部に送信されません。

テストとビルドには Git と Node.js 22 以降を使います。Node.js は最新の LTS 版をおすすめします。npm、Google アカウント、デプロイ用の認証情報は不要です。Repository のルートで次のコマンドを実行してください。

```sh
node tools/check-policy.cjs
node --test
node tools/check-site.cjs
node tools/release.cjs --apps-script
node --check private/apps-script.js
node tools/release.cjs
```

`private/apps-script.js` には正解が含まれます。参加者向けのファイルは `dist/` に生成されます。どちらも commit しないでください。

### JavaScript や CSS の読み込みを変更するとき

対象の HTML では、次のように `src` または `href` の直後に半角スペースを1つ空けて `data-sri>` と書きます。ビルド時に `data-sri` を SHA-384 の `integrity` 属性に置き換えます。

```html
<link rel="stylesheet" href="styles.css" data-sri>
<script src="js/app.js" data-sri></script>
```

ファイルを追加・削除するときは、`tools/release.cjs` の `pageResources` と `tools/check-site.cjs` の公開ファイル一覧も更新してください。

## CI

- `check-policy.cjs` は、Git で管理しているファイルと、まだ追加していないファイルを調べます。Git の除外設定に該当する未追跡ファイルは対象外です。パッケージの追加や外部モジュールの読み込み、未確認のワークフローを見つけると停止します。
- `check-site.cjs` は、別々の一時ディレクトリでサイトと採点スクリプトを生成し、それぞれの内容が一致するか確認します。公開ファイルの一覧、問題の項目、読み込み先、改ざんの有無も調べます。手元の `dist/` と `private/` は書き換えません。
- 公式 Repository では CodeQL で JavaScript と GitHub Actions を解析します。デモ用のビルドでは、回答の送信先が空欄で、QR コードを含まないことも確認します。

### GitHub Actions のワークフローを変更するとき

[`Test / Build / Deploy`](./.github/workflows/quiz.yml) の定義は、レビュー済みの内容と照合しています。許可した Action の commit SHA とバージョンの注記だけを変える場合は、照合用の値を更新する必要はありません。更新先の SHA が公式リリースと一致するかはレビューで確認してください。

それ以外の変更では、まず権限、Secrets を渡すステップ、デプロイ条件の差分を確認してください。問題がなければ `node tools/check-policy.cjs` が表示した SHA-256 を同ファイルの `approved` に反映し、変更理由を PR の本文に書いてください。コメントや空白だけの変更でも照合用の値は変わります。

外部通信やモジュールの読み込みは文字列から判定しています。CI が通っても、検査コード自体の変更を含めて差分に目を通してください。

## 変更するときの注意点

- 画面を変えたら、スマートフォンの幅でも、名前の入力から回答の見直し、提出まで操作できるか確認してください。
- 採点や送信処理を変えたら、正解が公開用ファイルに含まれないこと、再送しても二重に集計されないことをテストしてください。テストには架空のデータを使います。
- 外部サービスやパッケージを追加する提案には、導入の理由を添えてください。GitHub Actions は commit SHA で固定しています。
- 差分やスクリーンショットに、本番の問題や正解、参加者の名前、集計先の URL、認証情報が含まれていないか確認してください。

## Pull Requests

PR の base branch には `usuginus/wedding-quiz-kit` の `main` を選びます。変更の目的が複数ある場合は、目的ごとに PR を分けてください。

- commit message と PR のタイトルは、[Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/) に沿って英語で書きます。例は `fix: prevent duplicate submissions` や `docs: clarify setup instructions` です。
- 本文には変更の目的、確認したこと、未確認の点を日本語で書いてください。画面を変更した場合は、サンプルを使ったスクリーンショットがあると助かります。
- 初回の PR では、CI の実行にメンテナーの承認が必要な場合があります。PR の時点ではデプロイしません。

コードには [MIT License](./LICENSE) を適用しています。画像やフォントなどを追加する場合は、出典と利用条件を明記してください。
