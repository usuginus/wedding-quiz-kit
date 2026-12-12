# 手動でクイズページを公開する

GitHub Pages を利用できない場合や、CI/CD を使わずに公開したい場合の手順です。

1. 手元の Repository を使います。まだダウンロードしていない場合は、[公式 Repository](https://github.com/usuginus/wedding-quiz-kit) の **Code → Download ZIP** から取得し、展開します。
2. [クイズを設定](../README.md#クイズを設定する)し、`index.html` をブラウザで開いて確認します。
3. [Node.js](https://nodejs.org/ja/download) 22 以降を用意します。最新の LTS 版をおすすめします。npm は不要です。

[Google Sheets と連携する](./google-sheets.md)場合は、先に連携ガイドの手順1と2を済ませ、取得した URL を `APPS_SCRIPT_ENDPOINT` に設定してください。集計しない場合は空欄（`""`）のままにします。

## 公開用ファイルを生成する

Terminal で `custom-content.js` があるフォルダに移動し、次のコマンドを実行します。

```sh
node --test
node tools/release.cjs
```

1. 画面に表示された `dist/<SHA-256>/`（`dist` の下にある英数字64文字のフォルダ）を開きます。**その中身だけ**を、HTTPS で配信できる静的サイトの公開先にアップロードします。`index.html` が公開先のトップページになるように配置します。
2. 公開先の URL をスマートフォンで開き、クイズが表示されることを確認します。

公開先に JavaScript や CSS を自動で書き換える機能がある場合は、無効にしてください。生成後にファイルの内容が変わると、ブラウザの整合性チェックに通らず、クイズが表示されないことがあります。

### リンクのプレビューに招待状の画像を表示する（任意）

手動で公開する場合は、ビルド時に `QUIZ_SITE_URL` で公開先の URL を指定します。例の URL を、クイズのトップページを置くフォルダの URL に置き換えてください。

```sh
QUIZ_SITE_URL=https://example.com/quiz/ node tools/release.cjs
```

URL を省略してもタイトルとアイコンは反映されます。GitHub Actions で公開する場合は GitHub Pages の URL を自動で取得します。

## 公開後にクイズを変更する

集計しない場合は、公開用ファイルを生成し直してサイトを更新するだけです。Google Sheets と連携している場合は、次の順で更新します。

1. `node tools/release.cjs --apps-script` を再実行し、生成した `private/apps-script.js` の内容で Apps Script のコードを更新します。
2. **デプロイ → デプロイの管理** から既存のウェブアプリを編集し、新しいバージョンを選んでデプロイします。[既存のデプロイを更新する](https://developers.google.com/apps-script/concepts/deployments?hl=ja)と、送信先の URL をそのまま使えます。
3. 公開用ファイルを生成し直し、表示されたフォルダの中身でサイトを更新します。前回 `QUIZ_SITE_URL` を指定した場合は、今回も同じ URL を指定してください。

正解やクイズの順番、受付条件を変更するときは、回答の受付を始める前に更新を済ませてください。

[動作を確認する](../README.md#動作を確認する) · [README に戻る](../README.md)
