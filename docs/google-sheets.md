# Google Sheets と連携する

ゲストの回答を自動で採点・集計するための手順です。[クイズページの公開](../README.md#クイズページを公開する)を済ませてから進めます。手動で公開する場合は、手順1と2だけで連携できます。

初回は、主催者が Google Sheets と Google Apps Script（GAS）を用意します。その後は、PR を merge するたびに GitHub Actions が採点用のスクリプトとクイズページを更新します。

```mermaid
flowchart TD
    A["custom-content.js（非公開）"] -->|質問文と選択肢| B["GitHub Pages"]
    A -->|正解と採点ルール| C["Google Apps Script"]
    B -->|クイズを表示| D["ゲストのブラウザ"]
    D -->|名前と回答を送信| C
    C -->|採点して記録| E["Google Sheets（非公開）"]
```

## 1. 初回の採点用スクリプトを生成する

最新の `main` から作業用の branch を作成します。手動で公開する場合は、手元のファイルをそのまま使えます。

[Node.js](https://nodejs.org/ja/download) 22 以降を用意します。最新の LTS 版をおすすめします。npm や追加のパッケージは不要です。

Terminal で `custom-content.js` があるフォルダに移動し、次のコマンドを順に実行します。

```sh
node --test
node tools/release.cjs --apps-script
```

`private/apps-script.js` が生成されたら、このファイルを次の手順で使います。Repository 直下の `apps-script.js` はひな形です。

## 2. 回答を受け付けるウェブアプリを作成する

1. [Google Sheets](https://sheets.google.com/) で非公開のスプレッドシートを新規作成し、**拡張機能 → Apps Script** を開きます。このプロジェクトはクイズ専用にします。
2. エディタに最初からあるコードを消し、`private/apps-script.js` の内容を先頭のコメントからすべて貼り付けて保存します。
3. 関数の一覧から `setup` を選び、**実行** を押します。権限を許可したら、スプレッドシートに「集計結果」シートができたことを確認します。
4. **デプロイ → 新しいデプロイ** で種類を **ウェブアプリ** にします。実行するユーザーは **自分**、アクセスできるユーザーは **全員** を選び、デプロイします。
5. ウェブアプリの URL（末尾が `/exec`）をコピーし、`custom-content.js` の `APPS_SCRIPT_ENDPOINT` に貼り付けて保存します。

```js
APPS_SCRIPT_ENDPOINT: "https://script.google.com/macros/s/EXAMPLE/exec",
```

上の URL は記入例です。送信先の URL は公開後にゲストからも見えます。ゲストには引き続き **クイズページの URL** を案内してください。

手動で公開する場合は、ここで[手動公開の手順](./manual.md#公開用ファイルを生成する)に戻ります。

GitHub Actions は `APPS_SCRIPT_ENDPOINT` に URL があると、クイズページの公開前に GAS を更新します。PR を merge する前に、手順3〜5で更新に必要な設定を済ませてください。

## 3. GAS の更新に使う環境を用意する

1. Repository の **Settings → Environments** で `quiz-gas` と `github-pages` を用意します。作成済みの環境はそのまま使えます。
2. 両方の環境で **Deployment branches and tags** を **Selected branches and tags** に設定し、[デプロイできる branch](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments)を `main` に限定します。

## 4. Google の認証情報を用意する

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

## 5. 認証情報とデプロイ先を登録する

### Environment secrets（GAS の認証情報）

**Settings → Environments → quiz-gas → Environment secrets** に次の4つを登録します。値をコードやログ、チャットに残さないでください。

| 名前 | 値 |
| --- | --- |
| `GAS_SCRIPT_ID` | Apps Script の「プロジェクトの設定」にあるスクリプト ID |
| `GOOGLE_CLIENT_ID` | Google Cloud で作成した OAuth クライアントの ID |
| `GOOGLE_CLIENT_SECRET` | 同じクライアントのシークレット |
| `GOOGLE_REFRESH_TOKEN` | OAuth Playground で取得した更新トークン |

### Repository variables（送信先の照合）

1. **Settings → Secrets and variables → Actions → Variables** で **New repository variable** を押します。
2. **Name** に `GAS_DEPLOYMENT_ID`、**Value** に手順2で取得したウェブアプリの URL の `/s/` と `/exec` の間の文字列を入力して保存します。

このデプロイ ID は `GAS_SCRIPT_ID` とは別の値です。誤送信を防ぐため、`APPS_SCRIPT_ENDPOINT` に含まれる ID と一致しない場合は公開を中止します。

## 6. 変更を公開し、採点を確認する

1. `custom-content.js` の変更を commit し、[PR を作成して merge](../README.md#pr-を作成して-merge-する) します。正解を含む `private/apps-script.js` は commit しません。
2. **Actions → Test / Build / Deploy** で **Deploy Apps Script** と **Deploy to GitHub Pages** の両方が成功したことを確認します。
3. 公開したクイズページでテスト用の名前を使って回答します。「回答を受け付けました」と表示されたら、Google Sheets の「集計結果」に1行追加され、F列の得点が正しいか確認します。

同点の場合は J列の受信時刻で先着順に並べられます。テスト用の回答も集計件数に含まれるので、順位を決めるときは除外してください。`maxRows` を設定した場合は残りの受付件数も確認します。

受付中にクイズの順番や正解を変えると、ゲストが見ているクイズと採点ルールが食い違うおそれがあります。更新は受付開始前に済ませてください。

## 当日、回答が届かないときは

| 画面の表示 | 確認すること |
| --- | --- |
| 回答が完了しました | 手元の `index.html` を直接開くと回答は送信されません。公開 URL でも同じ表示になる場合は、`APPS_SCRIPT_ENDPOINT` を確認して再公開してください。 |
| 回答が届いたか確認できませんでした | 通信が復旧するか、同じブラウザでページを開き直すと、保存済みの回答を自動で再送します。 |
| 回答を送信できませんでした | ページを閉じずに、通信環境を確認して「もう一度送信」を押してください。 |
| 回答を受け付けられませんでした | 締め切りを過ぎていないか、受付件数が上限に達していないか確認します。公開中のクイズと採点ルールも照合してください。 |

- **途中から再開できる期間**は、クイズを始めてから24時間です。同じ端末の同じブラウザで開いてください。端末への保存が制限されている場合は、ページを閉じると回答が消えます。
- **再送できる期間**は、回答を終えてから24時間です。締め切りの判定にはサーバーの受信時刻を使います。締め切り後に初めて届いた回答は受け付けません。
- 同じ提出 ID の回答は、再送しても二重に集計されません。ログインは不要なため、別の端末からの再参加や大量の送信を完全に防ぐことはできません。

[自動更新で困ったときは](./github-actions.md) · [README に戻る](../README.md)
