// (c) 2026 Jose AI (https://www.linhut.cn)
// https://github.com/linhut/dsh-stock-terminal
// Licensed under the MIT License. See the LICENSE file for details.

// tests/dict.test.js — 本地词典增量（P3）行为测试。
//
// 客户端是单文件 bundle（经 ModuleLoader 加载，浏览器里跑），无法直接 import。
// 这里**从 bundle 原文抽取词典段**，配上最小 stub 放进 vm 执行 —— 测的是真实
// 上线代码，而不是另写一份等价实现（避免"测试绿了、线上还是错的"）。

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { createContext, runInContext } from "node:vm";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const clientSrc = readFileSync(join(ROOT, "lib", "client.js"), "utf8");

const START_MARK = "const USER_DICT_KEY";
const END_MARK = "/** 调用宿主 suggest 代理";

/** 抽出 bundle 里"本地词典 + 搜索"这一段（含 SYMBOL_DICT 静态词典）。 */
function extractDictSection() {
	const start = clientSrc.indexOf(START_MARK);
	const end = clientSrc.indexOf(END_MARK);
	assert.ok(start > 0, "未找到词典段起点 " + START_MARK);
	assert.ok(end > start, "未找到词典段终点 " + END_MARK);
	// persistUserDict 定义在存储段（词典段之后），单独抽出来拼在后面执行，
	// 这样它仍在同一作用域里，能用到 USER_DICT_KEY —— 跑的依然是真实代码。
	const persistMatch = clientSrc.match(/function persistUserDict\(\)[^\n]*\n/);
	assert.ok(persistMatch !== null, "未找到 persistUserDict 定义");
	return clientSrc.slice(start, end) + "\n" + persistMatch[0];
}

const DICT_SECTION = extractDictSection();

/**
 * 建一个带 localStorage / state / 符号规范化的沙箱，并执行抽取出的词典段。
 * 注意：切片自 `const USER_DICT_KEY` 起，天然包含 bundle 里真实的 loadJSON/saveJSON，
 * 因此持久化验证走真实的 localStorage 路径（不是替身函数）。
 * @param {string[]} seeded - 预设已持久化的词典（模拟"上次会话存过"）。
 */
function loadDictSandbox(seeded = []) {
	const store = Object.create(null);
	if (seeded.length > 0) store["dsh.stock.userDict.v1"] = JSON.stringify(seeded);
	const writes = [];
	const sandbox = {
		__store: store,
		localStorage: {
			getItem(key) { return key in store ? store[key] : null; },
			setItem(key, value) { store[key] = String(value); writes.push([key, value]); },
			removeItem(key) { delete store[key]; }
		},
		// 与 bundle 内实现一致的符号规范化（小写市场前缀）
		normalizeSymbol(symbol) {
			const value = String(symbol).trim();
			if (value.includes("/")) return value;
			const match = value.match(/^(SH|SZ|HK|US)([A-Za-z0-9.]+)$/);
			return match === null ? value : match[1].toLowerCase() + match[2];
		},
		state: { userDict: seeded }
	};
	sandbox.globalThis = sandbox;
	createContext(sandbox);
	runInContext(DICT_SECTION, sandbox, { filename: "client.js#dict" });
	return { sandbox, writes, store };
}

/** 同 sym 列表（跨 realm 数组要用宿主 Array.from 才不会在 deepStrictEqual 上栽） */
function symsOf(sandbox) {
	return Array.from(sandbox.state.userDict, (item) => item.sym);
}

test("加过的品种进入本地词典，可在下次搜索时被搜到", () => {
	const { sandbox } = loadDictSandbox();
	assert.equal(sandbox.isUserSymbol("sh603288"), false);
	sandbox.rememberSymbol({ sym: "sh603288", code: "603288", name: "海天味业", mkt: "A股" });
	assert.equal(sandbox.isUserSymbol("SH603288"), true, "大写输入也应识别（经 normalizeSymbol）");
	assert.equal(sandbox.state.userDict.length, 1);
	assert.equal(sandbox.state.userDict[0].name, "海天味业");

	const hits = sandbox.suggestSymbols("603288");
	assert.equal(hits.length > 0, true, "代码片段应搜到该品种");
	assert.equal(hits[0].sym, "sh603288");
	assert.equal(hits[0].name, "海天味业");
});

test("本地词典优先于静态词典（同 sym 不再重复出现）", () => {
	const { sandbox } = loadDictSandbox();
	// sh600519 在静态 SYMBOL_DICT 里是"贵州茅台"，用户加过后名称应取本地版本
	sandbox.rememberSymbol({ sym: "sh600519", code: "600519", name: "贵州茅台（自选备注版）", mkt: "A股" });
	const hits = sandbox.suggestSymbols("600519");
	const matched = hits.filter((h) => h.sym === "sh600519");
	assert.equal(matched.length, 1, "同一 sym 只应出现一次");
	assert.equal(matched[0].name, "贵州茅台（自选备注版）");
});

test("本地命中拿到加分：同匹配度下排前面", () => {
	const { sandbox } = loadDictSandbox();
	sandbox.rememberSymbol({ sym: "sz000001", code: "000001", name: "平安银行", mkt: "A股" });
	// sh000001 上证指数与 sz000001 平安银行都 startsWith("000001") 级别地匹配 "0000"
	const hits = sandbox.suggestSymbols("000001");
	assert.equal(hits[0].sym, "sz000001", "本地品种应排在静态品种之前");
});

