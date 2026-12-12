# 開発に参加する方へ

不具合の報告や機能の提案、ドキュメントの修正も歓迎します。参加にあたっては[行動規範](./CODE_OF_CONDUCT.md)をご一読ください。

結婚式で使う方は [README](./README.md) の **Use this template** から非公開リポジトリを作ってください。ここでは、キット本体の改善に参加する手順を説明します。

## 報告や提案をする

- [既存の Issue](https://github.com/usuginus/wedding-quiz-kit/issues) を検索し、同じ内容がなければ [新しい Issue](https://github.com/usuginus/wedding-quiz-kit/issues/new/choose) を作成してください。
- 不具合は、サンプル問題で再現できる手順、端末とブラウザ、期待した動作と実際の動作を添えてください。
- 大きな仕様変更は、実装前に Issue で相談すると方針を合わせやすくなります。小さな修正は直接プルリクエストを送れます。
- 正解や個人情報が漏れるなど、安全性に関わる問題は [SECURITY.md](./SECURITY.md) の手順で非公開でお知らせください。

## 手元で動かす

1. [本家リポジトリ](https://github.com/usuginus/wedding-quiz-kit) を Fork し、手元にクローンします。公開フォークでの動作確認にはサンプルデータを使ってください。
2. 最新の `main` から作業ブランチを作成します。
3. `custom-content.js` の `APPS_SCRIPT_ENDPOINT` が空欄のまま、`index.html` をブラウザで開きます。回答は外部に送信されません。

テストとビルドには Git と [`.node-version`](./.node-version) で指定した Node.js 26.15.0（LTS）を使います。npm、Google アカウント、デプロイ用の認証情報は不要です。リポジトリのルートで次のコマンドを実行してください。

```sh
node tools/check-policy.cjs
node --test
node tools/check-site.cjs
node tools/release.cjs --apps-script
node --check private/apps-script.js
node tools/release.cjs
```

`private/apps-script.js` には正解が含まれます。参加者向けのファイルは `dist/` に生成されます。どちらもコミットしないでください。

## CI で確認していること

- `check-policy.cjs` は、Git の管理対象と追跡前のファイル（無視したものを除く）を調べます。パッケージの追加や外部モジュールの読み込み、未確認のワークフローを見つけると停止します。
- `check-site.cjs` は、別々の一時ディレクトリでサイトと採点スクリプトを生成し、それぞれの内容が一致するか確認します。公開ファイルの一覧、問題の項目、読み込み先、改ざんの有無も調べます。手元の `dist/` と `private/` は書き換えません。
- 本家では CodeQL で JavaScript と GitHub Actions を解析します。テンプレートから作ったリポジトリで CodeQL を有効にする必要はありません。

### Node.js を更新するとき

[Node.js の公式リリース](https://nodejs.org/en/blog/release)で LTS のバージョンを確認し、`.node-version` とこのガイド、README を更新します。`.github/workflows/quiz.yml` の `sha256` には、そのリリースの `node-v<バージョン>-linux-x64.tar.xz` に対応する SHA-256 を指定してください。テストと GAS のデプロイで同じバイナリを使います。

手元でも同じバージョンに切り替えてから、次の手順でワークフローの変更を確認してください。

### ワークフローを変更するとき

`.github/workflows/quiz.yml` は、レビューした内容と照合しています。許可した Action のコミット SHA とバージョンの注記だけを変える場合は、照合用の値を更新する必要はありません。更新先の SHA が公式リリースと一致するかはレビューで確認してください。

それ以外の変更では、まず権限、Secrets を渡すステップ、デプロイ条件の差分を確認してください。問題がなければ `node tools/check-policy.cjs` が表示した SHA-256 を同ファイルの `approved` に反映し、変更理由をプルリクエストに書いてください。コメントや空白だけの変更でも照合用の値は変わります。

検査コードもプルリクエストで変更できます。外部通信やモジュールの読み込みは文字列から判定しているため、CI が通っても差分には必ず目を通してください。

## 変更するときの注意点

- 画面を変えたら、スマートフォンの幅でも、名前の入力から回答の見直し、提出まで操作できるか確認してください。
- 採点や送信処理を変えたら、正解が公開用ファイルに含まれないこと、再送しても二重に集計されないことをテストしてください。テストには架空のデータを使います。
- 外部サービスやパッケージを追加する提案には、導入の理由を添えてください。GitHub Actions はコミット SHA で固定しています。
- 差分やスクリーンショットに、本番の問題や正解、参加者の名前、集計先の URL、認証情報が含まれていないか確認してください。

## プルリクエストを送る

送信先は `usuginus/wedding-quiz-kit` の `main` です。変更の目的ごとにプルリクエストを分けてください。

- コミットメッセージとタイトルは英語の [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/) 形式にします。例は `fix: prevent duplicate submissions` や `docs: clarify setup instructions` です。
- 本文には変更の目的、確認したこと、未確認の点を日本語で書いてください。画面を変更した場合は、サンプルを使ったスクリーンショットがあると助かります。
- 初めての参加では、CI の開始にメンテナーの承認が必要な場合があります。プルリクエストから本番へのデプロイは行いません。

コードのライセンスは [MIT](./LICENSE) です。画像やフォントなどを追加する場合は、出典と利用条件を明記してください。
