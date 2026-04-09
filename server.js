/**
 * server.js — 静的ファイル配信サーバー
 *
 * 起動: node server.js
 * ブラウザで http://localhost:3001 を開く
 */

import express from "express";
import { fileURLToPath } from "url";
import { dirname } from "path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const app = express();

// ── 静的ファイル配信 ────────────────────────────────────────
app.use(express.static(__dirname));

// ── 起動 ────────────────────────────────────────────────────
const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
  console.log(`[Server] http://localhost:${PORT}`);
});
