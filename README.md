# Wedding Quiz Kit

![Wedding Quiz Kit のトップ画面と、4つの選択肢から答えを選ぶ画面](./docs/images/wedding-quiz-kit.jpg)

ブラウザで遊べる、結婚式向けの汎用クイズキットです。問題と選択肢を自由に設定でき、回答を自動で採点して Google スプレッドシートに記録します。

[![デモを試す](./docs/images/try-demo.svg)](https://usuginus.github.io/wedding-quiz-kit/) [![Use this template](./docs/images/use-this-template.svg)](https://github.com/new?template_name=wedding-quiz-kit&template_owner=usuginus)

デモでは、名前と回答はお使いのブラウザにだけ保存されます。架空の名前でお試しください。

本番用のリポジトリを作るときは、**Choose visibility** で **Private** を選んでください。[custom-content.js](./custom-content.js) には正解が含まれます。集計シートも非公開にし、参加者にはクイズの公開URLだけを案内してください。

## まずは手元で試す

[index.html](./index.html) をブラウザで開くだけで試せます。集計先のURLが空欄の間は、回答画面と完了画面に主催者向けの案内が表示されます。回答を提出しても外部には送信されません。

1. 名前を入力して「クイズを始める」を押します。
2. 全問に答えたら「回答を確認」を押します。答えを直したいときは、該当する問題の「変更」を押して選び直します。
3. 一覧で答えを確認し、「回答を提出」を押します。集計先が未設定の場合は、完了画面で「最初からやり直す」を押すと、名前と回答が消えてトップページに戻ります。

## 問題を作る

`custom-content.js` の `WeddingQuestions` に、問題を1問ずつ追加します。問題は1〜100問、選択肢は1問につき2〜100個です。

**正解の番号は 0 から数えます。** たとえば、次の問題で「オムライス」を正解にするなら、`correctIndex` は `1` です。

```js
{
  text: "ふたりが初めて一緒に作った料理は？",
  choices: ["カレー", "オムライス", "餃子"],
  correctIndex: 1,
},
```

タイトルや締切は、同じファイルの `WeddingSettings` で設定します。

| 項目 | 設定方法 |
| --- | --- |
| `title`、`lead` | タイトルと紹介文を入力します。紹介文は `\n` で改行できます。 |
| `quizId` | イベントごとに別のIDを付けます。受付中は変更しないでください。 |
| `APPS_SCRIPT_ENDPOINT` | 次の手順で取得するウェブアプリのURLを貼り付けます。 |
| `deadline` | 案内画面に表示する締切です。空欄なら表示されません。ここに時刻を書いても受付は終了しません。 |
| `closesAt` | 自動で締め切る場合に指定します。締切に間に合ったかどうかは、回答がサーバーに届いた時刻で判定します。 |
| `maxRows` | 回答数を制限する場合に指定します。見出しの1行を含むので、200件まで受け付けるなら `201` にします。 |

## 回答をスプレッドシートに集計する

初回のみ、Google Apps Script（GAS）に採点用のスクリプトを貼り付けます。生成には Node.js 22 以降を使います。npm や追加のパッケージは不要です。

生成時に `custom-content.js` を JavaScript として実行します。ファイルの中身を確認してから、リポジトリのルートで次のコマンドを実行してください。

```sh
node --test
node tools/release.cjs --apps-script
```

1. 非公開の Google スプレッドシートを新規作成し、「拡張機能」→「Apps Script」を開きます。このプロジェクトはクイズ専用にしてください。
2. **`private/apps-script.js`** の中身を先頭のコメントも含めてすべて貼り付け、保存します。
3. エディタで `setup` を実行し、必要な権限を許可します。「集計結果」シートが作成され、スプレッドシートのIDが登録されます。
4. ウェブアプリとしてデプロイします。実行するユーザーは「自分」、アクセスできるユーザーは「全員」を選びます。
5. 末尾が `/exec` のURLをコピーし、`custom-content.js` の `APPS_SCRIPT_ENDPOINT` に貼り付けます。このURLは参加者にも見えます。

採点は GAS で行います。参加者の端末に返すのは受付状況と提出IDだけです。

## GitHub Actions で自動公開する

設定が済むと、`main` に変更が入るたびに [Test / Build / Deploy](./.github/workflows/quiz.yml) がテストとビルドを実行します。どちらも成功すると、GAS を更新してから GitHub Pages にサイトを公開します。プルリクエストと公開リポジトリでは、テストとビルドの確認までで止まります。

GitHub Actions を使わない場合は、[手動で公開する手順](#手動で公開する)に進んでください。

### 1. GitHub で公開先を設定する

1. [Use this template](https://github.com/new?template_name=wedding-quiz-kit&template_owner=usuginus) から作成したリポジトリが **Private** で、既定のブランチが `main` になっていることを確認します。
2. **Settings → Pages → Source** で **GitHub Actions** を選びます。非公開リポジトリで Pages を使えるプランが必要です。リポジトリが非公開でも、サイトには誰でも見られる内容だけを載せてください。[GitHub Pages の公開設定](https://docs.github.com/ja/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
3. **Settings → Environments** で `quiz-gas` と `github-pages` を用意し、どちらも `main` からのみデプロイできるようにします。

`main` を更新できる人は必要最小限に絞ってください。特にワークフローや `tools/` の変更は、マージ前にレビューしてください。

### 2. Google の認証情報を用意する

Google Cloud で [Apps Script API を有効にし](https://developers.google.com/apps-script/api/how-tos/enable?hl=ja)、[Apps Script のユーザー設定](https://script.google.com/home/usersettings) でも API へのアクセスを許可します。ほかのスクリプトを編集する権限も付与されるため、イベント専用の Google アカウントをおすすめします。

1. Google Cloud でウェブアプリ用の OAuth クライアントを作成します。承認済みのリダイレクト URI に `https://developers.google.com/oauthplayground` を登録します。
2. [Google OAuth Playground](https://developers.google.com/oauthplayground/) の設定で **Use your own OAuth credentials** にチェックを入れ、クライアントIDとシークレットを入力します。**Access type** は **Offline** を選びます。
3. 次の2つのスコープをスペースで区切って入力し、ウェブアプリをデプロイしたアカウントで承認します。

```text
https://www.googleapis.com/auth/script.projects https://www.googleapis.com/auth/script.deployments
```

**Exchange authorization code for tokens** を押して、**Refresh token** を取得します。外部向けの OAuth アプリで公開ステータスが **Testing** の場合、この設定では[更新トークンが7日で失効します](https://developers.google.com/identity/protocols/oauth2?hl=ja#expiration)。本番直前にも自動更新が動くことを確認してください。

### 3. GitHub に認証情報とデプロイ先を登録する

**Settings → Environments → quiz-gas → Environment secrets** に次の4つを登録します。値をコードやログ、チャットに残さないでください。

| 名前 | 値 |
| --- | --- |
| `GAS_SCRIPT_ID` | Apps Script の「プロジェクトの設定」にあるスクリプトID |
| `GOOGLE_CLIENT_ID` | OAuth クライアントID |
| `GOOGLE_CLIENT_SECRET` | 同じクライアントのシークレット |
| `GOOGLE_REFRESH_TOKEN` | OAuth Playground で取得した更新トークン |

次に、**Settings → Secrets and variables → Actions → Variables** の **Repository variables** に次の2つを登録します。

| 名前 | 値 |
| --- | --- |
| `GAS_DEPLOYMENT_ID` | ウェブアプリのURLの `/s/` と `/exec` の間にあるデプロイID。スクリプトIDとは別の値です。 |
| `QUIZ_DEPLOY` | 自動公開を有効にするには `true` を指定します。未設定ならテストとビルドの確認だけを行います。 |

### 4. サイトを公開する

**Actions → Test / Build / Deploy → Run workflow** で `main` を選んで実行します。GAS に変更がある場合は、保存したバージョンの内容を確認してから、同じデプロイIDで更新します。GitHub Pages に渡すのは検証済みのサイトだけです。正解を含むスクリプトは実行中に生成し、Git にも Actions の成果物にも保存しません。

### 自動更新に失敗したら

- **GAS の更新に失敗した場合**は、Pages も更新されません。[Apps Script の更新 API](https://developers.google.com/apps-script/api/reference/rest/v1/projects/updateContent?hl=ja) はプロジェクト内の全ファイルを置き換えます。上書き事故を防ぐため、生成したスクリプトとマニフェスト以外にファイルがある場合や、エディタに未公開の変更が残っている場合は、更新を中止します。デプロイ先のIDが正しいかも確認してください。更新中はエディタでの編集を避けてください。
- **Pages の公開だけに失敗した場合**は、GAS が先に更新されていることがあります。最新の `main` から **Run workflow** を実行してください。GAS の内容がすでに最新なら、新しいバージョンは作りません。
- **元に戻す場合**は、変更を取り消すコミットを作成し、`main` に反映してください。問題と正解が食い違わないよう、更新は受付開始前に済ませてください。

## 手動で公開する

1. 問題や正解を変更したら、`node tools/release.cjs --apps-script` を実行します。`private/apps-script.js` の中身を貼り直し、既存のウェブアプリを更新します。
2. `node tools/release.cjs` を実行し、表示された `dist/<SHA-256>/` の**中身だけ**を HTTPS で配信します。配信時に JavaScript や CSS が書き換わると整合性のチェックに失敗するため、コードの自動変換や最小化は無効にしてください。

## 本番前に確認すること

- **回答を1件送ってみる。** 公開したサイトで「回答を受け付けました」と表示されたら、「集計結果」に1行だけ追加され、F列の得点が正しいことを確認します。同点のときに早い順で順位を決めるなら、J列の受信時刻を使えます。
- **会場での案内を用意する。** 公開した [quiz-invite.html](./quiz-invite.html) を投影するか、印刷して使います。参加用のURLとクイズへのリンクが表示されます。
- **QRコードを使う場合は、会場で読み取ってみる。** QRコードにはクイズ本体の公開URLを使います。画像を `img/qr.png` に保存してから、サイトを再公開してください。`img/` がなければ作成します。URLを変更したら画像も差し替えてください。GitHub Actions で画像のメタデータに関するエラーが出たら、位置情報やコメントなどの付加情報を除いて PNG を書き出し直してください。

## 当日の注意点

- クイズを始めてから24時間以内なら、同じ端末で続きから答えられます。ブラウザが端末への保存を制限している場合は、ページを閉じると回答が消えます。
- 通信が途切れても、端末に保存できた回答は、通信が復旧したときやページを開き直したときに自動で再送されます。「もう一度送信」も使えます。再送できるのは回答を終えてから24時間です。締切後に初めてサーバーに届いた回答は受け付けません。
- 同じ提出IDで再送しても、二重に集計されることはありません。ログインは不要なため、別の端末からの再参加や大量のアクセスは完全には防げません。
- 公開サイトでは CSP で読み込み先を制限し、ハッシュでファイルの改ざんを検知します。ただし、HTML 自体を書き換えられると、これらの対策も無効にされるおそれがあります。公開先の管理権限を渡す相手は最小限に絞ってください。

## 開発に参加する方へ

不具合の報告や改善の提案、ドキュメントの修正も歓迎します。

- [不具合を報告する・機能を提案する・使い方を質問する](https://github.com/usuginus/wedding-quiz-kit/issues/new/choose)
- [開発の手順とプルリクエストの送り方](./CONTRIBUTING.md)
- [行動規範](./CODE_OF_CONDUCT.md)

脆弱性を見つけた場合は、[セキュリティポリシー](./SECURITY.md)に沿って非公開でお知らせください。

## ライセンス

コードは [MIT ライセンス](./LICENSE) で公開しています。

見出しには Google Fonts の [Great Vibes](https://fonts.google.com/specimen/Great+Vibes) を使っています。欧文フォントは [SIL Open Font License 1.1](./fonts/OFL.txt) に基づいて同梱しています。ページを開いても Google Fonts への通信は発生しません。
