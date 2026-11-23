// (c) 2026 Jose AI (https://www.linhut.cn)
// https://github.com/linhut/dsh-stock-terminal
// Licensed under the MIT License. See the LICENSE file for details.

// tests/plugin.test.js — 宿主端（server half）单元测试：以真实 apply(ctx, config)
// 驱动路由注册与设置命名空间接入（对应 awesome-dsh-plugin Checklist「真实可调用」）。

import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");

const { name, inject, Config, apply } = await import(pathToFileURL(join(ROOT, "lib", "index.js")).href);

/** 构造一个最小 Cordis ctx：webServer.register 记录路由，settings 可选注入。
 * settingsApi 模拟两种宿主：0.2.x 只有 configure；0.1.x 只有 installSection。 */
function makeCtx({ withSettings = true, settingsApi = "configure", registerError = null } = {}) {
	const routes = [];
	const disposers = [];
	const calls = { settingsInstall: false, settingsConfigure: false, effects: 0 };
	const ctx = {
		logger: { warn: () => {} },
		routes,
		calls,
		inject(services, callback) {
			if (withSettings && services.includes("settings")) {
				const settings = settingsApi === "configure"
					? {
						configure(presentation) {
							calls.settingsConfigure = true;
							assert.equal(presentation.auto, true);
						}
					}
					: {
						installSection(owner, ns, schema, entry, hooks) {
							calls.settingsInstall = true;
							assert.equal(typeof hooks.setSource, "function");
							assert.equal(typeof hooks.onChange, "function");
							hooks.setSource(() => entry);
							hooks.onChange();
						}
					};
				callback({ settings });
			}
		},
		effect(fn) {
			calls.effects += 1;
			const disposer = fn();
			if (typeof disposer === "function") disposers.push(disposer);
			return disposer;
		},
		webServer: {
			register(route) {
				if (registerError) throw registerError;
				routes.push(route);
				return () => {};
			}
		}
	};
	return { ctx, routes, disposers, calls };
}

/** 构造极简 req/res 桩（JSON 响应捕获）。 */
function stubExchange(url, headers = {}) {
	let status = 0;
	const bodyChunks = [];
	let markEnded;
	const ended = new Promise((resolve) => { markEnded = resolve; });
	const res = {
		writeHead(code) { status = code; },
		end(chunk) { if (chunk !== undefined) bodyChunks.push(String(chunk)); markEnded(); },
		ended,
		get status() { return status; },
		get body() { return JSON.parse(bodyChunks.join("")); }
	};
	const req = { url, method: "GET", headers: { host: "127.0.0.1:3080", ...headers } };
	return { req, res };
}

test("模块导出符合 DSH 插件形状", () => {
	assert.equal(name, "ui-skin-stock");
	assert.deepEqual(inject, ["webServer"]);
	assert.equal(typeof apply, "function");
	assert.equal(typeof Config, "function"); // schemastery schema 以可调用函数形态导出
});

test("apply 注册 5 条 API 路由（真实调用路径）", () => {
	const { ctx, routes, disposers } = makeCtx();
	const returned = apply(ctx, { refreshMs: 30000, showTape: true });
	assert.equal(routes.length, 5);
	const paths = routes.map((r) => r.path);
	assert.ok(paths.includes("/plugins/dsh-stock/api/quotes"));
	assert.ok(paths.includes("/plugins/dsh-stock/api/suggest"));
	assert.ok(paths.includes("/plugins/dsh-stock/api/kline"));
	assert.ok(paths.includes("/plugins/dsh-stock/api/minute"));
	assert.ok(paths.includes("/plugins/dsh-stock/api/stream"));
	assert.ok(routes.every((r) => r.kind === "exact" && typeof r.handler === "function"));
	// 回收：effect disposer 存在且可执行
	assert.equal(typeof returned, "undefined"); // apply 本身无返回，回收经 ctx.effect
	assert.equal(disposers.length >= 1, true);
	disposers.forEach((d) => d());
	assert.equal(routes.length, 5); // disposer 不主动清空外部数组，仅象征生命周期
});

