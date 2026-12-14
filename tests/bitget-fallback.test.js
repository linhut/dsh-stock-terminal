// (c) 2026 Jose AI (https://www.linhut.cn)
// https://github.com/linhut/dsh-stock-terminal
// Licensed under the MIT License. See the LICENSE file for details.

// tests/bitget-fallback.test.js — 加密行情 / K 线的 Bitget 备用源单测。
// 走真实 apply(ctx) + 路由处理链，用 globalThis.fetch 桩模拟 Binance / Bitget 上游，
// 验证：①Binance 缺失符号由 Bitget 补齐且字段换算正确；②Binance 整体不可用时全量回退；
// ③加密日 K 在 Binance 失败时回退 Bitget 并按 count 截断；④Bitget 也失败时仍按「无数据」降级。

import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");

const { apply } = await import(pathToFileURL(join(ROOT, "lib", "index.js")).href);

/** 极简 ctx：仅满足 apply 需要的 webServer.register 与 settings 可选注入。 */
function makeCtx() {
	const routes = [];
	const ctx = {
		logger: { warn: () => {} },
		inject(services, callback) {
			if (services.includes("settings")) {
				callback({ settings: { configure() {} } });
			}
		},
		effect(fn) {
			const disposer = fn();
			return typeof disposer === "function" ? disposer : () => {};
		},
		webServer: {
			register(route) {
				routes.push(route);
				return () => {};
			}
		}
	};
	return { ctx, routes };
}

/** 极简 req/res 桩，捕获 JSON 响应。 */
function stubExchange(url, headers = {}) {
	let status = 0;
	const chunks = [];
	let markEnded;
	const ended = new Promise((resolve) => { markEnded = resolve; });
	const res = {
		writeHead(code) { status = code; },
		end(chunk) { if (chunk !== undefined) chunks.push(String(chunk)); markEnded(); },
		ended,
		get status() { return status; },
		get body() { return JSON.parse(chunks.join("")); }
	};
	const req = { url, method: "GET", headers: { host: "127.0.0.1:3080", ...headers } };
	return { req, res };
}

/** 构造一个 Bitget v3 ticker 行。 */
function bitgetTicker(symbol, { last = "100", open = "90", pct = "0.1", high = "105", low = "88", vol = "1000" } = {}) {
	return {
		symbol,
		lastPrice: last,
		openPrice24h: open,
		highPrice24h: high,
		lowPrice24h: low,
		price24hPcnt: pct,
		volume24h: vol
	};
}

/** 构造 Bitget v3 K 线行：[ms, o, h, l, c, baseVol]。 */
function bitgetBar(ms, o, h, l, c, v) {
	return [String(ms), String(o), String(h), String(l), String(c), String(v)];
}

async function hitQuotes(routes, symbols) {
	const route = routes.find((r) => r.path === "/plugins/dsh-stock/api/quotes");
	const { req, res } = stubExchange(`/plugins/dsh-stock/api/quotes?symbols=${encodeURIComponent(symbols)}`, {
		"sec-fetch-site": "same-origin"
	});
	await route.handler(req, res);
	await res.ended;
	return res.body;
}

async function hitKline(routes, symbol, count, period = "day") {
	const route = routes.find((r) => r.path === "/plugins/dsh-stock/api/kline");
	const { req, res } = stubExchange(
		`/plugins/dsh-stock/api/kline?symbol=${encodeURIComponent(symbol)}&count=${count}&period=${period}`,
		{ "sec-fetch-site": "same-origin" }
	);
	await route.handler(req, res);
	await res.ended;
	return res.body;
}

test("加密行情：Binance 返回部分符号，缺失的由 Bitget 补齐且字段换算正确", async () => {
	const originalFetch = globalThis.fetch;
	globalThis.fetch = async (url) => {
		const href = String(url);
		if (href.includes("binance")) {
			// Binance 只给了 BTC；ETH 缺失
			return {
				ok: true,
				json: async () => [{
					symbol: "BTCUSDT", lastPrice: "50000", priceChange: "1000",
					priceChangePercent: "2.0", highPrice: "51000", lowPrice: "49000",
					openPrice: "49000", volume: "123"
				}]
			};
		}
		if (href.includes("bitget.com") && href.includes("/market/tickers")) {
			assert.match(href, /symbol=ETHUSDT/, "只应请求缺失的 ETH");
			return { ok: true, json: async () => ({ code: "00000", data: [bitgetTicker("ETHUSDT", { last: "3000", open: "2500", pct: "0.2" })] }) };
		}
		return { ok: false, status: 404 };
	};
	try {
		const { ctx, routes } = makeCtx();
		apply(ctx, {});
		const body = await hitQuotes(routes, "BTCUSDT,ETHUSDT");
		assert.equal(body.ok, true);
		const byId = Object.fromEntries(body.quotes.map((q) => [q.symbol, q]));
		assert.equal(byId.BTCUSDT.source, "binance");
		assert.equal(byId.ETHUSDT.source, "bitget", "缺失符号应由 Bitget 补齐");
		assert.equal(byId.ETHUSDT.price, 3000);
		assert.equal(byId.ETHUSDT.changePct, 20, "price24hPcnt 小数应 ×100 转百分比");
		assert.equal(byId.ETHUSDT.changeAbs, 500, "涨跌额 = 现价 - 开盘");
		assert.equal(byId.ETHUSDT.name, "以太坊");
	} finally {
		globalThis.fetch = originalFetch;
	}
});

