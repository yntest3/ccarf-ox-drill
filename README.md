# CCAR-F 模擬試験 ○×ドリル

CCAR-F 模擬試験（第1回〜第5回、各60問）の各選択肢を「この選択肢は正解か？」の ○× 問題として出題する静的 Web アプリです（各回 約240問）。

## 機能
- 第1回〜第5回を選んで出題
- 出題範囲（すべて / 間違えた問題のみ）、分野（D1〜D5）、出題順（番号順 / シャッフル）、問題数を設定可能
- 回答ごとに正誤と選択肢の解説、その問題のすべての選択肢と正解を表示
- 結果画面で分野別の正答率と、間違えた問題の一覧を表示
- 成績と間違えた問題はブラウザ（localStorage）に保存

## ファイル構成
- `index.html` / `style.css` / `app.js` … アプリ本体（ビルド不要）
- `data/exams.json` … Excel から変換した問題データ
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
3. 数分後、`https://<ユーザー名>.github.io/<リポジトリ名>/` でスマホからアクセス可能

※ パブリックリポジトリの Pages は誰でも閲覧できます。問題データの公開範囲にご注意ください。