test("重复加入会前置且不产生重复条目", () => {
	const { sandbox } = loadDictSandbox();
	sandbox.rememberSymbol({ sym: "sh603288", name: "海天味业" });
	sandbox.rememberSymbol({ sym: "sz300750", name: "宁德时代" });
	assert.deepEqual(symsOf(sandbox), ["sz300750", "sh603288"]);
	sandbox.rememberSymbol({ sym: "sh603288", name: "海天味业" });
	assert.deepEqual(symsOf(sandbox), ["sh603288", "sz300750"], "重复加入应前置");
	assert.equal(sandbox.state.userDict.length, 2, "不应产生重复条目");
});

test("词典有上限，按最近使用截断（不会无界增长）", () => {
	const { sandbox } = loadDictSandbox();
	// USER_DICT_MAX 是切片内的词法常量（不是沙箱全局），从源码读出来做一个合理性校验
	const limitMatch = DICT_SECTION.match(/USER_DICT_MAX\s*=\s*(\d+)/);
	assert.ok(limitMatch !== null, "应声明 USER_DICT_MAX");
	const limit = Number(limitMatch[1]);
	assert.ok(Number.isInteger(limit) && limit > 0 && limit <= 1000, "USER_DICT_MAX 应为合理正整数");
	for (let i = 0; i < limit + 20; i += 1) sandbox.rememberSymbol({ sym: "sh" + (600000 + i), name: "T" + i });
	assert.equal(sandbox.state.userDict.length, limit);
	// 最新加入的在最前，最老的被挤掉
	assert.equal(sandbox.state.userDict[0].sym, "sh" + (600000 + limit + 19));
	assert.equal(symsOf(sandbox).includes("sh600000"), false, "超出上限后最老条目应被移除");
});

test("占位不覆盖已有名称：先加代码、后拿到名称时再补全", () => {
	const { sandbox } = loadDictSandbox();
	sandbox.touchSymbol("sh601127", null);
	assert.equal(sandbox.state.userDict[0].name, "sh601127", "无名称时用代码占位");
	sandbox.touchSymbol("sh601127", { sym: "sh601127", name: "赛力斯", mkt: "A股" });
	assert.equal(sandbox.state.userDict[0].name, "赛力斯", "拿到名称后应补全");
	assert.equal(sandbox.state.userDict.length, 1);
	// 再次占位（无名称）不得把已有名称冲掉
	sandbox.touchSymbol("sh601127", null);
	assert.equal(sandbox.state.userDict[0].name, "赛力斯");
});

test("写入即持久化：key 固定、含时间戳，可跨会话恢复", () => {
	const { sandbox, writes, store } = loadDictSandbox();
	sandbox.rememberSymbol({ sym: "usNVDA", code: "NVDA", name: "英伟达", mkt: "美股" });
	assert.equal(writes.length, 1);
	assert.equal(writes[0][0], "dsh.stock.userDict.v1", "存储 key 固定，便于版本迁移");
	const saved = JSON.parse(store["dsh.stock.userDict.v1"]);
	assert.equal(saved[0].sym, "usNVDA");
	assert.equal(Number.isFinite(saved[0].ts), true, "应带 ts 便于排序/清理");

	// 用上次写入的内容重建沙箱 → 等价于"刷新页面后仍能搜到"
	const { sandbox: reloaded } = loadDictSandbox(saved);
	assert.equal(reloaded.isUserSymbol("usNVDA"), true);
	assert.equal(reloaded.suggestSymbols("nvda")[0].name, "英伟达");
});

test("市场标签自动推断（在线接口未给 mkt 时不至于空白）", () => {
	const { sandbox } = loadDictSandbox();
	for (const [sym, mkt] of [["sh600519", "A股"], ["sz000001", "A股"], ["hk00700", "港股"], ["usAAPL", "美股"], ["BTCUSDT", "加密"], ["USD/CNY", "外汇"]]) {
		sandbox.rememberSymbol({ sym });
		const entry = sandbox.state.userDict.find((x) => x.sym === sym);
		assert.equal(entry.mkt, mkt, sym + " 的市场标签");
	}
});

/* ---------- bundle 侧接线断言（抽取段之外的部分） ---------- */

test("bundle 已接线：addSymbol/持仓表单沉淀、渲染标注「本地」、存储字段校验", () => {
	// 加入自选时沉淀
	assert.match(clientSrc, /function addSymbol\(symbol, entry\)/);
	assert.match(clientSrc, /touchSymbol\(sym, entry\)/);
	// 持仓表单提交时沉淀
	assert.match(clientSrc, /touchSymbol\(symbol\)/);
	// localStorage 初始化逐字段校验（防手改/旧版本写坏）
	assert.match(clientSrc, /userDict: loadJSON\(USER_DICT_KEY, \[\]\)/);
	assert.match(clientSrc, /typeof it\.sym === "string"/);
	// 下拉里标注来源，用户能分辨本地词典与在线建议
	assert.match(clientSrc, /" · 本地"/);
	assert.match(clientSrc, /function persistUserDict\(\)/);
});