test("设置接入优先 configure({auto})，无该能力时回退 installSection", () => {
	const modern = makeCtx({ settingsApi: "configure" });
	apply(modern.ctx, {});
	assert.equal(modern.calls.settingsConfigure, true, "0.2.x 应调用 settings.configure");
	assert.equal(modern.calls.settingsInstall, false, "有 configure 时不应再调已移除的 installSection");

	const legacy = makeCtx({ settingsApi: "installSection" });
	apply(legacy.ctx, {});
	assert.equal(legacy.calls.settingsInstall, true, "0.1.x 应回退 installSection");

	// 设置服务缺席时不得抛错（可选接线）
	const { ctx: ctx2 } = makeCtx({ withSettings: false });
	assert.doesNotThrow(() => apply(ctx2, {}));
});

test("quotes 路由拒绝非法符号（400 + invalid-symbol）", async () => {
	const { ctx, routes } = makeCtx();
	apply(ctx, {});
	const route = routes.find((r) => r.path === "/plugins/dsh-stock/api/quotes");
	const { req, res } = stubExchange("/plugins/dsh-stock/api/quotes?symbols=%3Brm%20-rf", {
		"sec-fetch-site": "same-origin"
	});
	await route.handler(req, res);
	assert.equal(res.status, 400);
	assert.equal(res.body.ok, false);
	assert.match(res.body.error, /invalid-symbol|too-many/);
});

test("quotes 路由拒绝跨站请求（403 同源护栏）", async () => {
	const { ctx, routes } = makeCtx();
	apply(ctx, {});
	const route = routes.find((r) => r.path === "/plugins/dsh-stock/api/quotes");
	const { req, res } = stubExchange("/plugins/dsh-stock/api/quotes?symbols=sh600519", {
		"sec-fetch-site": "cross-site"
	});
	await route.handler(req, res);
	assert.equal(res.status, 403);
	assert.equal(res.body.error, "cross-site-request-rejected");
});

test("suggest 路由拒绝超长 key（400 invalid-key）", async () => {
	const { ctx, routes } = makeCtx();
	apply(ctx, {});
	const route = routes.find((r) => r.path === "/plugins/dsh-stock/api/suggest");
	const { req, res } = stubExchange("/plugins/dsh-stock/api/suggest?key=" + "a".repeat(51), {
		"sec-fetch-site": "same-origin"
	});
	await route.handler(req, res);
	assert.equal(res.status, 400);
	assert.equal(res.body.error, "invalid-key");
});

test("minute 路由拒绝非法符号（与 kline 同源校验）", async () => {
	const { ctx, routes } = makeCtx();
	apply(ctx, {});
	const route = routes.find((r) => r.path === "/plugins/dsh-stock/api/minute");
	const { req, res } = stubExchange("/plugins/dsh-stock/api/minute?symbol=%3B%2Fetc%2Fpasswd", {
		"sec-fetch-site": "same-origin"
	});
	await route.handler(req, res);
	assert.equal(res.status, 400);
	assert.match(res.body.error, /invalid-symbol/);
});

test("kline 路由拒绝非法符号（400 invalid-symbol）", async () => {
	const { ctx, routes } = makeCtx();
	apply(ctx, {});
	const route = routes.find((r) => r.path === "/plugins/dsh-stock/api/kline");
	const { req, res } = stubExchange("/plugins/dsh-stock/api/kline?symbol=../../etc%2Fpasswd", {
		"sec-fetch-site": "same-origin"
	});
	await route.handler(req, res);
	assert.equal(res.status, 400);
	assert.match(res.body.error, /invalid-symbol/);
});

