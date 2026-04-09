# Solicitation Counter Rules

## Purpose
郵便局窓口の営業担当者が、日々の声掛け活動を自己記録し、
ファネル型の転換率・活動推移・月間実績を振り返るためのツール。

自己コーチング・活動改善を目的とする。
上司が監視するためのツールではなく、担当者自身が活動を把握し、
日々の行動を振り返るための支援ツールである。

## Data Handling
- 顧客の個人情報は一切保存しない
- 保存するのは日次の活動カウント（件数）・詳細分類・短いメモのみ
- データは localStorage に保存（ブラウザ内完結）
- サーバーへのデータ送信は行わない

## Counter Items（営業フロー順）
| キー | 意味 |
|------|------|
| approaches | 声掛け件数（最初の一声） |
| conversations | 会話化件数（少し会話が続いた） |
| needs | ニーズ把握件数（悩みや状況を聞けた） |
| proposals | 提案実施件数（状況に合わせて説明した） |
| documents | 資料渡し件数 |
| appointments | 次回アポ取得件数 |
| contracts | 成約件数 |
| rejections | 断り件数 |

## Detail Classifications（任意入力）

### 断り理由（rejectReasons）
| キー | 意味 |
|------|------|
| time | 時間がない |
| noInterest | 興味がない |
| alreadyJoined | 既加入 |
| familyConsult | 家族相談 |
| badTiming | 今はタイミングでない |
| other | その他 |

- 主要項目の「断り」とは独立して記録
- 件数の差がある場合は注意表示

### 商品カテゴリ（productCategories）
| キー | 意味 |
|------|------|
| nisa | NISA |
| insurance | 保険 |
| cancer | がん保険 |
| education | 学資 |
| inheritance | 相続 |
| savings | 貯蓄 |
| other | その他 |

- 主要8項目とは独立して記録
- どの商品領域で会話・提案・反応があったかの概要記録

## Rate Calculations（ファネル転換率）
- 会話化率 = 会話化 ÷ 声掛け
- ニーズ把握率 = ニーズ把握 ÷ 会話化
- 提案化率 = 提案実施 ÷ ニーズ把握
- アポ率 = 次回アポ ÷ 提案実施
- 成約率 = 成約 ÷ 提案実施

## Data Version
- version 1: 初期（5フィールド）
- version 2: 会話化・ニーズ把握・提案実施を追加、memos追加
- version 3: rejectReasons・productCategories を日次データに追加
- マイグレーション: 旧データの不足フィールドは自動的に 0 で補完

## Tech Stack
- Vanilla HTML/CSS/JavaScript
- Chart.js v4（ローカル配置）
- Express 静的サーバー（port 3001）
- localStorage によるデータ永続化
