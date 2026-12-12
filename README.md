# Wedding Quiz Kit

## 披露宴のテーブル対抗クイズ

テーブルごとにスマートフォン1台で参加するクイズです。テーブル名を入力し、全問に答えたら一覧で見直して提出します。正解は司会者が会場で発表します。

**編集するファイルは [custom-content.js](./custom-content.js) です。** このファイルには正解が入っています。本番用のソースと集計シートは非公開にしてください。公開するのは自動生成したゲスト用サイトだけです。

## 手元で試す

1. [index.html](./index.html) をブラウザーで開きます。インストールは不要です。集計先が空欄の間はお試し版として動き、回答は外部に送信されません。
2. テーブル名を入力して「クイズを始める」を押します。選択肢を選ぶとこの端末に回答が保存されます。
3. 最終問題で「回答を確認」を押します。回答を直すには、一覧の「変更」から選び直し、「回答を確認」で一覧に戻ります。
4. 「回答を提出」で確定します。お試し版では「もう一度試す」でやり直せます。本番では集計先から受領の返事が届くと「回答を受け付けました」と表示します。

## 問題を編集する

`custom-content.js` の `WeddingQuestions` に次のような問題を1〜100問並べます。選択肢は各問2〜100件です。`correctIndex` は**先頭が0**です。

```js
{
  text: "ふたりが初めて一緒に作った料理は？",
  choices: ["カレー", "オムライス", "餃子"],
  correctIndex: 1, // 2番目の「オムライス」が正解
},
```

`WeddingSettings` で以下を設定します。

| 項目 | 内容 |
| --- | --- |
| `title`、`lead` | タイトルと紹介文。紹介文は `\n` で改行できます。 |
| `quizId` | イベントごとに変える識別子。回答受付中は変えません。 |
| `APPS_SCRIPT_ENDPOINT` | 集計先のウェブアプリのURL。下の初期設定後に入力します。 |
| `deadline` | 案内画面に表示する締切の文言。空欄なら表示しません。 |
| `closesAt`、`maxRows` | 任意。サーバー到着時刻で判定する締切と、見出しを含む行数上限。例として201なら200件まで受け付けます。 |

## 初回の集計設定

Node.js 22 以降を使います。npmや追加パッケージは不要です。設定は実行可能な JavaScript なので、内容を確認したコピーで実行してください。

```sh
node --test
node tools/release.cjs --apps-script
```

1. 新しい非公開の Google スプレッドシートから「拡張機能 → Apps Script」を開きます。このクイズ専用のプロジェクトを使います。
2. 生成された **`private/apps-script.js`** を先頭のコメントも含めて全文貼り付け、保存します。エディタで `setup` を実行し、権限を承認します。「集計結果」シートを準備し、集計先IDを登録します。
3. ウェブアプリとして、自分の権限で実行し全員がアクセスできるようにデプロイします。末尾が `/exec` のURLを `APPS_SCRIPT_ENDPOINT` に設定してください。このURLは参加者からも見えます。
4. 下の自動更新を設定します。公開後は必ずテスト回答を送り、1行だけ記録され、F列の得点が合っていることを確認します。同点時の受信順にはJ列のサーバー受信時刻を使えます。

正解表は集計用スクリプトにだけ埋め込みます。提出された選択肢番号をもとに集計側で採点し、参加者には受付状況と提出IDだけを返します。

## 会場での案内

公開した [quiz-invite.html](./quiz-invite.html) を投影または印刷してください。同じフォルダーのクイズへのリンクと参加用URLを表示します。QRコードを載せる場合は、**クイズ本体の公開URL**を使って事前にPNG画像を作り、`img/qr.png` として保存してから再公開します。フォルダーがなければ作成します。画像がなくてもリンクで参加できます。URLを変えたときは画像も差し替え、会場で実際に読み取ってください。

## GitHub Actions で GAS と Pages を自動更新する

初回の設定後は、`custom-content.js` の変更を `main` にマージすると [クイズの検証と公開](./.github/workflows/quiz.yml) がテスト、配布物の検証、指定の Apps Script の更新、GitHub Pages の公開を順番に行います。毎回の貼り付けや公開用ブランチへの送信は不要です。PR と公開テンプレートではテストと生成確認だけを行います。

### 1. 本番用の非公開リポジトリを準備