test("quotes 按 60 符号分片请求腾讯（120 符号 → 2 次上游）", async () => {
	const originalFetch = globalThis.fetch;
	const calls = [];
	globalThis.fetch = async (url) => {
		calls.push(String(url));
		const list = String(url).match(/q=([^&]+)/)[1].split(",");
		const body = list.map((s) => {
			const f = new Array(35).fill("0");
			f[0] = "1"; f[1] = s; f[2] = s; f[3] = "10"; f[4] = "9.5";
			f[31] = "0.5"; f[32] = "5.26"; f[33] = "10.2"; f[34] = "9.4";
			return 'v_' + s + '="' + f.join("~") + '";';
		}).join("");
		return { ok: true, arrayBuffer: async () => new TextEncoder().encode(body).buffer };
	};
	try {
		const { ctx, routes } = makeCtx();
		apply(ctx, {});
		const route = routes.find((r) => r.path === "/plugins/dsh-stock/api/quotes");
		const symbols = Array.from({ length: 120 }, (_, i) => "sh" + String(600000 + i)).join(",");
		const { req, res } = stubExchange("/plugins/dsh-stock/api/quotes?symbols=" + encodeURIComponent(symbols), {
			"sec-fetch-site": "same-origin"
		});
		await route.handler(req, res);
		await res.ended;
		assert.equal(calls.length, 2, "120 个符号应拆成 2 批");
		assert.equal(res.body.ok, true);
		assert.equal(res.body.quotes.length, 120);
	} finally {
		globalThis.fetch = originalFetch;
	}
});

test("quotes 缓存键与符号顺序无关（反序命中同一缓存）", async () => {
	const originalFetch = globalThis.fetch;
	let calls = 0;
	globalThis.fetch = async (url) => {
		calls += 1;
		const list = String(url).match(/q=([^&]+)/)[1].split(",");
		const body = list.map((s) => {
			const f = new Array(35).fill("0");
			f[0] = "1"; f[1] = s; f[2] = s; f[3] = "10"; f[4] = "9.5";
			f[31] = "0.5"; f[32] = "5.26"; f[33] = "10.2"; f[34] = "9.4";
			return 'v_' + s + '="' + f.join("~") + '";';
		}).join("");
		return { ok: true, arrayBuffer: async () => new TextEncoder().encode(body).buffer };
	};
	try {
		const { ctx, routes } = makeCtx();
		apply(ctx, {});
		const route = routes.find((r) => r.path === "/plugins/dsh-stock/api/quotes");
		const hit = async (query) => {
			const { req, res } = stubExchange("/plugins/dsh-stock/api/quotes?symbols=" + encodeURIComponent(query), {
				"sec-fetch-site": "same-origin"
			});
			await route.handler(req, res);
			await res.ended;
			return res.body;
		};
		await hit("sh600519,sz000001");
		await hit("sz000001,sh600519");
		assert.equal(calls, 1, "反序请求应命中同一缓存");
	} finally {
		globalThis.fetch = originalFetch;
	}
});

test("quotes 输入去重后不重复请求上游", async () => {
	const originalFetch = globalThis.fetch;
	const batchSizes = [];
	globalThis.fetch = async (url) => {
		const list = String(url).match(/q=([^&]+)/)[1].split(",");
		batchSizes.push(list.length);
		return { ok: true, arrayBuffer: async () => new TextEncoder().encode("").buffer };
	};
	try {
		const { ctx, routes } = makeCtx();
		apply(ctx, {});
		const route = routes.find((r) => r.path === "/plugins/dsh-stock/api/quotes");
		const { req, res } = stubExchange("/plugins/dsh-stock/api/quotes?symbols=sh600519,sh600519,sh600519", {
			"sec-fetch-site": "same-origin"
		});
		await route.handler(req, res);
		await res.ended;
		assert.deepEqual(batchSizes, [1], "重复符号应先去重再请求");
	} finally {
		globalThis.fetch = originalFetch;
	}
});

