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

テストとビルドには Node.js 22 以降を使います。npm、Google アカウント、デプロイ用の認証情報は不要です。リポジトリのルートで次のコマンドを実行してください。

```sh
node --test
node tools/release.cjs --apps-script
node --check private/apps-script.js
node tools/release.cjs
```

`private/apps-script.js` には正解が含まれます。参加者向けのファイルは `dist/` に生成されます。どちらもコミットしないでください。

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
