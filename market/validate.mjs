// (c) 2026 Jose AI (https://www.linhut.cn)
// https://github.com/linhut/dsh-stock-terminal
// Licensed under the MIT License. See the LICENSE file for details.

// market/validate.mjs — 用官方 @deepseek-ai/dsh-plugin-market-index 的
// parseMarketIndex 校验本目录的 format 1 索引，并确认安装规格固定到 40 位 commit。
// 该脚本只用于 CI / 本地发布前自检，不进 npm tarball（发布白名单不含 market/）。
//
// 用法：
//   DSH_MARKET_VALIDATOR=<官方包 lib/index.js 的绝对路径> node market/validate.mjs
//   未设置时按普通包名解析（需本机已安装 @deepseek-ai/dsh-plugin-market-index）。

import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";

const HERE = dirname(fileURLToPath(import.meta.url));
const INDEX_URL = "https://raw.githubusercontent.com/linhut/dsh-stock-terminal/main/market/index.json";
const validator = process.env.DSH_MARKET_VALIDATOR || "@deepseek-ai/dsh-plugin-market-index";
const spec = /^(?:file:|\/|[A-Za-z]:[/\\])/.test(validator)
  ? pathToFileURL(validator).href
  : validator;
const { parseMarketIndex, marketInstallTarget } = await import(spec);

const raw = JSON.parse(readFileSync(join(HERE, "index.json"), "utf8"));
const parsed = parseMarketIndex(raw, INDEX_URL);
if (parsed.format !== 1) throw new Error("format 必须为 1");
const plugin = parsed.plugins.find((item) => item.name === "dsh-stock-terminal");
if (plugin === undefined) throw new Error("索引缺少 dsh-stock-terminal 条目");
const version = plugin.versions[0];
const target = marketInstallTarget(plugin.name, version);
const sha = target.spec.split("#")[1] || "";
if (!target.spec.startsWith("git+https://github.com/linhut/dsh-stock-terminal.git#") ||
    !/^[0-9a-f]{40}$/.test(sha)) {
  throw new Error("安装规格未固定到 40 位小写 commit SHA: " + target.spec);
}
console.log(`[PASS] format 1 · ${plugin.name}@${version.version} · category=${plugin.metadata.category}`);
console.log(`[PASS] install spec: ${target.spec}`);