test("上游连续失败 5 次后熔断：第 6 次直接快速失败、不再请求上游", async () => {
	const originalFetch = globalThis.fetch;
	let upstreamCalls = 0;
	// 上游整体不可用：一律 503（腾讯与兜底源都挂）
	globalThis.fetch = async (url) => {
		if (String(url).includes("gtimg.cn")) upstreamCalls += 1;
		return { ok: false, status: 503 };
	};
	try {
		const { ctx, routes } = makeCtx();
		apply(ctx, {});
		const route = routes.find((r) => r.path === "/plugins/dsh-stock/api/quotes");
		const hit = async (symbol) => {
			const { req, res } = stubExchange("/plugins/dsh-stock/api/quotes?symbols=" + encodeURIComponent(symbol), {
				"sec-fetch-site": "same-origin"
			});
			await route.handler(req, res);
			await res.ended;
			return res.body;
		};
		// 用不同符号绕开 5s 缓存，攒够 5 次连续失败
		for (let i = 0; i < 5; i += 1) {
			const body = await hit("sh60000" + i);
			assert.equal(body.ok, true, "单源失败仍应回 ok:true（降级为空切片）");
			assert.deepEqual(body.quotes, []);
		}
		assert.equal(upstreamCalls, 5, "前 5 次都在打腾讯");
		// 第 6 次：熔断开闸，不得再产生网络请求
		const sixth = await hit("sh600019");
		assert.equal(upstreamCalls, 5, "熔断期间不应再请求腾讯");
		assert.equal(sixth.ok, true, "熔断也只降级、不报错");
		assert.deepEqual(sixth.quotes, []);
	} finally {
		globalThis.fetch = originalFetch;
	}
});

test("熔断状态按源隔离：tencent 熔断不影响 binance 加密行情", async () => {
	const originalFetch = globalThis.fetch;
	const hits = [];
	globalThis.fetch = async (url) => {
		const href = String(url);
		hits.push(href);
		// 腾讯一律 503；Binance 正常返回一条
		if (href.includes("gtimg.cn")) return { ok: false, status: 503 };
		return {
			ok: true,
			json: async () => [
				{ symbol: "BTCUSDT", lastPrice: "60000", priceChange: "500", priceChangePercent: "0.84", highPrice: "61000", lowPrice: "59000", openPrice: "59500", volume: "1234" }
			]
		};
	};
	try {
		const { ctx, routes } = makeCtx();
		apply(ctx, {});
		const route = routes.find((r) => r.path === "/plugins/dsh-stock/api/quotes");
		const hit = async (symbols) => {
			const { req, res } = stubExchange("/plugins/dsh-stock/api/quotes?symbols=" + encodeURIComponent(symbols), {
				"sec-fetch-site": "same-origin"
			});
			await route.handler(req, res);
			await res.ended;
			return res.body;
		};
		// 先把 tencent 打到熔断
		for (let i = 0; i < 5; i += 1) await hit("sh60000" + i);
		hits.length = 0;
		// 混合请求：tencent 被熔断跳过，crypto 仍应正常返回
		const body = await hit("sh600519,BTCUSDT");
		assert.equal(body.ok, true);
		const crypto = body.quotes.find((q) => q.symbol === "BTCUSDT");
		assert.ok(crypto !== undefined, "binance 不应受 tencent 熔断影响");
		assert.equal(crypto.price, 60000);
		assert.equal(body.quotes.some((q) => q.symbol === "sh600519"), false, "tencent 熔断后该切片为空");
		assert.equal(hits.some((h) => h.includes("gtimg.cn")), false, "熔断期间不得再打腾讯");
	} finally {
		globalThis.fetch = originalFetch;
	}
});

// —— 以下三条为 2026-11 实测抓取的真实新浪载荷，用作兜底解析的黄金样本：
//    字段索引一旦漂移，这里立刻会红。上游是 GBK 编码，Node 无 GBK 编码器，
//    故把中文字段单独以 GBK 字节（hex）拼接，保证解码路径与真机一致。
//    苹果=c6bbb9fb  腾讯控股=ccdad1b6bfd8b9c9  贵州茅台=b9f3d6ddc3a9cca8
const gbk = (hex) => Buffer.from(hex, "hex");

/** 拼一条 `var hq_str_<code>="<parts>";`，parts 中的 Buffer 按原字节写入。 */
function sinaLine(code, parts) {
	const chunks = [Buffer.from(`var hq_str_${code}="`, "utf8")];
	for (const part of parts) chunks.push(typeof part === "string" ? Buffer.from(part, "utf8") : part);
	chunks.push(Buffer.from('";\n', "utf8"));
	return Buffer.concat(chunks);
}

