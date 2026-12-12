# Security Policy

## 脆弱性を見つけた方へ

正解や参加者の情報が漏れる、第三者が集計結果を書き換えられるなどの問題は、[GitHub の非公開報告フォーム](https://github.com/usuginus/wedding-quiz-kit/security/advisories/new)からお知らせください。修正が公開されるまでは、詳細を公開の Issue や Pull Request に書かないでください。

報告には、分かる範囲で次の情報を添えてください。

- 影響を受ける commit やファイル、利用環境
- どのような条件で、誰にどんな影響があるか
- 自分の環境と架空のデータで再現する手順
- 回避策や修正案があれば、その内容

非公開の報告にも、実際の参加者の情報、正解表、スプレッドシートの共有リンク、認証情報は含めないでください。フォームを使えない場合は、詳細を伏せて[連絡方法だけを Issue でお問い合わせください](https://github.com/usuginus/wedding-quiz-kit/issues/new?template=question.yml)。

メンテナーは非公開のやり取りで影響を確認し、修正と情報公開の時期を報告者と相談します。

## 利用中の方へ

修正は原則として[公式 Repository の `main`](https://github.com/usuginus/wedding-quiz-kit) に反映します。テンプレートから作成した Repository は自動で更新されません。[Security Advisories](https://github.com/usuginus/wedding-quiz-kit/security/advisories) で影響範囲を確認し、必要な変更を取り込んで再公開してください。

- 本番用の Repository と集計用の Google Sheets は非公開にしてください。公開するのは、[ビルドで指定されたフォルダの中身](./docs/manual.md#公開用ファイルを生成する)だけです。
- 公開サイトでは、コンテンツセキュリティポリシー（CSP）で通信先を制限し、JavaScript と CSS の整合性を検証します。HTML 自体が書き換えられるとこれらの対策も無効になり得るため、公開先の管理権限は必要最小限に絞ってください。
- 設定ファイルは JavaScript として実行されます。外部から受け取った変更は、実行前に内容を確認してください。
- 認証情報を誤って公開した場合は、すぐに発行元で無効化し、再発行した値で設定を更新してください。
