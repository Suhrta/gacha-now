# CLAUDE.md

このリポジトリで作業するときの前提情報。

## プロジェクト概要

**ガチャなう**（https://gacha-now.net）。カプセルトイ（ガチャガチャ）の新作情報DBサイト。Next.js 14（App Router）+ React 18 + Tailwind CSS、Vercelにデプロイ。バンダイ・タカラトミーアーツ・キタンクラブ等の公式サイトから自動収集したデータを表示する。

## ディレクトリ構成

- `app/` — App Routerのページ。`page.jsx`（トップ）、`item/[id]`（商品詳細）、`brand/[slug]`、`character/[slug]`、`series/[slug]`、`area/[slug]`、`release/[month]`、`ranking`、`shokugan`、`blog/[slug]`、`about`、`privacy`、`contact`、`operator`、`sitemap.js`、`llms.txt/route.js`、`opengraph-image.jsx`
- `components/` — 共通UIコンポーネント（`ProductCard.jsx`、`GachaMachine.jsx`、`ReceiptPaper.jsx`、`Header.jsx`、`Footer.jsx` など）
- `lib/` — 共通ロジック（`images.js`、`quality.js`、`release.js`、`affiliate.js`、`popularity.js` など）
- `data/` — 商品データ等のJSON/JS（下記参照）
- `scripts/` — データ収集・更新パイプライン（Node.js。独自の `package.json` あり。詳細は `scripts/README.md`）
- `posts/` — 自動生成された商品記事HTML
- `public/` — 静的アセット
- `docs/` — ドキュメント（楽天アフィリエイトリンク）
- `next.config.js` — リダイレクト設定。`data/products.json` と `data/retired-items.json` を読み、退役商品ページをブランドページへ301、旧 `/thumb/` をR2へ301、OG画像用の件数をenvへ埋め込む
- `vercel.json` — `data/instagram-posted-log.json` のみの変更ではデプロイをスキップ

## コマンド（package.json の scripts）

- `npm run dev` — 開発サーバー
- `npm run build` — 本番ビルド
- `npm run start` — 本番サーバー起動
- `npm run lint` — ESLint（`next lint`）

## データ

- `data/products.json` — ガチャ商品のメインDB。Next.jsアプリが直接読む
- `data/structured.json` / `data/collected.json` — スクレイパーの中間出力
- `data/retired-items.json` — 退役（`products.json` から削除）した商品の記録
- `data/shokugan.json` — 食玩データ
- `data/popularity.json` — GA4由来の人気データ
- `data/instagram-posted-log.json` — Instagram投稿ログ
- そのほか `blog-posts.json`、`ip-archive.json`、`rakuten-links.json` 等

自動更新: `.github/workflows/update-products.yml` が `scripts/` を順に実行する（`collect.js` → `structure.js` → `update.js` → `rebrand.js` → `enrich-official.js` → `generate-descriptions.js` → 食玩系 → 画像選定・`build-thumbs.js` → `generate-post.js` → `fetch-popularity.js` → `publish-instagram.js` など）。結果をmainへpushするとVercelが自動デプロイする。`update.js` は収集から3ヶ月経った商品を `products.json` から削除する（README記載）。

## GitHub Actionsワークフロー（.github/workflows/）

- `update-products.yml` — 商品データの収集・更新・説明文生成・投稿・通知の本体。`workflow_dispatch` のみで、外部の cron-job.org から毎日9時・18時（JST）に起動される
- `generate-blog.yml` — ブログ記事生成。定期実行は停止中（手動実行のみ）
- `popularity-check.yml` — GA4人気データ取得の手動確認用（コミットしない）
- `publish-instagram.yml` — Instagram投稿のバックフィル（手動実行、日付指定）
- `claude-implement.yml` — Issueに `claude-implement` ラベルが付くとClaude Codeが実装してPRを作る

## 作業ルール

- 変更は最小限にする。指示にないリファクタリングや機能追加はしない
- 本番データ（`data/` 配下のJSON等）や外部サービス（Instagram、R2、Discord、各種API）への直接書き込み・実行はしない。データ更新は `update-products.yml` に任せる
- 変更後は必ず `npm run build` を実行し、通ることを確認する。失敗したら修正する
- PR・コミットメッセージ・コード内コメントは日本語で書く（`.github/copilot-instructions.md` に従う）
- PRはmainへ作成し、マージはしない
