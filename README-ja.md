# niconico-mylist-video-checker

ニコニコ動画のマイリストを取得し、新しい動画が追加されたら Discord に通知するツールです。

この README は [README.md](README.md) の日本語訳です。

## 特徴

- 監視対象マイリストの動画を全ページ分取得
- 新着動画ごとに Discord へ Embed（タイトル・動画長・投稿者）を送信（Bot トークンとチャンネル ID、または Webhook URL を使用）
- 通知済み動画を記録し、10 分ごとに再チェック
- マイリストを初めてチェックしたとき（初回実行時、または監視リストへ追加した直後）は、現在の動画を記録するだけで通知しない
- マイリストの取得に失敗した場合は、エラーをログに出力してそのリストをスキップし、他のリストの処理は続行する（実行は終了コード 1 で終了する）

## インストール手順

### 1. Docker Compose 構成ファイルを作成

以下の内容で `compose.yml` ファイルを作成します。

```yaml
services:
  app:
    image: book000/niconico-mylist-video-checker:latest
    volumes:
      - ./data:/data
    init: true
```

### 2. 設定ファイルを作成

`data` ディレクトリに以下のファイルを作成します。

`config.json` は Discord の設定です。`token` と `channelId`、または `webhookUrl` のどちらかを設定します。

```json
{
  "discord": {
    "token": "YOUR_DISCORD_TOKEN",
    "channelId": "YOUR_CHANNEL_ID"
  }
}
```

```json
{
  "discord": {
    "webhookUrl": "YOUR_DISCORD_WEBHOOK_URL"
  }
}
```

`watch-my-lists.json` は監視するマイリスト ID（`https://www.nicovideo.jp/mylist/<ID>` の数字）の JSON 配列です。このファイルが無いとエラーで終了します。

```json
[12345678, 23456789]
```

### 3. サービスを起動

```bash
docker compose up -d
```

イメージはビルド時に TypeScript をコンパイルし、コンパイル済みの JavaScript を `node` で実行します。コンテナは、チェックを実行して 10 分待機することを繰り返します。通知済み動画 ID は `data/mylist.json` に保存されます。削除すると最初からやり直しになります（次回実行では通知されません）。このファイルはアトミックに置き換えられます。破損した場合は、ファイル名を示すエラーで終了するため、修正または削除してください（削除すると通知なしで初期化からやり直します）。初期化はマイリストごとに行われ、ファイルにまだ無いマイリストは通知せずに記録されます。取得に失敗したマイリストは保存済みの状態が保持されます。Discord のエラーで実行が中断された場合も、それまでに通知した動画は保存されるため、次回の実行では失敗した動画とそれ以降の動画だけが送信されます。

## 設定

Docker イメージは次の環境変数を設定しています。

| 変数 | イメージでの既定値 | 説明 |
|---|---|---|
| `CONFIG_PATH` | `/data/config.json` | Discord 設定ファイルのパス |
| `WATCH_MY_LISTS_PATH` | `/data/watch-my-lists.json` | 監視対象マイリスト ID ファイルのパス |
| `MY_LIST_PATH` | `/data/mylist.json` | 通知済み動画の状態ファイルのパス |
| `LOG_DIR` | `/data/logs` | ログファイルのディレクトリ |

## 開発

```bash
pnpm install
pnpm build   # src/ を dist/ にコンパイルする
pnpm start   # コンパイル済みの dist/main.js を実行し、./data/config.json、./watch-my-lists.json、./mylist.json を読み込む
pnpm dev     # tsx watch で src/main.ts を実行する（開発専用）
pnpm lint
```

## ライセンス

このプロジェクトは [MIT License](LICENSE) のもとで公開されています。