1. テンプレートを **非公開** の新しいリポジトリにコピーし、既定ブランチを `main` にします。正解入りのソースを公開リポジトリにコミットしないでください。
2. 上の集計設定で取得したURLを保存し、集計先を確認します。
3. リポジトリの 「設定 → ページ → 公開元」（Settings → Pages → Source）で **GitHub Actions** を選びます。非公開リポジトリで Pages を利用できるプランが必要です。配信サイトは公開される前提で掲載内容を選びます。[GitHub Pages の公開設定](https://docs.github.com/ja/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
4. 「設定 → 環境」（Settings → Environments）で `quiz-gas` と `github-pages` を用意し、それぞれデプロイ可能なブランチを `main` に制限します。自動反映できる人を絞り、ワークフローと `tools/` の変更はマージ前にレビューしてください。

### 2. Google 認証を設定

[Google の有効化手順](https://developers.google.com/apps-script/api/how-tos/enable?hl=ja) に従って Google Cloud プロジェクトで Apps Script API を有効にし、[Apps Script のユーザー設定](https://script.google.com/home/usersettings) でも API アクセスを許可します。OAuth 権限は指定したスクリプト以外にも及ぶので、イベント専用の Google アカウントを推奨します。

1. Google Cloud でウェブアプリ用の OAuth クライアントを作成し、承認済みリダイレクト URI に `https://developers.google.com/oauthplayground` を登録します。
2. [Google OAuth Playground](https://developers.google.com/oauthplayground/) の設定で 「自分の認証情報を使う」（Use your own OAuth credentials）を有効にし、作成したクライアントIDとシークレットを入力します。アクセスの種類（Access type）は「オフライン」（Offline）を選びます。
3. スコープ欄に次の2つをスペース区切りで指定し、初回デプロイしたアカウントで承認します。「認可コードをトークンと交換」（Exchange authorization code for tokens）で取得した更新トークン（Refresh token）を使います。

```text
https://www.googleapis.com/auth/script.projects https://www.googleapis.com/auth/script.deployments
```

Google の外部向け OAuth アプリが テスト中（Testing）の場合、このスコープでは更新トークンが7日で失効します。イベント直前にも動作を確認してください。[Google のトークン有効期限](https://developers.google.com/identity/protocols/oauth2?hl=ja#expiration)

GitHub の「設定 → 環境 → `quiz-gas` → 環境のシークレット」（Settings → Environments → quiz-gas → Environment secrets）に次の4つを登録します。値をソース、ログ、チャットに貼らないでください。

| 名前 | 値 |
| --- | --- |
| `GAS_SCRIPT_ID` | Apps Script の「プロジェクトの設定」にあるスクリプトID |
| `GOOGLE_CLIENT_ID` | 作成した OAuth クライアントID |
| `GOOGLE_CLIENT_SECRET` | 同じクライアントのシークレット |
| `GOOGLE_REFRESH_TOKEN` | 上で取得した更新トークン |

### 3. 自動反映を有効にする

GitHub の「設定 → シークレットと変数 → アクション → 変数」（Settings → Secrets and variables → Actions → Variables）に次の2つをリポジトリ変数（Repository variables）として登録します。

| 名前 | 値 |
| --- | --- |
| `GAS_DEPLOYMENT_ID` | 公開URLの `/s/` と `/exec` の間のデプロイID。スクリプトIDは別の値です。 |
| `QUIZ_DEPLOY` | 自動公開する場合は `true`。未設定のときは検証だけを実行します。 |

「アクション」（Actions）で **クイズの検証と公開** を選び、「ワークフローを実行」（Run workflow）で `main` を指定し、初回の配信とテスト回答を確認します。以後は `main` に変更が反映されるたびに実行します。Pages に渡すのは検証済みの配布ディレクトリ1つだけです。正解入りの受信スクリプトは一時環境で生成し、Git や成果物には保存しません。

### 更新失敗時

- [Apps Script の更新 API](https://developers.google.com/apps-script/api/reference/rest/v1/projects/updateContent?hl=ja) は全ファイルを置換します。専用の生成スクリプト1本と既存のマニフェストだけを許可し、未公開の別編集、集計先の不一致を検出したら停止します。デプロイ中はエディタで並行編集しないでください。
- GAS の変更がなければ新しいバージョンを作らずに Pages へ進みます。更新する場合は保存済みのバージョンを照合し、同じデプロイIDに反映します。GAS の処理に失敗した場合、Pages は更新されません。
- 2サービスの同時切り替えはできません。Pages だけ失敗した場合は GAS が先に更新されています。最新の `main` で 「ワークフローを実行」（Run workflow）を再実行してください。元に戻す場合は対象の変更を取り消すコミットを作成して `main` に反映します。回答受付中に問題や正解を変更すると旧画面と採点がずれるので、切り替えは受付前に済ませます。

## 自動更新を使わない場合

問題を変更したら `node tools/release.cjs --apps-script` で再生成し、集計用のコードを貼り直して既存デプロイを更新します。`node tools/release.cjs` でゲスト用サイトを作成し、表示された `dist/<SHA-256>/` の**中身だけ**をまとめてHTTPSで配信します。JSとCSSの整合性を照合するため、配信時のコードの書き換えは無効にしてください。

## 当日の注意点

- 開始から24時間は同じ端末で再開できます。保存が制限されたブラウザーでは、ページを閉じると回答が失われます。
- 通信断のときは、端末に保存した未送信の回答を通信復帰や再訪時に再送します。「もう一度送信」も使えます。再送期限は回答完了から24時間です。サーバー側の締切後に初めて届く回答は受け付けません。
- 同じ提出IDの再送は重複登録しません。匿名参加のため、別端末からの再参加や大量アクセスを完全には防げません。
- 配信ファイルはCSPと整合性ハッシュで保護します。HTMLや配信アカウント自体が改変された場合には防げないため、管理権限を限定してください。

## 開発と変更の提案

コミットメッセージとプルリクエストのタイトルは英語の Conventional Commits 形式で記述します。例は `feat: add answer review before submission` と `fix: prevent duplicate submissions` です。プルリクエストの本文には変更の目的と確認した内容を日本語で記載してください。

`node --test` でテストを実行し、`node tools/release.cjs` で公開用ファイルを確認できます。実際の参加者情報や認証情報、生成した `private/` と `dist/` はコミットしないでください。

## ライセンス

[MIT](./LICENSE) © 2024
