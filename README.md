# Wedding Quiz Kit

![Wedding Quiz Kit のコンセプト](./docs/images/wedding-quiz-kit.jpg)

結婚式向けの汎用クイズキットです。新郎新婦にまつわるクイズを用意して、ブラウザでクイズを楽しみましょう。Google スプレッドシートと連携すると、回答の採点と集計を自動化できます。

[![Live demo](./docs/images/try-demo.svg)](https://usuginus.github.io/wedding-quiz-kit/)&ensp;[![Use this template](./docs/images/use-this-template.svg)](https://github.com/new?template_name=wedding-quiz-kit&template_owner=usuginus)

**Live demo** でサンプルの5問を試せます。架空の名前でご参加ください。名前と回答はお使いのブラウザにだけ保存されます。

## ご利用の流れ

1. [新郎新婦にまつわるクイズを作成する](#新郎新婦にまつわるクイズを作成する)
2. [クイズページを公開する](#クイズページを公開する)
3. [動作を確認する](#動作を確認する)
4. [Google Sheets と連携する](#google-sheets-と連携する)（任意）

集計しない場合は、手順3までで準備完了です。ゲストはクイズに回答できますが、主催者に回答は届かず、自動採点も行いません。

## 新郎新婦にまつわるクイズを作成する

### テンプレートから Repository を作成して clone する

1. **Use this template** を押し、Repository 名を入力します。
2. **Choose visibility** で **Private** を選び、**Create repository** を押します。
3. 作成した Repository を手元に clone し、`main` から作業用の branch を作成します。

> [!IMPORTANT]
> [`custom-content.js`](./custom-content.js) には、各クイズの正誤判定に使う情報が保存されます。ゲストが正解を閲覧できないよう、Repository は非公開のまま使ってください。

### クイズを設定する

`custom-content.js` を開き、`WeddingQuestions` のサンプルを書き換えます。クイズは1〜100問、選択肢は1問につき2〜100個設定できます。

```js
{
  text: "ふたりが初めて一緒に作った料理は？",
  choices: ["カレー", "オムライス", "餃子"],
  correctIndex: 1,
},
```

- `text` に質問文、`choices` に選択肢を書きます。文章を変えるときは、半角の二重引用符（`"`）の内側だけを編集します。
- `correctIndex` には **0 から数えた正解の番号**を指定します。この例では「カレー」が `0`、「オムライス」が `1`、「餃子」が `2` なので、「オムライス」が正解です。
- クイズを増やすには、`{` から `},` までの1問分をコピーし、末尾の `];` の直前に貼り付けます。

### タイトルや締め切りを設定する

同じファイルの先頭にある `WeddingSettings` を編集します。

| 項目 | 設定する内容 |
| --- | --- |
| `title`、`lead` | タイトルと紹介文。紹介文の中で改行するには `\n` を使います。 |
| `quizId` | イベントを区別する ID。イベントごとに変え、回答の受付中は変更しません。 |
| `deadline` | 案内画面に表示する締め切り。空欄なら表示されません。 |
| `closesAt` | 回答の受付を終了する日時。日本時間の例は `"2030-01-01T15:00:00+09:00"` です。 |
| `maxRows` | 集計シートの行数の上限。見出しの1行を含むため、200件まで受け付ける場合は `201` にします。 |
| `APPS_SCRIPT_ENDPOINT` | 回答の送信先。Google Sheets と連携するまでは `""` のままにします。 |

`deadline` は表示用です。Google Sheets と連携して受付を制限する場合は、`closesAt` や `maxRows` の行頭の `//` を外して値を設定します。

### ブラウザで試す

変更を保存し、手元の `index.html` をブラウザで開きます。名前を入力して「クイズを始める」を押し、最後まで答えてみましょう。「回答を確認」を押すと一覧が表示され、各クイズの「変更」から答えを選び直せます。

送信先が空欄の間は、手元のプレビューに主催者向けの案内が表示されます。この案内は公開したクイズページには表示されません。

## クイズページを公開する

自動公開を有効にすると、Pull Request（PR）を `main` に merge するたびに、GitHub Actions がテストとビルドを実行し、クイズページを GitHub Pages に公開します。手元で Node.js を実行する必要はありません。

### GitHub Pages の自動公開を有効にする（初回のみ）

準備中のクイズを誤って公開しないよう、`QUIZ_DEPLOY` が未設定の間はテストとビルドだけを実行します。集計なしで公開する場合は `pages` を指定します。

1. 作成した Repository の **Settings → Pages → Source** で **GitHub Actions** を選びます。
2. **Settings → Secrets and variables → Actions → Variables** を開きます。
3. **New repository variable** を押し、**Name** に `QUIZ_DEPLOY`、**Value** に `pages` を入力して保存します。

非公開の Repository で GitHub Pages を利用するには、[対応するプラン](https://docs.github.com/ja/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)が必要です。利用できない場合は、Repository を非公開にしたまま[手動で公開](./docs/manual.md)できます。

> [!NOTE]
> Repository が非公開でも、クイズページはゲスト以外の人が閲覧できる場合があります。質問文や選択肢には公開してもよい内容だけを使ってください。

### PR を作成して merge する

1. 作業用の branch で変更を commit し、GitHub に push します。続いて、`main` 向けの PR を作成します。
2. **Test and build** が成功したら PR を merge します。失敗した場合は **Actions** でエラーを確認し、修正を同じ branch に push します。
3. 公開が完了したら、その PR のコメント欄で「クイズを開く」を押します。公開先の URL は **Settings → Pages** でも確認できます。

```mermaid
flowchart LR
    A["PR を作成"] --> B["テストとビルド"]
    B -->|成功後に merge| C["GitHub Pages に公開"]
    C -->|公開成功| D["PR に URL をコメント"]
```

クイズを変更するときも、ブラウザで試してから新しい PR を作成して merge します。更新後も同じ URL を使えます。

## 動作を確認する

- [ ] **クイズに回答する** — スマートフォンで公開 URL を開き、テスト用の名前で回答します。集計なしの場合は「回答が完了しました」と表示されます。「最初からやり直す」を押すと、保存した名前と回答が消えます。
- [ ] **案内画面を開く** — 公開 URL の末尾の `/` に続けて `quiz-invite.html` を入力します。参加用の URL が表示されるので、会場で投影したり、印刷したりできます。
- [ ] **QR コードを使う場合** — 参加用の URL で QR コードを作成し、`img/qr.png` に保存します。`img/` がなければ作成します。PR を merge して再公開したら、案内画面の QR コードを読み取ってクイズが開くことを確認します。

クイズを始めてから24時間以内なら、同じ端末の同じブラウザで続きから回答できます。ブラウザで保存を制限している場合は、ページを閉じると回答が消えます。

表示が変わらないときや PR にコメントが届かないときは、[GitHub Actions の確認方法](./docs/github-actions.md)をご覧ください。

## Google Sheets と連携する

**回答を集計したい場合だけ設定します。** Google Apps Script（GAS）で正誤を判定し、ゲストの名前、回答、得点、受信時刻などを Google Sheets に記録します。ゲストのブラウザには正解や得点を送りません。

[Google Sheets との連携手順](./docs/google-sheets.md)に沿って、初回のみスプレッドシートと GAS を用意します。連携後は PR を merge すると、GitHub Actions が採点用のスクリプトを更新してからクイズページを公開します。

## Contributing

不具合の報告、機能の提案、使い方の質問は [Issues](https://github.com/usuginus/wedding-quiz-kit/issues/new/choose) で受け付けています。ドキュメントの修正も歓迎します。

- [Contributing](./CONTRIBUTING.md) — 開発環境の準備と Pull Request の送り方
- [Code of Conduct](./CODE_OF_CONDUCT.md) — プロジェクトに参加するときの行動規範

## Security

脆弱性を見つけたら、[Security Policy](./SECURITY.md) に沿って非公開でお知らせください。

## License

コードは [MIT License](./LICENSE) で公開しています。

見出しに使う欧文フォント [Great Vibes](https://fonts.google.com/specimen/Great+Vibes) は、[SIL Open Font License 1.1](./fonts/OFL.txt) に基づいて同梱しています。ページを開いても Google Fonts への通信は発生しません。
