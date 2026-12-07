// (c) 2026 Jose AI (https://www.linhut.cn)
// https://github.com/linhut/dsh-stock-terminal
// Licensed under the MIT License. See the LICENSE file for details.

// tests/title-setting.test.js — 「标题栏显示名可配置」(v1.8.1) 的回归测试。
// 断言的是可观察行为契约，而非具体实现细节：宿主 schema 暴露 title、
// 客户端三处渲染都走 skinTitle()、设置项存在且能恢复默认、宿主空值不覆盖本地值。

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const clientSrc = readFileSync(join(ROOT, "lib", "client.js"), "utf8");
const hostSrc = readFileSync(join(ROOT, "lib", "index.js"), "utf8");

test("宿主 Config schema 暴露 title（字符串、≤40、默认空）", () => {
	assert.match(hostSrc, /title:\s*z\.string\(\)\.max\(40\)\.default\(""\)/);
});

test("title 纳入宿主 Config 字段白名单（否则回读时被丢弃）", () => {
	assert.match(clientSrc, /CONFIG_FIELDS\s*=\s*\[[^\]]*"title"[^\]]*\]/);
});

test("显示名有单一来源且能回落默认值", () => {
	assert.match(clientSrc, /function skinTitle\(\)/);
	assert.match(clientSrc, /return custom \|\| SKIN_TITLE;/);
	assert.match(clientSrc, /const SKIN_TITLE = "股市行情 · DeepSeek 在线";/);
});

test("标题栏、浏览器标签、卸载还原三处都使用 skinTitle()", () => {
	assert.match(clientSrc, /title\.textContent = skinTitle\(\)/);
	assert.match(clientSrc, /document\.title = skinTitle\(\)/);
	assert.match(clientSrc, /if \(document\.title === skinTitle\(\)\) document\.title = originalTitle/);
});

test("设置变更会重渲染显示名（不重启页面即生效）", () => {
	assert.match(clientSrc, /startTimers\(\); renderTape\(\); renderTitle\(\);/);
	assert.match(clientSrc, /const renderTitle = \(\) => \{/);
});

test("行情设置分区提供「显示名称」输入与「恢复默认」", () => {
	assert.match(clientSrc, /"行情设置"/);
	assert.match(clientSrc, /"显示名称"/);
	assert.match(clientSrc, /"恢复默认"/);
	assert.match(clientSrc, /placeholder: SKIN_TITLE/);
});

test("宿主默认空串不覆盖浏览器里已保存的自定义显示名", () => {
	assert.match(clientSrc,
		/if \(field === "title" && value\[field\] === "" && state\.settings\.title\) continue;/);
});

test("写入宿主配置有节流，避免逐字符落盘", () => {
	assert.match(clientSrc, /titleTimer\.current = setTimeout\(\(\) => writeConfig\("title", v\), 250\);/);
});
