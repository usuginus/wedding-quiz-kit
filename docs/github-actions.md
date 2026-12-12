# GitHub Actions で自動公開する

問題や正解を編集し、変更を `main` に反映すると、[Test / Build / Deploy](../.github/workflows/quiz.yml) がテストとビルドを実行します。両方が成功すると、Google Apps Script（GAS）を更新してから、参加者向けのサイトを GitHub Pages に公開します。

## 始める前に

- [回答の集計先を用意する](../README.md#回答の集計先を用意する)まで済ませてください。初回は手動で GAS をデプロイします。
- テンプレートから作成した **非公開リポジトリ** を使います。既定のブランチは `main` にしてください。非公開リポジトリで GitHub Pages を使うには、[対応するプラン](https://docs.github.com/ja/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)が必要です。利用できない場合は[手動で公開](../README.md#手動で公開する)できます。
- `custom-content.js` に送信先を設定し、変更をコミットして、自分のリポジトリの `main` にプッシュします。`private/` と `dist/` はコミットしません。

> [!IMPORTANT]
> リポジトリが非公開でも、サイトには誰でも見られる内容だけを載せてください。`main` を更新できる人を必要最小限に絞り、特にワークフローと `tools/` の変更はマージ前に確認してください。

## 1. GitHub で公開先を設定する

1. 自分のリポジトリの **Settings → Pages** を開き、**Source** で **GitHub Actions** を選びます。
2. **Settings → Environments** で `quiz-gas` と `github-pages` の2つの環境を用意します。すでにある環境はそのまま使います。
3. 両方の環境で **Deployment branches and tags** を **Selected branches and tags** に設定し、[デプロイできるブランチ](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments)を `main` に限定します。

## 2. Google の認証情報を用意する

以下の手順で付与する権限は、同じ Google アカウントで管理するほかのスクリプトにも及びます。イベント専用のアカウントを使うことをおすすめします。

1. Google Cloud で [Apps Script API を有効にします](https://developers.google.com/apps-script/api/how-tos/enable?hl=ja)。[Apps Script のユーザー設定](https://script.google.com/home/usersettings)でも API へのアクセスを許可します。
2. Google Cloud で OAuth 同意画面を設定し、ウェブアプリケーション用の OAuth クライアントを作成します。承認済みのリダイレクト URI に `https://developers.google.com/oauthplayground` を登録します。
3. [OAuth Playground](https://developers.google.com/oauthplayground/) の設定で **Use your own OAuth credentials** にチェックを入れ、作成したクライアントの ID とシークレットを入力します。**Access type** は **Offline** を選びます。
4. スコープの入力欄に次の1行を貼り付けます。**Authorize APIs** を押し、ウェブアプリをデプロイしたアカウントで承認します。

   ```text
   https://www.googleapis.com/auth/script.projects https://www.googleapis.com/auth/script.deployments
   ```

5. **Exchange authorization code for tokens** を押して、**Refresh token**（更新トークン）を取得します。

外部向けの OAuth アプリで公開ステータスが **Testing** の場合、今回の設定では[更新トークンが7日で失効します](https://developers.google.com/identity/protocols/oauth2?hl=ja#expiration)。本番前にもう一度自動更新を試し、失効していたら更新トークンを取得し直してください。

## 3. 認証情報とデプロイ先を登録する

### Environment secrets（GAS の認証情報）

**Settings → Environments → quiz-gas → Environment secrets** に次の4つを登録します。値をコードやログ、チャットに残さないでください。

| 名前 | 値 |
| --- | --- |
| `GAS_SCRIPT_ID` | Apps Script の「プロジェクトの設定」にあるスクリプト ID |
| `GOOGLE_CLIENT_ID` | Google Cloud で作成した OAuth クライアントの ID |
| `GOOGLE_CLIENT_SECRET` | 同じクライアントのシークレット |
| `GOOGLE_REFRESH_TOKEN` | OAuth Playground で取得した更新トークン |

### Repository variables（デプロイ先と自動公開の設定）

**Settings → Secrets and variables → Actions → Variables** の **Repository variables** に次の2つを登録します。

| 名前 | 値 |
| --- | --- |
| `GAS_DEPLOYMENT_ID` | ウェブアプリの URL の `/s/` と `/exec` の間にあるデプロイ ID。`GAS_SCRIPT_ID` とは別の値です。 |
| `QUIZ_DEPLOY` | 自動公開を有効にするには `true` を指定します。未設定ならテストとビルドだけを実行します。 |

## 4. 公開して動作を確認する

1. **Actions → Test / Build / Deploy → Run workflow** で `main` を選び、実行します。
2. **Test and build**、**Deploy Apps Script**、**Deploy to GitHub Pages** の3つが成功したことを確認します。
3. **Settings → Pages** で公開先の URL を確認し、[スマートフォンで回答と採点を確認します](../README.md#本番前に動作を確認する)。

次回からは `main` の更新に合わせて自動で公開されます。GAS に変更があれば、保存したバージョンの内容を照合してから同じデプロイ ID で更新します。採点用のスクリプトは実行中に生成し、GitHub Pages に渡すのは検証済みの公開ファイルだけです。

Pull Request ではテストとビルドのみを実行します。テンプレートから作成した公開リポジトリでは、`main` を更新してもデプロイは行いません。[公式リポジトリ](https://github.com/usuginus/wedding-quiz-kit)だけは、`main` の更新時に集計先を設定していないデモを公開します。

## 自動更新がうまくいかないときは

| 状況 | 確認すること |
| --- | --- |
| テストに成功しても公開されない | リポジトリが **Private** か、実行したブランチが `main` か、`QUIZ_DEPLOY` が `true` かを確認します。 |
| 送信先の照合に失敗する | `APPS_SCRIPT_ENDPOINT` の末尾が `/exec` か、URL に含まれる ID と `GAS_DEPLOYMENT_ID` が一致するかを確認します。 |
| QR コードの検査で止まる | `img/qr.png` に位置情報やコメントなどのメタデータが含まれていたら、取り除いて PNG を書き出し直します。 |
| GAS の更新に失敗する | Pages の公開も中止されます。認証情報の有効期限と、Apps Script に未公開の変更や余分なファイルがないかを確認します。 |
| Pages の公開だけに失敗する | GAS は更新済みの場合があります。最新の `main` から **Run workflow** を実行してください。GAS が最新なら新しいバージョンは作成されません。 |

[Apps Script の更新 API](https://developers.google.com/apps-script/api/reference/rest/v1/projects/updateContent?hl=ja) はプロジェクト内の全ファイルを置き換えます。意図しない上書きを防ぐため、生成したスクリプトとマニフェスト以外のファイルや、更新内容と異なる未公開の編集があると処理を中止します。更新中はエディタでの編集を避けてください。

以前の状態に戻すには、対象の変更を取り消し、`main` に反映します。問題と正解が食い違わないよう、更新と確認は受付開始前に済ませてください。

[README に戻る](../README.md)
