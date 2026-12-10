# Claude認定 模擬試験 ○×ドリル

Claude認定資格の模擬試験の各選択肢を「この選択肢は正解か？」の ○× 問題として出題する静的 Web アプリです。

| 資格 | 名称 | 各回の問題数 | ○×問題数（各回） |
|---|---|---|---|
| CCAR-F | Claude Certified Architect – Foundations | 60問 | 約240問 |
| CCAR-P | Claude Certified Architect – Professional | 70問 | 約280問 |
| CCDV-P | Claude Certified Developer – Professional | 70問 | 約280問 |

## 機能
- 資格（CCAR-F / CCAR-P / CCDV-P）と回（第1回〜第5回）を選んで出題
- 出題範囲（すべて / 間違えた問題のみ）、分野、出題順（番号順 / シャッフル）、問題数を設定可能
- シャッフル時は、正解回数が多い問題ほど出にくくなる（正解0回は通常、1回で3/4、2回で1/2、以降は正解するたびに半分。間違えると正解回数は0に戻る）
- 回答ごとに正誤と選択肢の解説、その問題のすべての選択肢と正解を表示
- 結果画面で分野別の正答率と、間違えた問題の一覧を表示
- 成績と間違えた問題はブラウザ（localStorage）に保存

## ファイル構成
- `index.html` / `style.css` / `app.js` … アプリ本体（ビルド不要）
- `data/certs.json` … 資格・回・分野の一覧
- `data/<資格コード>.json` … Excel から変換した問題データ（選んだ資格の分だけ読み込み）
- `.nojekyll` … GitHub Pages で Jekyll 処理を無効化

## ローカルで確認
`fetch` でデータを読むため、HTTP サーバー経由で開いてください。
```
python -m http.server 8000
# http://localhost:8000/ を開く
```

## GitHub Pages で公開
1. GitHub でリポジトリを作成し、このディレクトリの内容を push
2. リポジトリの Settings → Pages → Build and deployment で
   Source: "Deploy from a branch"、Branch: `main` / `/ (root)` を選んで Save
3. 数分後、`https://yntest3.github.io/ccarf-ox-drill/` でスマホからアクセス可能

※ パブリックリポジトリの Pages は誰でも閲覧できます。問題データの公開範囲にご注意ください。