test("加密行情：Binance 整体不可用时全量回退 Bitget", async () => {
	const originalFetch = globalThis.fetch;
	globalThis.fetch = async (url) => {
		const href = String(url);
		if (href.includes("binance")) return { ok: false, status: 503 };
		if (href.includes("bitget.com") && href.includes("/market/tickers")) {
			const symbol = href.match(/symbol=([A-Z0-9]+)/)[1];
			return { ok: true, json: async () => ({ code: "00000", data: [bitgetTicker(symbol, { last: "42", open: "40", pct: "0.05" })] }) };
		}
		return { ok: false, status: 404 };
	};
	try {
		const { ctx, routes } = makeCtx();
		apply(ctx, {});
		const body = await hitQuotes(routes, "BTCUSDT");
		assert.equal(body.ok, true);
		assert.equal(body.quotes.length, 1);
		assert.equal(body.quotes[0].source, "bitget");
		assert.equal(body.quotes[0].price, 42);
	} finally {
		globalThis.fetch = originalFetch;
	}
});

test("加密日 K：Binance 失败回退 Bitget，并按 count 截断（Bitget 单页 90 根需翻页）", async () => {
	const originalFetch = globalThis.fetch;
	const bitgetKlineCalls = [];
	// 造 200 根日线：每页 90 根，endTime 翻页
	const allMs = Array.from({ length: 200 }, (_, i) => 1_700_000_000_000 + i * 86400_000);
	globalThis.fetch = async (url) => {
		const href = String(url);
		if (href.includes("binance")) return { ok: false, status: 503 };
		if (href.includes("bitget.com") && href.includes("/market/candles")) {
			bitgetKlineCalls.push(href);
			const m = href.match(/endTime=(\d+)/);
			// 按 endTime 返回该时刻之前最多 90 根（升序，含 endTime 这根）
			let list = allMs;
			if (m) list = allMs.filter((ms) => ms <= Number(m[1]));
			const slice = list.slice(-90);
			return {
				ok: true,
				json: async () => ({
					code: "00000",
					data: slice.map((ms) => bitgetBar(ms, 10, 12, 9, 11, 100))
				})
			};
		}
		return { ok: false, status: 404 };
	};
	try {
		const { ctx, routes } = makeCtx();
		apply(ctx, {});
		const body = await hitKline(routes, "BTCUSDT", 150, "day");
		assert.equal(body.ok, true);
		assert.equal(body.bars.length, 150, "应翻页凑够 150 根");
		assert.equal(body.bars[0].o, 10);
		assert.equal(body.bars[0].c, 11);
		assert.ok(bitgetKlineCalls.length >= 2, "150 根 > 90，至少翻 2 页");
		// 时间应升序、无重复
		const stamps = body.bars.map((b) => b.t);
		const sorted = [...stamps].sort();
		assert.deepEqual(stamps, sorted, "K 线应按时间升序");
		assert.equal(new Set(stamps).size, stamps.length, "翻页不应产生重复日期");
	} finally {
		globalThis.fetch = originalFetch;
	}
});

test("加密 K 线：Binance 与 Bitget 都失败时按「无数据」降级（ok:false 而非抛错）", async () => {
	const originalFetch = globalThis.fetch;
	globalThis.fetch = async () => ({ ok: false, status: 503 });
	try {
		const { ctx, routes } = makeCtx();
		apply(ctx, {});
		const body = await hitKline(routes, "BTCUSDT", 120, "day");
		assert.equal(body.ok, false);
		assert.deepEqual(body.bars, []);
	} finally {
		globalThis.fetch = originalFetch;
	}
});

test("加密行情：Binance 已覆盖全部符号时不触达 Bitget（正常路径零额外请求）", async () => {
	const originalFetch = globalThis.fetch;
	let bitgetCalls = 0;
	globalThis.fetch = async (url) => {
		const href = String(url);
		if (href.includes("binance")) {
			return {
				ok: true,
				json: async () => [{
					symbol: "BTCUSDT", lastPrice: "50000", priceChange: "1000",
					priceChangePercent: "2.0", highPrice: "51000", lowPrice: "49000",
					openPrice: "49000", volume: "123"
				}]
			};
		}
		if (href.includes("bitget.com")) bitgetCalls += 1;
		return { ok: false, status: 404 };
	};
	try {
		const { ctx, routes } = makeCtx();
		apply(ctx, {});
		const body = await hitQuotes(routes, "BTCUSDT");
		assert.equal(body.quotes[0].source, "binance");
		assert.equal(bitgetCalls, 0, "Binance 已覆盖时不应请求 Bitget");
	} finally {
		globalThis.fetch = originalFetch;
	}
});

test("Bitget K 线：周/月周期使用原生 interval=1W/1M", async () => {
	const originalFetch = globalThis.fetch;
	const seen = [];
	globalThis.fetch = async (url) => {
		const href = String(url);
		if (href.includes("binance")) return { ok: false, status: 503 };
		if (href.includes("bitget.com") && href.includes("/market/candles")) {
			seen.push(href);
			return { ok: true, json: async () => ({ code: "00000", data: [bitgetBar(1_700_000_000_000, 1, 2, 0.5, 1.5, 10)] }) };
		}
		return { ok: false, status: 404 };
	};
	try {
		const { ctx, routes } = makeCtx();
		apply(ctx, {});
		await hitKline(routes, "BTCUSDT", 20, "week");
		assert.ok(seen.some((u) => u.includes("interval=1W")), "周 K 应使用 interval=1W");
		seen.length = 0;
		await hitKline(routes, "BTCUSDT", 20, "month");
		assert.ok(seen.some((u) => u.includes("interval=1M")), "月 K 应使用 interval=1M");
	} finally {
		globalThis.fetch = originalFetch;
	}
});
