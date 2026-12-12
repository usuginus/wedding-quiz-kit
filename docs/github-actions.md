# GitHub Actions での公開とトラブルシューティング

[初回の公開手順](../README.md#クイズページを公開する)を済ませたら、**Actions → Test / Build / Deploy** で実行結果を確認できます。PR ではテストとビルドを行い、`main` に merge するともう一度検査してから公開します。

## 公開方法を確認する

**Settings → Secrets and variables → Actions → Variables** の `QUIZ_DEPLOY` で、非公開の Repository の動作を切り替えます。

| 値 | `main` の更新時に実行する処理 | `APPS_SCRIPT_ENDPOINT` |
| --- | --- | --- |
| 未設定 | テストとビルドのみ | 設定不要 |
| `pages` | GitHub Pages に公開 | 空欄（`""`） |
| `true` | GAS の更新に成功したら GitHub Pages に公開 | [Google Sheets との連携](./google-sheets.md)で取得した `/exec` の URL |

`pages` のときに送信先を設定すると、誤送信を防ぐために検査で停止します。集計を始める場合は、先に Google Sheets との連携設定を済ませてください。自動公開を無効にしても、すでに公開したサイトは残ります。

テンプレートから作成した公開 Repository ではデプロイしません。[公式 Repository](https://github.com/usuginus/wedding-quiz-kit) だけは集計先も QR コードもないデモを公開します。

## 公開 URL を確認する

PR を merge して **Deploy to GitHub Pages** が成功すると、**Share the published URL** がその PR にクイズページの URL を投稿します。手動で実行した場合や、該当する PR を特定できない場合は投稿しません。再実行しても、同じ commit に対するコメントは重複しません。

コメントが届かない場合は **Settings → Pages** から公開 URL を確認してください。コメントの投稿に失敗してもサイトの公開には影響しません。

## 公開をやり直す

**Actions → Test / Build / Deploy → Run workflow** で `main` を選んで実行します。たとえば、設定を変更しただけで新しい commit がない場合にも、この方法で公開できます。

## 自動更新がうまくいかないときは

| 状況 | 確認すること |
| --- | --- |
| テストに成功しても公開されない | Repository が **Private** か、対象の branch が `main` か、`QUIZ_DEPLOY` が `pages` または `true` かを確認します。 |
| 送信先の照合に失敗する | `APPS_SCRIPT_ENDPOINT` の末尾が `/exec` か、URL に含まれる ID と `GAS_DEPLOYMENT_ID` が一致するかを確認します。 |
| QR コードの検査で止まる | `img/qr.png` に位置情報やコメントなどのメタデータが含まれていたら、取り除いて PNG を書き出し直します。 |
| GAS の更新に失敗する | Pages の公開も中止されます。認証情報の有効期限と、Apps Script に未公開の変更や余分なファイルがないかを確認します。 |
| Pages の公開だけに失敗する | GAS は更新済みの場合があります。最新の `main` から **Run workflow** を実行してください。GAS が最新なら新しいバージョンは作成されません。 |

[Apps Script の更新 API](https://developers.google.com/apps-script/api/reference/rest/v1/projects/updateContent?hl=ja) はプロジェクト内の全ファイルを置き換えます。意図しない上書きを防ぐため、生成したスクリプトとマニフェスト以外のファイルや、更新内容と異なる未公開の編集があると処理を中止します。更新中はエディタでの編集を避けてください。

`main` を更新できる人は必要最小限に絞り、特にワークフローと `tools/` の変更は merge 前に確認してください。

以前の状態に戻すには、対象の変更を取り消し、`main` に反映します。公開中のクイズと採点ルールが食い違わないよう、更新と確認は受付開始前に済ませてください。

[README に戻る](../README.md)