const US_AAPL_FIELDS = ",342.5600,-1.90,2026-11-21 09:17:17,-6.6500,352.8650,354.3400,340.5600,360.8300,242.3500,80692545,39238490,4978144265577,8.30,41.270000,0.00,0.00,0.00,0.00,14532181999,63,344.8700,0.67,2.31,Nov 20 08:01PM EST,Nov 20 04:00PM EST,349.2100,8501945,1,2026,27866488016.0000,350.7157,341.5050,2913268991.2922,342.9050,349.2100,0,0";
const HK_00700_FIELDS = ",335.000,344.000,341.400,333.000,338.600,-5.400,-1.570,338.400,338.600,6159668950.580,18338386,12.308,0.000,631.641,333.000,2026/11/23,11:44:02,30|3,N|Y|Y,0.000|0.000|0.000,0|||0.000|0.000|0.000, |0,Y";
const SH_600519_FIELDS = ",1475.350,1485.750,1444.840,1478.000,1428.000,1443.500,1444.850,3774439,5458564486.000,600,1443.500,100,1443.270,200,1443.260,100,1443.240,100,1443.210,200,1444.850,200,1444.860,100,1444.870,400,1444.890,100,1444.920,2026-11-23,11:30:00,00,";

test("腾讯空切片时回退新浪（美股 gb_ / 港股 rt_hk / A股同码）", async () => {
	const originalFetch = globalThis.fetch;
	const seen = [];
	globalThis.fetch = async (url) => {
		const href = String(url);
		seen.push(href);
		if (href.includes("gtimg.cn")) {
			// 腾讯整体不可用：返回 200 但空载荷
			return { ok: true, arrayBuffer: async () => new TextEncoder().encode("").buffer };
		}
		if (href.includes("sinajs.cn")) {
			const list = href.split("list=")[1].split(",");
			const chunks = list.map((code) => {
				if (code === "gb_aapl") return sinaLine(code, [gbk("c6bbb9fb"), US_AAPL_FIELDS]);
				if (code === "rt_hk00700") return sinaLine(code, ["TENCENT,", gbk("ccdad1b6bfd8b9c9"), HK_00700_FIELDS]);
				if (code === "sh600519") return sinaLine(code, [gbk("b9f3d6ddc3a9cca8"), SH_600519_FIELDS]);
				return sinaLine(code, [""]);
			});
			const body = Buffer.concat(chunks);
			return { ok: true, arrayBuffer: async () => body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength) };
		}
		throw new Error("unexpected-url: " + href);
	};
	try {
		const { ctx, routes } = makeCtx();
		apply(ctx, {});
		const route = routes.find((r) => r.path === "/plugins/dsh-stock/api/quotes");
		const { req, res } = stubExchange("/plugins/dsh-stock/api/quotes?symbols=" + encodeURIComponent("usAAPL,hk00700,sh600519"), {
			"sec-fetch-site": "same-origin"
		});
		await route.handler(req, res);
		await res.ended;
		assert.equal(res.body.ok, true);
		const bySymbol = Object.fromEntries(res.body.quotes.map((q) => [q.symbol, q]));
		assert.equal(res.body.quotes.length, 3, "三个符号都应由新浪补齐");
		assert.ok(seen.some((u) => u.includes("hq.sinajs.cn/list=gb_aapl,rt_hk00700,sh600519")), "新浪请求码映射正确");

		// 美股：现价 342.56、涨跌额 -6.65、昨收 349.21（f[26]）
		assert.equal(bySymbol.usAAPL.source, "sina");
		assert.equal(bySymbol.usAAPL.price, 342.56);
		assert.equal(bySymbol.usAAPL.changeAbs, -6.65);
		assert.equal(bySymbol.usAAPL.changePct, -1.9);
		assert.equal(bySymbol.usAAPL.open, 352.865);
		assert.equal(bySymbol.usAAPL.high, 354.34);
		assert.equal(bySymbol.usAAPL.name, "苹果");

		// 港股：中文名取 f[1]、现价 338.6、涨跌额 -5.4、涨跌幅 -1.57
		assert.equal(bySymbol.hk00700.name, "腾讯控股");
		assert.equal(bySymbol.hk00700.price, 338.6);
		assert.equal(bySymbol.hk00700.changeAbs, -5.4);
		assert.equal(bySymbol.hk00700.changePct, -1.57);

		// A股：无涨跌额字段 → 用现价-昨收算出 -40.91 / -2.75%
		assert.equal(bySymbol.sh600519.name, "贵州茅台");
		assert.equal(bySymbol.sh600519.price, 1444.84);
		assert.ok(Math.abs(bySymbol.sh600519.changeAbs - (1444.84 - 1485.75)) < 1e-6);
		assert.ok(Math.abs(bySymbol.sh600519.changePct - ((1444.84 - 1485.75) / 1485.75) * 100) < 1e-6);
	} finally {
		globalThis.fetch = originalFetch;
	}
});

