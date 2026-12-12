# GitHub Actions での公開とトラブルシューティング

[初回の公開手順](../README.md#クイズページを公開する)を済ませたら、**Actions → Test / Build / Deploy** で実行結果を確認できます。PR ではテストとビルドを行います。Pages を有効にしている場合、同じ Repository 内の PR では公開元と回答の送信先も確認します。GAS の更新とクイズページの公開は `main` でのみ実行します。

## 公開方法を確認する

非公開の Repository では、**Settings → Pages → Source** と `custom-content.js` の `APPS_SCRIPT_ENDPOINT` に応じて、`main` の更新時に実行する処理が決まります。

| Pages の公開元 | `APPS_SCRIPT_ENDPOINT` | テストとビルドの成功後 |
| --- | --- | --- |
| 未設定 | 任意 | そのまま終了 |
| **GitHub Actions** | 空欄（`""`） | クイズページを公開 |
| **GitHub Actions** | [Google Sheets との連携](./google-sheets.md)で取得した `/exec` の URL | GAS の更新に成功してからクイズページを公開 |

> [!IMPORTANT]
> **Deploy from a branch** は選ばないでください。このワークフローとは別に、正解を含むファイルがそのまま公開されるおそれがあります。

送信先を設定した場合は、URL に含まれるデプロイ ID と `GAS_DEPLOYMENT_ID` を照合します。ID が一致しない場合や Google の認証情報が不足している場合は、公開を中止します。

テンプレートから作成した公開 Repository ではデプロイしません。[公式 Repository](https://github.com/usuginus/wedding-quiz-kit) だけは集計先も QR コードもないデモを公開します。

## 公開 URL を確認する

PR を merge して **Deploy to GitHub Pages** が成功すると、**Share the published URL** がその PR にクイズページの URL を投稿します。手動で実行した場合や、該当する PR を特定できない場合は投稿しません。再実行しても、同じ commit に対するコメントは重複しません。

コメントが届かない場合は **Settings → Pages** から公開 URL を確認してください。コメントの投稿に失敗してもサイトの公開には影響しません。

## 公開をやり直す

**Actions → Test / Build / Deploy → Run workflow** で `main` を選んで実行します。たとえば、設定を変更しただけで新しい commit がない場合にも、この方法で公開できます。

## 自動更新がうまくいかないときは

| 状況 | 確認すること |
| --- | --- |
| テストに成功しても公開されない | Repository が **Private** で、対象の branch が `main` か確認します。**Settings → Pages → Source** で **GitHub Actions** を選び、`main` で **Run workflow** を実行します。 |
| **Check GitHub Pages source** で止まる | Pages の設定を取得できない場合は、GAS もクイズページも更新しません。Pages の設定と `pages: read` 権限を確認し、再実行してください。 |
| 送信先の照合に失敗する | `APPS_SCRIPT_ENDPOINT` の末尾が `/exec` か、URL に含まれる ID と `GAS_DEPLOYMENT_ID` が一致するかを確認します。 |
| QR コードの検査で止まる | `img/qr.png` に位置情報やコメントなどのメタデータが含まれていたら、取り除いて PNG を書き出し直します。 |
| GAS の更新に失敗する | Pages の公開も中止されます。認証情報の有効期限と、Apps Script に未公開の変更や余分なファイルがないかを確認します。 |
| Pages の公開だけに失敗する | GAS は更新済みの場合があります。最新の `main` から **Run workflow** を実行してください。GAS が最新なら新しいバージョンは作成されません。 |

[Apps Script の更新 API](https://developers.google.com/apps-script/api/reference/rest/v1/projects/updateContent?hl=ja) はプロジェクト内の全ファイルを置き換えます。意図しない上書きを防ぐため、生成したスクリプトとマニフェスト以外のファイルや、更新内容と異なる未公開の編集があると処理を中止します。更新中はエディタでの編集を避けてください。

`main` を更新できる人は必要最小限に絞り、特にワークフローと `tools/` の変更は merge 前に確認してください。

以前の状態に戻すには、対象の変更を取り消し、`main` に反映します。公開中のクイズと採点ルールが食い違わないよう、更新と確認は受付開始前に済ませてください。

[README に戻る](../README.md)