test("腾讯正常时不触发新浪兜底（少打一次上游）", async () => {
	const originalFetch = globalThis.fetch;
	const seen = [];
	globalThis.fetch = async (url) => {
		const href = String(url);
		seen.push(href);
		const list = href.match(/q=([^&]+)/)[1].split(",");
		const body = list.map((s) => {
			const f = new Array(35).fill("0");
			f[0] = "1"; f[1] = s; f[2] = s; f[3] = "10"; f[4] = "9.5";
			f[31] = "0.5"; f[32] = "5.26"; f[33] = "10.2"; f[34] = "9.4";
			return 'v_' + s + '="' + f.join("~") + '";';
		}).join("");
		return { ok: true, arrayBuffer: async () => new TextEncoder().encode(body).buffer };
	};
	try {
		const { ctx, routes } = makeCtx();
		apply(ctx, {});
		const route = routes.find((r) => r.path === "/plugins/dsh-stock/api/quotes");
		const { req, res } = stubExchange("/plugins/dsh-stock/api/quotes?symbols=" + encodeURIComponent("sh600519,usAAPL"), {
			"sec-fetch-site": "same-origin"
		});
		await route.handler(req, res);
		await res.ended;
		assert.equal(res.body.quotes.length, 2);
		assert.ok(res.body.quotes.every((q) => q.source === "tencent"));
		assert.equal(seen.some((u) => u.includes("sinajs.cn")), false, "腾讯齐全时不得请求新浪");
	} finally {
		globalThis.fetch = originalFetch;
	}
});

test("腾讯与新浪同时不可用时仍回 ok:true 空切片（不整体报错）", async () => {
	const originalFetch = globalThis.fetch;
	globalThis.fetch = async () => ({ ok: false, status: 503 });
	try {
		const { ctx, routes } = makeCtx();
		apply(ctx, {});
		const route = routes.find((r) => r.path === "/plugins/dsh-stock/api/quotes");
		const { req, res } = stubExchange("/plugins/dsh-stock/api/quotes?symbols=" + encodeURIComponent("usAAPL,hk00700"), {
			"sec-fetch-site": "same-origin"
		});
		await route.handler(req, res);
		await res.ended;
		assert.equal(res.status, 200);
		assert.equal(res.body.ok, true, "全部数据源失败也只降级，不抛网络错误");
		assert.deepEqual(res.body.quotes, []);
	} finally {
		globalThis.fetch = originalFetch;
	}
});

test("指标只进日志，不暴露 metrics/debug 端点（/stream 是已披露的业务路由）", () => {
	const { ctx, routes } = makeCtx();
	apply(ctx, {});
	assert.equal(routes.length, 5);
	for (const route of routes) {
		assert.doesNotMatch(route.path, /metrics|debug|stats|internal/i, "内部指标不得挂到可访问路由上");
	}
	// SSE 推送是给浏览器用的业务能力，必须已在 README 披露
	assert.ok(routes.some((r) => r.path === "/plugins/dsh-stock/api/stream"));
});

test("路由注册失败被捕获，不会向上抛出（GUI 启动不受影响）", () => {
	const { ctx } = makeCtx({ registerError: new Error("boom") });
	assert.doesNotThrow(() => apply(ctx, {}));
});