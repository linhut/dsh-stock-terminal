// (c) 2026 Jose AI (https://www.linhut.cn)
// https://github.com/linhut/dsh-stock-terminal
// Licensed under the MIT License. See the LICENSE file for details.

// dsh-stock-terminal · 宿主端 (server half)
// 行情聚合代理：GET /plugins/dsh-stock/api/quotes?symbols=sh000001,hk00700,usAAPL,BTCUSDT,USD/CNY
// 数据源：
//   - 腾讯行情 qt.gtimg.cn  (A股/港股/美股/指数，返回 GBK 文本，用 TextDecoder('gbk') 解码)
//   - Binance data-api.binance.vision / api.binance.com（加密 24h ticker）
//   - Bitget api.bitget.com（加密 ticker + 日/周/月 K，Binance 不可用或缺少品种时回退）
//   - Frankfurter api.frankfurter.dev / .app（外汇，昨日基准价计算涨跌）
// 形态与 dsh-client-ui-skin-center 一致：cordis entry + ctx.webServer.register。
// 设置接入按宿主版本能力探测：0.2.x 用 ctx.settings.configure({auto:true})
// （installSection 已移除），0.1.x 回退 installSection。
// 可靠性：每个上游调用都经 core/breaker.js 的护栏（5 次连续失败 → 5s/10s/30s 熔断半开），
// 指标由 core/metrics.js 计数，每 5 分钟一行 info 日志（不暴露 HTTP 端点）。

import z from "@deepseek-ai/schemastery";
import { createMetrics, startMetricsReporter, METRICS_INTERVAL_MS } from "./core/metrics.js";
import { createBreaker } from "./core/breaker.js";

export const name = "ui-skin-stock";
export const inject = ["webServer"];

// 设置命名空间 schema，使本插件在系统设置 → 插件配置中可见；
// 同时作为插件 Config 导出，允许在 cordis.yml 里组合配置（schema 默认值在未配置时生效）。
const StockSettingsSchema = z.object({
  refreshMs: z.number().min(5000).max(120000).default(30000),
  showTape: z.boolean().default(true),
  // 标题栏显示名：留空用内置默认（"股市行情 · DeepSeek 在线"）
  title: z.string().max(40).default("")
});

/** 组合配置（cordis.yml `config` 字段），与设置命名空间共享同一 schema。 */
export const Config = StockSettingsSchema;
const STOCK_NS = "dsh-stock";

const API_PREFIX = "/plugins/dsh-stock/api";
const TENCENT_ENDPOINT = "https://qt.gtimg.cn/q=";
const BINANCE_ENDPOINTS = [
	"https://data-api.binance.vision/api/v3/ticker/24hr",
	"https://api.binance.com/api/v3/ticker/24hr"
];
// Bitget 公开现货备用源：Binance 不可用或缺少品种时补齐加密行情与日 K。
const BITGET_TICKER_ENDPOINT = "https://api.bitget.com/api/v3/market/tickers";
const BITGET_KLINE_ENDPOINT = "https://api.bitget.com/api/v3/market/candles";
// 注意：Bitget 的 interval 大小写敏感，且与小写含义不同（1m=分钟、1M=月），必须用大写 1D/1W/1M。
const BITGET_INTERVAL = { day: "1D", week: "1W", month: "1M" };
const FRANKFURTER_ENDPOINTS = [
	"https://api.frankfurter.dev/v1",
	"https://api.frankfurter.app/v1"
];
const SUGGEST_ENDPOINT = "https://suggest3.sinajs.cn/suggest/?type=11&key=";
// 腾讯单点兜底：腾讯缺失该符号时用新浪补齐（美股 gb_ / 港股 rt_hk / A股同码）。
// 字段布局已于 2026-11 实测确认（见 parseSinaQuoteRow 注释）；新浪要求带 Referer，否则 403。
const SINA_QUOTE_ENDPOINT = "https://hq.sinajs.cn/list=";
const SINA_REFERER = "https://finance.sina.com.cn";
const SINA_BATCH_SIZE = 60;
const BINANCE_INTERVAL = { day: "1d", week: "1w", month: "1M" };
const KLINE_ENDPOINT = "https://ifzq.gtimg.cn/appstock/app/fqkline/get";
// 腾讯 fqkline 对美股只返回 2 根（端点限制），美股回退到 Yahoo chart 日 K
const YAHOO_CHART_ENDPOINT = "https://query1.finance.yahoo.com/v8/finance/chart/";
const US_INDEX_YAHOO = { DJI: "^DJI", INX: "^GSPC", IXIC: "^IXIC" };
// 少于该根数视为数据不足，触发美股回退
const KLINE_MIN_BARS = 10;
const FETCH_TIMEOUT_MS = 8000;
const PREV_DAYS_BACK = 4;
// 短 TTL 缓存 + in-flight 去重：多客户端/多面板轮询同一批符号时只打一次上游，
// 既降低上游限流风险，也让并发请求共享同一次在途请求，响应更快更稳。
const QUOTES_CACHE_TTL_MS = 5000;
const SUGGEST_CACHE_TTL_MS = 30000;
// K 线是日级数据，变化慢，缓存 TTL 放宽
const KLINE_CACHE_TTL_MS = 60000;
// 分时是分钟级数据，TTL 收紧，兼顾去抖与时效
const MINUTE_CACHE_TTL_MS = 15000;
const KLINE_DEFAULT_COUNT = 120;
// 腾讯单请求符号上限：超过则分批并发，避免 URL 过长被上游截断
const TENCENT_BATCH_SIZE = 60;
// SSE 推送（/stream）：0.2.2 的 web 组合默认开 gzip（阈值 1KiB），SSE 被压缩就会缓冲、
// 实时性直接失效。响应头必须带 no-transform，且单帧尽量小；
// 客户端另有看门狗兜底（收不到帧就回退轮询），因此这里即便被中间件接管也不会把界面卡死。
const STREAM_HEARTBEAT_MS = 15000;
const STREAM_MAX_CONNECTIONS = 8;
const STREAM_DEFAULT_INTERVAL_MS = 30000;
const STREAM_MIN_INTERVAL_MS = 5000;
const STREAM_MAX_INTERVAL_MS = 60000;
const KLINE_MIN_COUNT = 20;
const KLINE_MAX_COUNT = 320;
// 分时单日天然约 240 点；设上限防御上游异常超大响应（防御式边界）
const MAX_MINUTE_POINTS = 480;
const CACHE_MAX_ENTRIES = 128;
const quotesCache = new Map();
const suggestCache = new Map();
const klineCache = new Map();
const minuteCacheMap = new Map();

// 观测与熔断：两个对象都是模块级单例（跨路由共享，才能对上"某个源整体挂了"的判断）。
// apply 时会重置一次，保证多次 apply / 多次单测之间不互相污染。
const metrics = createMetrics();
const breaker = createBreaker();

/**
 * 上游护栏：熔断开闸时快速失败（不产生网络请求），正常调用记录成功/失败与耗时。
 * 异常继续向上抛，由调用方决定"降级为空切片"还是"回 ok:false"。
 * @param source - 数据源名（tencent / binance / frankfurter / yahoo / sina）。
 */
async function runGuarded(source, run) {
	if (!breaker.allow(source)) {
		metrics.degraded(`${source}-circuit-open`);
		throw new Error(`circuit-open: ${source}`);
	}
	const started = Date.now();
	try {
		const value = await run();
		breaker.record(source, true);
		metrics.upstream(source, { ok: true, ms: Date.now() - started });
		return value;
	} catch (error) {
		breaker.record(source, false);
		metrics.upstream(source, { ok: false, ms: Date.now() - started });
		throw error;
	}
}

/**
 * runGuarded 的"不抛"版本：熔断或失败都返回 null。
 * 供"任一源失败都只丢该源切片、绝不整体报错"的聚合器使用（quotes / suggest）。
 */
async function runGuardedQuiet(source, run) {
	try {
		return await runGuarded(source, run);
	} catch {
		return null;
	}
}

function cacheGet(cache, key) {
	const entry = cache.get(key);
	if (entry === undefined) return undefined;
	if (entry.expires <= Date.now()) {
		cache.delete(key);
		return undefined;
	}
	return entry.promise;
}

function cacheSet(cache, key, promise, ttl) {
	cache.set(key, { expires: Date.now() + ttl, promise });
	// 简单 FIFO 上限，防止无界增长
	if (cache.size > CACHE_MAX_ENTRIES) {
		const oldest = cache.keys().next().value;
		if (oldest !== undefined) cache.delete(oldest);
	}
}

// 加密币展示名（与 dsh-fun-ticker 命名习惯一致）
const CRYPTO_NAMES = {
	BTCUSDT: "比特币",
	ETHUSDT: "以太坊",
	BNBUSDT: "BNB",
	SOLUSDT: "Solana",
	XRPUSDT: "瑞波币",
	DOGEUSDT: "狗狗币",
	ADAUSDT: "Cardano",
	AVAXUSDT: "Avalanche",
	LINKUSDT: "Chainlink",
	LTCUSDT: "莱特币",
	DOTUSDT: "Polkadot",
	TRXUSDT: "波场",
	SHIBUSDT: "SHIB",
	TONUSDT: "TON",
	BCHUSDT: "BCH",
	UNIUSDT: "Uniswap",
	ATOMUSDT: "Cosmos",
	NEARUSDT: "NEAR",
	APTUSDT: "Aptos",
	ARBUSDT: "Arbitrum",
	OPUSDT: "Optimism",
	FILUSDT: "Filecoin",
	SUIUSDT: "SUI",
	PEPEUSDT: "PEPE"
};

// 货币中文名（Frankfurter 外汇展示）
const FX_CURRENCY_NAMES = {
	CNY: "人民币",
	USD: "美元",
	EUR: "欧元",
	JPY: "日元",
	GBP: "英镑",
	HKD: "港元",
	AUD: "澳元",
	CAD: "加元",
	CHF: "瑞士法郎",
	KRW: "韩元",
	SGD: "新加坡元",
	TWD: "新台币",
	THB: "泰铢",
	RUB: "卢布",
	INR: "卢比",
	BRL: "雷亚尔",
	MXN: "比索",
	TRY: "里拉",
	ZAR: "兰特",
	SEK: "瑞典克朗",
	NOK: "挪威克朗",
	DKK: "丹麦克朗",
	NZD: "新西兰元",
	CZK: "捷克克朗",
	PLN: "兹罗提",
	HUF: "福林"
};

function json(res, status, body) {
	res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
	res.end(JSON.stringify(body));
}

function requireMethod(req, res, method) {
	if (req.method === method) return true;
	json(res, 405, { ok: false, error: "method-not-allowed" });
	return false;
}

// 同源护栏：仅允许本地页面（Sec-Fetch-Site / Origin 与本机 Host 一致）访问，
// 防止恶意网页通过 localhost CSRF 拉行情。与 skin-center 同一策略。
function isSameOriginRequest(req) {
	const site = req.headers["sec-fetch-site"];
	if (typeof site === "string" && site === "cross-site") return false;
	const origin = req.headers.origin;
	if (typeof origin === "string" && origin !== "" && origin !== "null") {
		const host = req.headers.host;
		if (typeof host !== "string" || host === "") return false;
		try {
			if (new URL(origin).host !== host) return false;
		} catch {
			return false;
		}
	}
	return true;
}

function requireSameOrigin(req, res) {
	if (isSameOriginRequest(req)) return true;
	json(res, 403, { ok: false, error: "cross-site-request-rejected" });
	return false;
}

function timeoutSignal(ms) {
	return AbortSignal.timeout(ms);
}

function toNumber(value) {
	if (typeof value === "number") return Number.isFinite(value) ? value : NaN;
	if (typeof value === "string") {
		const n = Number.parseFloat(value);
		return Number.isFinite(n) ? n : NaN;
	}
	return NaN;
}

/**
 * 解析一条 v_<sym>="..." 载荷。腾讯以 ~ 分隔字段，稳定索引（经 sh/sz/hk/us 家族验证）：
 *   1 name, 3 last, 4 prevClose, 30 time, 31 change, 32 changePct, 33 high, 34 low。
 * @param raw - 不带 v_<sym>= 前缀的原始串。
 */
function parseTencentRow(raw) {
	const f = raw.split("~");
	if (f.length < 35) return null;
	const price = toNumber(f[3]);
	if (!Number.isFinite(price)) return null;
	return {
		name: f[1] !== undefined && f[1] !== "" ? f[1] : f[2] ?? "",
		price,
		prevClose: toNumber(f[4]),
		change: toNumber(f[31]),
		changePct: toNumber(f[32]),
		high: toNumber(f[33]),
		low: toNumber(f[34]),
		open: toNumber(f[5]),
		volume: toNumber(f[6])
	};
}

/** 规范化符号：大写市场前缀（SH/SZ/HK/US）统一转小写，避免被误判为加密货币；外汇对（含 /）保持原样。 */
function normalizeSymbol(symbol) {
	const value = String(symbol).trim();
	if (value.includes("/")) return value;
	const match = value.match(/^(SH|SZ|HK|US)([A-Za-z0-9.]+)$/);
	return match === null ? value : match[1].toLowerCase() + match[2];
}

function classifySymbol(symbol) {
	const value = normalizeSymbol(symbol);
	if (/^(?:sh|sz|hk|us)[A-Za-z0-9.]+$/.test(value)) return "tencent";
	if (/^(?=.*[A-Z])[A-Z0-9]{4,12}$/.test(value)) return "crypto";
	if (/^[A-Z]{3}\/[A-Z]{3}$/.test(value)) return "fx";
	return null;
}

async function fetchTencentQuotes(symbols) {
	const out = new Map();
	if (symbols.length === 0) return out;
	// 上游单请求有长度限制：分批并发，单批失败只丢这一批，不影响其他批
	const batches = [];
	for (let i = 0; i < symbols.length; i += TENCENT_BATCH_SIZE) {
		batches.push(symbols.slice(i, i + TENCENT_BATCH_SIZE));
	}
	// 整源记账：全部批次都没拿到数据才算这个源失败（单片失败不触发熔断，避免误杀）
	const result = await runGuardedQuiet("tencent", async () => {
		await Promise.all(batches.map(async (batch) => {
			try {
				const url = `${TENCENT_ENDPOINT}${batch.join(",")}&_t=${Date.now()}`;
				const response = await fetch(url, { signal: timeoutSignal(FETCH_TIMEOUT_MS) });
				if (!response.ok) return;
				const buffer = new Uint8Array(await response.arrayBuffer());
				const text = new TextDecoder("gbk").decode(buffer);
				for (const match of text.matchAll(/v_([A-Za-z0-9.]+)="([^"]*)"/g)) {
					const row = parseTencentRow(match[2]);
					if (row !== null) out.set(match[1], row);
				}
			} catch {
				// 单批降级为空，其余批继续
			}
		}));
		if (out.size === 0) throw new Error("tencent-empty");
		return out;
	});
	// 失败/熔断时 result 为 null，此时 out 可能是部分批次的结果，仍照常返回
	return result ?? out;
}

async function fetchBinanceQuotes(symbols) {
	const out = new Map();
	if (symbols.length === 0) return out;
	const result = await runGuardedQuiet("binance", async () => {
		for (const endpoint of BINANCE_ENDPOINTS) {
			try {
				const response = await fetch(`${endpoint}?symbols=${encodeURIComponent(JSON.stringify(symbols))}`, { signal: timeoutSignal(FETCH_TIMEOUT_MS) });
				if (!response.ok) continue;
				const rows = await response.json();
				for (const row of rows) {
					const symbol = String(row.symbol ?? "");
					const price = toNumber(row.lastPrice);
					if (symbol === "" || !Number.isFinite(price)) continue;
					out.set(symbol, {
						symbol,
						name: CRYPTO_NAMES[symbol] ?? symbol,
						price,
						changeAbs: toNumber(row.priceChange),
						changePct: toNumber(row.priceChangePercent),
						high: toNumber(row.highPrice),
						low: toNumber(row.lowPrice),
						open: toNumber(row.openPrice),
						volume: toNumber(row.volume),
						source: "binance"
					});
				}
				if (out.size > 0) return out;
			} catch {
				// 尝试下一个端点
			}
		}
		throw new Error("binance-empty");
	});
	return result ?? out;
}

/**
 * Bitget 现货 ticker 兜底。v3 的 tickers 接口不支持逗号多 symbol，
 * 因此按单个 symbol 并发拉取（只对"Binance 没拿到的"符号发起，正常路径零额外开销）。
 * 字段映射：lastPrice / openPrice24h → 现价/开盘，price24hPcnt 是小数，需 ×100 转百分比。
 */
async function fetchBitgetQuotes(symbols) {
	const out = new Map();
	if (symbols.length === 0) return out;
	const result = await runGuardedQuiet("bitget", async () => {
		await Promise.all(symbols.map(async (symbol) => {
			try {
				const response = await fetch(`${BITGET_TICKER_ENDPOINT}?category=SPOT&symbol=${encodeURIComponent(symbol)}`, { signal: timeoutSignal(FETCH_TIMEOUT_MS) });
				if (!response.ok) return;
				const payload = await response.json();
				const row = Array.isArray(payload?.data) ? payload.data[0] : null;
				if (payload?.code !== "00000" || row === null) return;
				const price = toNumber(row.lastPrice);
				if (!Number.isFinite(price)) return;
				const open = toNumber(row.openPrice24h);
				const changePct = toNumber(row.price24hPcnt);
				out.set(symbol, {
					symbol,
					name: CRYPTO_NAMES[symbol] ?? symbol,
					price,
					changeAbs: Number.isFinite(open) ? price - open : NaN,
					changePct: Number.isFinite(changePct) ? changePct * 100 : NaN,
					high: toNumber(row.highPrice24h),
					low: toNumber(row.lowPrice24h),
					open,
					volume: toNumber(row.volume24h),
					source: "bitget"
				});
			} catch {
				// 单符号失败不影响其余
			}
		}));
		if (out.size === 0) throw new Error("bitget-empty");
		return out;
	});
	return result ?? out;
}

/** 聚合加密行情：Binance 优先，缺失符号用 Bitget 补齐（失败保留 Binance 结果）。 */
async function fetchCryptoQuotes(symbols) {
	const out = await fetchBinanceQuotes(symbols);
	const missing = symbols.filter((symbol) => !out.has(symbol));
	if (missing.length === 0) return out;
	metrics.degraded("crypto-miss-bitget-fallback");
	const fallback = await fetchBitgetQuotes(missing);
	for (const [symbol, quote] of fallback) out.set(symbol, quote);
	return out;
}

/**
 * 本插件符号 → 新浪行情代码。无法确定的映射一律返回 null（**宁可缺数据，不猜代码**）
 * ——猜错前缀会拿到别的品种价格，比没有数据更危险。
 *   usAAPL → gb_aapl     （美股用 gb_ 前缀，代码小写）
 *   usDJI  → gb_$dji     （美股指数再加 $，实测可用；usINX/usIXIC 同理）
 *   hk00700 → rt_hk00700 （港股 rt_hk 前缀；hkHSI 这类字母指数不映射）
 *   sh600519/sz000001 → 原样（A股/深市/沪指同码）
 */
function sinaCode(symbol) {
	const value = normalizeSymbol(symbol);
	const us = value.match(/^us([A-Za-z0-9.]+)$/);
	if (us !== null) {
		const code = us[1].toLowerCase();
		const isIndex = US_INDEX_YAHOO[us[1].toUpperCase()] !== undefined;
		return isIndex ? `gb_$${code}` : `gb_${code}`;
	}
	if (/^hk[0-9]{1,5}$/.test(value)) return `rt_${value}`;
	if (/^(?:sh|sz)[A-Za-z0-9.]+$/.test(value)) return value;
	return null;
}

/**
 * 解析新浪行情载荷（`var hq_str_<code>="a,b,c,...";`，GBK）。
 * 三种家族字段布局不同，均按 2026-11 实测样本对齐：
 *   gb_（美股）  [0]名称 [1]现价 [2]涨跌幅% [4]涨跌额 [5]开盘 [6]最高 [7]最低 [10]成交量 [26]昨收
 *   rt_hk（港股）[0]英文名 [1]中文名 [2]开盘 [3]昨收 [4]最高 [5]最低 [6]现价 [7]涨跌额 [8]涨跌幅 [12]成交量
 *   A股/指数     [0]名称 [1]今开 [2]昨收 [3]现价 [4]最高 [5]最低 [8]成交量（无涨跌额，用昨收算）
 * 未知符号新浪返回空串 → 返回 null 由调用方跳过。
 */
function parseSinaQuoteRow(code, raw) {
	if (raw === "") return null;
	const f = raw.split(",");
	if (code.startsWith("gb_")) {
		const price = toNumber(f[1]);
		if (!Number.isFinite(price)) return null;
		return {
			name: f[0] ?? "",
			price,
			changeAbs: toNumber(f[4]),
			changePct: toNumber(f[2]),
			open: toNumber(f[5]),
			high: toNumber(f[6]),
			low: toNumber(f[7]),
			volume: toNumber(f[10]),
			prevClose: toNumber(f[26])
		};
	}
	if (code.startsWith("rt_hk")) {
		const price = toNumber(f[6]);
		if (!Number.isFinite(price)) return null;
		return {
			name: f[1] !== undefined && f[1] !== "" ? f[1] : f[0] ?? "",
			price,
			changeAbs: toNumber(f[7]),
			changePct: toNumber(f[8]),
			open: toNumber(f[2]),
			high: toNumber(f[4]),
			low: toNumber(f[5]),
			volume: toNumber(f[12]),
			prevClose: toNumber(f[3])
		};
	}
	// A股 / 深市 / 沪指
	const price = toNumber(f[3]);
	if (!Number.isFinite(price)) return null;
	const prevClose = toNumber(f[2]);
	const hasPrev = Number.isFinite(prevClose) && prevClose !== 0;
	return {
		name: f[0] ?? "",
		price,
		changeAbs: hasPrev ? price - prevClose : NaN,
		changePct: hasPrev ? (price - prevClose) / prevClose * 100 : NaN,
		open: toNumber(f[1]),
		high: toNumber(f[4]),
		low: toNumber(f[5]),
		volume: toNumber(f[8]),
		prevClose
	};
}

/**
 * 新浪行情兜底（腾讯单点保护）。只对"腾讯没拿到的符号"请求，正常路径零额外开销。
 * 与 suggest 共用主机但**独立记账**（sina-quotes）：搜索联想挂了不该连累行情兜底。
 */
async function fetchSinaQuotes(symbols) {
	const out = new Map();
	if (symbols.length === 0) return out;
	const mapped = [];
	for (const symbol of symbols) {
		const code = sinaCode(symbol);
		if (code !== null) mapped.push({ symbol, code });
	}
	if (mapped.length === 0) return out;
	const batches = [];
	for (let i = 0; i < mapped.length; i += SINA_BATCH_SIZE) batches.push(mapped.slice(i, i + SINA_BATCH_SIZE));
	const result = await runGuardedQuiet("sina-quotes", async () => {
		await Promise.all(batches.map(async (batch) => {
			try {
				const url = `${SINA_QUOTE_ENDPOINT}${batch.map((item) => item.code).join(",")}`;
				const response = await fetch(url, {
					signal: timeoutSignal(FETCH_TIMEOUT_MS),
					// 新浪对无 Referer 的请求直接 403，必须带上
					headers: { referer: SINA_REFERER }
				});
				if (!response.ok) return;
				const text = new TextDecoder("gbk").decode(new Uint8Array(await response.arrayBuffer()));
				const byCode = new Map(batch.map((item) => [item.code, item.symbol]));
				for (const match of text.matchAll(/var hq_str_([A-Za-z0-9_$.]+)="([^"]*)"/g)) {
					const symbol = byCode.get(match[1]);
					if (symbol === undefined) continue;
					const row = parseSinaQuoteRow(match[1], match[2]);
					if (row === null) continue;
					out.set(symbol, row);
				}
			} catch {
				// 单批降级为空，其余批继续
			}
		}));
		if (out.size === 0) throw new Error("sina-empty");
		return out;
	});
	return result ?? out;
}

function isoDaysAgo(date, days) {
	return new Date(date.getTime() - days * 864e5).toISOString().slice(0, 10);
}

async function frankfurterRates(base, targets) {
	const symbols = targets.join(",");
	const date = new Date();
	for (const endpoint of FRANKFURTER_ENDPOINTS) {
		try {
			const latestUrl = `${endpoint}/latest?base=${base}&symbols=${symbols}`;
			const latestResponse = await fetch(latestUrl, { signal: timeoutSignal(FETCH_TIMEOUT_MS) });
			if (!latestResponse.ok) continue;
			const latest = await latestResponse.json();
			if (latest.rates === undefined) continue;
			const rates = new Map();
			for (const [code, value] of Object.entries(latest.rates)) {
				const n = toNumber(value);
				if (Number.isFinite(n)) rates.set(code, n);
			}
			let prev = new Map();
			for (let back = 1; back <= PREV_DAYS_BACK && prev.size === 0; back += 1) {
				const prevUrl = `${endpoint}/${isoDaysAgo(date, back)}?base=${base}&symbols=${symbols}`;
				try {
					const prevResponse = await fetch(prevUrl, { signal: timeoutSignal(6000) });
					if (!prevResponse.ok) continue;
					const prevJson = await prevResponse.json();
					prev = new Map();
					for (const [code, value] of Object.entries(prevJson.rates ?? {})) {
						const n = toNumber(value);
						if (Number.isFinite(n)) prev.set(code, n);
					}
				} catch {
					// 再往前一天
				}
			}
			// 历史基准价探测**不计入熔断**（节假日/周末 404 属正常），
			// 但全部落空会导致涨跌幅为 0，需要能在指标里看到，故单独记一次降级。
			if (prev.size === 0) metrics.degraded("frankfurter-prev-miss");
			return { base, rates, prev };
		} catch {
			// 尝试下一个端点
		}
	}
	// 全部端点失败：抛错交由 runGuarded 记账（不抛会让熔断永远看不到失败）
	throw new Error("frankfurter-unavailable");
}

async function fetchFrankfurterQuotes(pairs) {
	const out = new Map();
	if (pairs.length === 0) return out;
	const byBase = new Map();
	for (const pair of pairs) {
		const [base, target] = pair.split("/");
		if (base === undefined || target === undefined || base === target) continue;
		const list = byBase.get(base) ?? [];
		list.push(target);
		byBase.set(base, list);
	}
	// 每个基准币一次调用、独立记账；某个基准挂了不影响其他基准
	const results = await Promise.all(
		[...byBase.entries()].map(([base, targets]) => runGuardedQuiet("frankfurter", () => frankfurterRates(base, targets)))
	);
	for (const result of results) {
		if (result === null || result === undefined) continue;
		for (const [target, rate] of result.rates) {
			const symbol = `${result.base}/${target}`;
			const prevRate = result.prev.get(target);
			const changeAbs = Number.isFinite(prevRate) && prevRate !== 0 ? rate - prevRate : 0;
			const changePct = Number.isFinite(prevRate) && prevRate !== 0 ? (rate - prevRate) / prevRate * 100 : 0;
			out.set(symbol, {
				symbol,
				name: `${FX_CURRENCY_NAMES[result.base] ?? result.base}/${FX_CURRENCY_NAMES[target] ?? target}`,
				price: rate,
				changeAbs,
				changePct,
				high: NaN,
				low: NaN,
				source: "frankfurter"
			});
		}
	}
	return out;
}

/**
 * 聚合三类行情。任何一类失败都返回空切片，绝不整体报错。
 * @param symbols - 原始符号列表（自动分类）。
 */
async function fetchQuotes(symbols) {
	const tencentSymbols = [];
	const cryptoSymbols = [];
	const fxSymbols = [];
	for (const symbol of symbols) {
		const category = classifySymbol(symbol);
		if (category === "tencent") tencentSymbols.push(symbol);
		else if (category === "crypto") cryptoSymbols.push(symbol);
		else if (category === "fx") fxSymbols.push(symbol);
	}
	const [tencent, crypto, fx] = await Promise.all([
		fetchTencentQuotes(tencentSymbols),
		fetchCryptoQuotes(cryptoSymbols),
		fetchFrankfurterQuotes(fxSymbols)
	]);
	// 腾讯单点兜底：只补齐"腾讯没拿到"的符号（腾讯整体熔断时就是全量补齐）。
	// 美股/港股/深沪都能映射到新浪代码，映射不出来的（如港股字母指数）保持缺失。
	let sina = new Map();
	if (tencentSymbols.length > 0) {
		const missing = tencentSymbols.filter((symbol) => !tencent.has(symbol));
		if (missing.length > 0) {
			metrics.degraded("tencent-miss-sina-fallback");
			sina = await fetchSinaQuotes(missing);
		}
	}
	const quotes = [];
	for (const [symbol, row] of tencent) {
		quotes.push({
			symbol,
			name: row.name !== "" ? row.name : symbol,
			price: row.price,
			changeAbs: row.change,
			changePct: row.changePct,
			high: row.high,
			low: row.low,
			open: row.open,
			volume: row.volume,
			source: "tencent"
		});
	}
	for (const [symbol, row] of sina) {
		quotes.push({
			symbol,
			name: row.name !== "" ? row.name : symbol,
			price: row.price,
			changeAbs: row.changeAbs,
			changePct: row.changePct,
			high: row.high,
			low: row.low,
			open: row.open,
			volume: row.volume,
			source: "sina"
		});
	}
	for (const quote of crypto.values()) quotes.push(quote);
	for (const quote of fx.values()) quotes.push(quote);
	return quotes;
}

// GET /plugins/dsh-stock/api/quotes?symbols=...

function minuteRoute() {
	return {
		kind: 'exact',
		path: '/plugins/dsh-stock/api/minute',
		handler: (req, res) => {
			if (!requireMethod(req, res, 'GET')) return;
			if (!requireSameOrigin(req, res)) return;
			const url = new URL(req.url ?? '/', 'http://x');
			const symbol = normalizeSymbol((url.searchParams.get('symbol') ?? '').trim());
			if (symbol === '' || classifySymbol(symbol) === null) {
				json(res, 400, { ok: false, error: `invalid-symbol: ${symbol}` });
				return;
			}
			// 短 TTL 缓存 + 在途去重，与 kline 路由同策略
			let promise = cacheGet(minuteCacheMap, symbol);
			if (promise === undefined) {
				metrics.routeMiss("minute");
				promise = fetchTencentMinute(symbol);
				promise.catch(() => minuteCacheMap.delete(symbol));
				cacheSet(minuteCacheMap, symbol, promise, MINUTE_CACHE_TTL_MS);
			} else {
				metrics.routeHit("minute");
			}
			promise.then(
				(result) => json(res, 200, { ok: true, ts: Date.now(), symbol: result.symbol, date: result.date, points: result.points.slice(0, MAX_MINUTE_POINTS), prevClose: result.prevClose }),
				// 失败也回 200 + ok:false，前端统一按“无数据”降级而不是抛网络错误
				(error) => json(res, 200, { ok: false, error: error instanceof Error ? error.message : String(error), symbol, points: [], prevClose: NaN })
			);
		}
	};
}
function quotesRoute() {
	return {
		kind: "exact",
		path: `${API_PREFIX}/quotes`,
		handler: (req, res) => {
			if (!requireMethod(req, res, "GET")) return;
			if (!requireSameOrigin(req, res)) return;
			let symbols;
			try {
				const query = new URL(req.url ?? "/", "http://x").searchParams.get("symbols") ?? "";
				// 去重后再校验上限：重复符号不该把用户挡在 200 之外
				symbols = [...new Set(query.split(",").map((s) => normalizeSymbol(s)).filter((s) => s.length > 0))];
				if (symbols.length > 200) throw new Error("too-many-symbols");
				for (const symbol of symbols) {
					if (classifySymbol(symbol) === null) throw new Error(`invalid-symbol: ${symbol}`);
				}
			} catch (error) {
				json(res, 400, { ok: false, error: error instanceof Error ? error.message : String(error) });
				return;
			}
			// 缓存键与符号顺序无关：sh600519,sz000001 与反序共享同一次上游拉取
			const cacheKey = symbols.slice().sort().join(",");
			let promise = cacheGet(quotesCache, cacheKey);
			if (promise === undefined) {
				metrics.routeMiss("quotes");
				promise = fetchQuotes(symbols);
				promise.catch(() => quotesCache.delete(cacheKey));
				cacheSet(quotesCache, cacheKey, promise, QUOTES_CACHE_TTL_MS);
			} else {
				metrics.routeHit("quotes");
			}
			promise.then(
				(quotes) => json(res, 200, { ok: true, ts: Date.now(), quotes }),
				(error) => json(res, 500, { ok: false, error: error instanceof Error ? error.message : String(error) })
			);
		}
	};
}

/**
 * 解析新浪建议 API 的 GBK 响应（suggestvalue 格式），返回统一结果数组。
 */
function parseSuggestResponse(text) {
	const match = text.match(/var suggestvalue="([^"]*)"/);
	if (!match) return [];
	const raw = match[1];
	if (!raw) return [];
	const results = [];
	for (const entry of raw.split(";").filter(Boolean)) {
		const fields = entry.split(",");
		if (fields.length < 4) continue;
		const name = fields[0];
		const fullCode = fields[3]; // e.g. sz000158
		const code = fields[2];     // e.g. 000158
		if (!name || !fullCode) continue;
		const prefix = fullCode.slice(0, 2).toLowerCase();
		const mkt = prefix === "sh" || prefix === "sz" ? "A股" : prefix === "hk" ? "港股" : prefix === "us" ? "美股" : "";
		results.push({ sym: fullCode, name, code, mkt });
	}
	return results;
}

/** 拉取并解析新浪建议（带 TTL 缓存 + in-flight 去重，同一关键字共享在途请求）。 */
function suggestResults(key) {
	const cached = cacheGet(suggestCache, key);
	if (cached !== undefined) {
		metrics.routeHit("suggest");
		return cached;
	}
	metrics.routeMiss("suggest");
	const promise = runGuarded("sina", async () => {
		const response = await fetch(`${SUGGEST_ENDPOINT}${encodeURIComponent(key)}`, { signal: timeoutSignal(FETCH_TIMEOUT_MS) });
		if (!response.ok) throw new Error(`sina-${response.status}`);
		const buffer = await response.arrayBuffer();
		return parseSuggestResponse(new TextDecoder("gbk").decode(new Uint8Array(buffer)));
	});
	promise.catch(() => suggestCache.delete(key));
	cacheSet(suggestCache, key, promise, SUGGEST_CACHE_TTL_MS);
	return promise;
}

/** GET /plugins/dsh-stock/api/suggest?key=csbm — 新浪股票建议代理（GBK解码）。 */
function suggestRoute() {
	return {
		kind: "exact",
		path: `${API_PREFIX}/suggest`,
		handler: (req, res) => {
			if (!requireMethod(req, res, "GET")) return;
			if (!requireSameOrigin(req, res)) return;
			const key = (new URL(req.url ?? "/", "http://x").searchParams.get("key") ?? "").trim();
			if (key.length < 1 || key.length > 50) {
				json(res, 400, { ok: false, error: "invalid-key" });
				return;
			}
			suggestResults(key).then(
				(results) => json(res, 200, { ok: true, results }),
				(error) => json(res, 200, { ok: true, results: [], error: error instanceof Error ? error.message : String(error) })
			);
		}
	};
}

/**
 * 解析腾讯 fqkline 的日 K 数组。行格式 [date, open, close, high, low, volume, ...]
 * （注意腾讯的顺序是 open 在前、close 在后、high 在 close 前），统一为 {t,o,h,l,c,v}。
 */
function parseKlineRows(rows) {
	const bars = [];
	if (!Array.isArray(rows)) return bars;
	for (const row of rows) {
		if (!Array.isArray(row) || row.length < 6) continue;
		const t = String(row[0]);
		const o = toNumber(row[1]);
		const c = toNumber(row[2]);
		const h = toNumber(row[3]);
		const l = toNumber(row[4]);
		const v = toNumber(row[5]);
		if (t === "" || !Number.isFinite(o) || !Number.isFinite(c) || !Number.isFinite(h) || !Number.isFinite(l)) continue;
		bars.push({ t, o, h, l, c, v: Number.isFinite(v) ? v : 0 });
	}
	return bars;
}

/** 腾讯 fqkline 日 K（JSON 响应，无需 GBK 解码；A股/港股/美股/指数通用）。 */

/** 腾讯分时接口：返回今日分钟级价格点 + 昨收价。 */
const TENCENT_MINUTE_ENDPOINT = 'https://web.ifzq.gtimg.cn/appstock/app/minute/query';
async function fetchTencentMinute(symbol) {
	const apiCode = normalizeSymbol(symbol);
	return runGuarded("tencent", async () => {
		const url = TENCENT_MINUTE_ENDPOINT + '?code=' + encodeURIComponent(apiCode) + '&r=' + Math.random();
		const response = await fetch(url, { signal: timeoutSignal(FETCH_TIMEOUT_MS) });
		if (!response.ok) throw new Error('minute-http-' + response.status);
		const json = await response.json();
		if (!json || json.code !== 0) throw new Error('minute-api-error');
		const sd = json.data && json.data[apiCode];
		if (!sd || !sd.data || !Array.isArray(sd.data.data)) throw new Error('minute-no-data');
		const rawPoints = sd.data.data;
		const points = [];
		for (const line of rawPoints) {
			const parts = String(line).split(' ');
			if (parts.length < 2) continue;
			const hm = parts[0], p = toNumber(parts[1]), v = parts.length > 2 ? toNumber(parts[2]) : 0, a = parts.length > 3 ? toNumber(parts[3]) : 0;
			if (!/^\d{4}$/.test(hm) || !Number.isFinite(p)) continue;
			// 腾讯分时第 3 列为累计成交量、第 4 列为累计成交额，二者相除即官方均价
			points.push({ t: hm, p, v, a });
		}
		if (points.length === 0) throw new Error('minute-empty');
		// 解析昨收
		let prevClose = NaN;
		const qt = sd.qt && sd.qt[apiCode];
		if (Array.isArray(qt) && qt.length >= 35) {
			const price = toNumber(qt[3]);
			const chgPct = toNumber(qt[32]);
			if (Number.isFinite(price) && Number.isFinite(chgPct) && chgPct !== 0) {
				prevClose = price / (1 + chgPct / 100);
			} else if (Number.isFinite(price)) {
				prevClose = price;
			}
		}
		return { symbol, date: (sd.data.date || '') + '', points, prevClose };
	});
}


async function fetchTencentKline(symbol, count, period) {
	const param = `${symbol},day,,,${count},qfq`;
	// 上游 CDN 对 %2C 编码的逗号偶发返回 "param error"（非确定性），
	// 因此编码/未编码两种形态各试一次，_t 时间戳防 CDN 缓存坏响应。
	// 两种形态算"同一次逻辑调用"：只有都拿不到 K 线才计入 tencent 源失败。
	return runGuarded("tencent", async () => {
		for (const url of [
			`${KLINE_ENDPOINT}?param=${encodeURIComponent(param)}&_t=${Date.now()}`,
			`${KLINE_ENDPOINT}?param=${param}&_t=${Date.now()}`
		]) {
			try {
				const response = await fetch(url, { signal: timeoutSignal(FETCH_TIMEOUT_MS) });
				if (!response.ok) continue;
				const payload = await response.json();
				const node = payload?.data?.[symbol];
				if (node === null || typeof node !== "object") continue;
				// 指数/部分品种无 qfq 字段，退化到未复权 day
				const bars = parseKlineRows(node.qfqday ?? node.day);
				if (bars.length > 0) return bars;
			} catch {
				// 试下一种形态
			}
		}
		throw new Error("kline-empty");
	});
}

/** Binance 日 K（加密货币）。行格式 [openTime, open, high, low, close, volume, ...]。 */
async function fetchBinanceKline(symbol, count, period) {
	return runGuarded("binance", async () => {
		for (const endpoint of BINANCE_ENDPOINTS) {
			// BINANCE_ENDPOINTS 指向 /ticker/24hr，K 线接口在同级 /klines
			const base = endpoint.replace(/\/ticker\/24hr$/, "");
			try {
				const response = await fetch(`${base}/klines?symbol=${encodeURIComponent(symbol)}&interval=${BINANCE_INTERVAL[period] ?? "1d"}&limit=${count}`, { signal: timeoutSignal(FETCH_TIMEOUT_MS) });
				if (!response.ok) continue;
				const rows = await response.json();
				if (!Array.isArray(rows)) continue;
				const bars = [];
				for (const row of rows) {
					if (!Array.isArray(row) || row.length < 6) continue;
					const o = toNumber(row[1]), h = toNumber(row[2]), l = toNumber(row[3]), c = toNumber(row[4]), v = toNumber(row[5]);
					if (!Number.isFinite(o) || !Number.isFinite(h) || !Number.isFinite(l) || !Number.isFinite(c)) continue;
					const ms = Number(row[0]);
					bars.push({ t: Number.isFinite(ms) ? new Date(ms).toISOString().slice(0, 10) : "", o, h, l, c, v: Number.isFinite(v) ? v : 0 });
				}
				if (bars.length > 0) return bars;
			} catch {
				// 尝试下一个端点
			}
		}
		throw new Error("kline-empty");
	});
}

/**
 * Bitget 日 K（Binance 不可用时的加密备用源）。
 * 接口单次最多返回 90 根，而调用方可能请求到 320 根，故用 endTime 向前翻页补齐。
 * 行格式 [openTime(ms), open, high, low, close, baseVolume]，与 Binance 的 OHLC 顺序一致。
 */
async function fetchBitgetKline(symbol, count, period) {
	return runGuarded("bitget", async () => {
		const interval = BITGET_INTERVAL[period] ?? "1D";
		const collected = new Map();
		let endTime = "";
		for (let page = 0; page < 5; page += 1) {
			const url = `${BITGET_KLINE_ENDPOINT}?category=SPOT&symbol=${encodeURIComponent(symbol)}&interval=${interval}&limit=90${endTime === "" ? "" : `&endTime=${endTime}`}`;
			let rows;
			try {
				const response = await fetch(url, { signal: timeoutSignal(FETCH_TIMEOUT_MS) });
				if (!response.ok) break;
				const payload = await response.json();
				if (payload?.code !== "00000" || !Array.isArray(payload.data) || payload.data.length === 0) break;
				rows = payload.data;
			} catch {
				break;
			}
			let oldest = Infinity;
			for (const row of rows) {
				if (!Array.isArray(row) || row.length < 6) continue;
				const ms = Number(row[0]);
				if (!Number.isFinite(ms)) continue;
				if (ms < oldest) oldest = ms;
				if (collected.has(ms)) continue;
				const o = toNumber(row[1]), h = toNumber(row[2]), l = toNumber(row[3]), c = toNumber(row[4]), v = toNumber(row[5]);
				if (!Number.isFinite(o) || !Number.isFinite(h) || !Number.isFinite(l) || !Number.isFinite(c)) continue;
				collected.set(ms, { t: new Date(ms).toISOString().slice(0, 10), o, h, l, c, v: Number.isFinite(v) ? v : 0 });
			}
			// 已够数、或本页不足 90 根（说明已无更早数据）、或无法继续翻页，停止
			if (collected.size >= count || rows.length < 90 || !Number.isFinite(oldest)) break;
			endTime = String(oldest);
		}
		const bars = [...collected.values()].sort((a, b) => a.t.localeCompare(b.t));
		if (bars.length === 0) throw new Error("kline-empty");
		return bars.slice(-count);
	});
}

/** 本插件符号 → Yahoo chart 符号（usAAPL→AAPL、usBRK.B→BRK-B、usDJI→^DJI、hk00700→0700.HK、hkHSI→^HSI）。 */
function yahooSymbol(symbol) {
	if (symbol.startsWith("us")) {
		const code = symbol.slice(2);
		return US_INDEX_YAHOO[code] ?? code.replace(".", "-");
	}
	if (symbol.startsWith("hk")) {
		const code = symbol.slice(2);
		return /^[0-9]{1,5}$/.test(code) ? `${code}.HK` : `^${code}`;
	}
	return symbol;
}

/** Yahoo v8 chart 日 K（美股回退数据源；个别元素可能为 null，跳过）。 */
async function fetchYahooKline(symbol, count, period) {
	const factor = period === "week" ? 5 : period === "month" ? 22 : 1;
	const adj = count * factor;
	const range = adj <= 23 ? "1mo" : adj <= 66 ? "3mo" : adj <= 140 ? "1y" : adj <= 280 ? "2y" : "5y";
	return runGuarded("yahoo", async () => {
		const response = await fetch(`${YAHOO_CHART_ENDPOINT}${encodeURIComponent(yahooSymbol(symbol))}?range=${range}&interval=${{ day: "1d", week: "1wk", month: "1mo" }[period] ?? "1d"}`, {
			signal: timeoutSignal(FETCH_TIMEOUT_MS),
			headers: { "user-agent": "Mozilla/5.0" }
		});
		if (!response.ok) throw new Error(`yahoo-${response.status}`);
		const payload = await response.json();
		const result = payload?.chart?.result?.[0];
		const stamps = result?.timestamp;
		const quote = result?.indicators?.quote?.[0];
		if (!Array.isArray(stamps) || quote === null || typeof quote !== "object") throw new Error("kline-empty");
		const bars = [];
		for (let i = 0; i < stamps.length; i += 1) {
			const o = toNumber(quote.open?.[i]);
			const h = toNumber(quote.high?.[i]);
			const l = toNumber(quote.low?.[i]);
			const c = toNumber(quote.close?.[i]);
			const v = toNumber(quote.volume?.[i]);
			if (!Number.isFinite(o) || !Number.isFinite(h) || !Number.isFinite(l) || !Number.isFinite(c)) continue;
			bars.push({ t: new Date(stamps[i] * 1000).toISOString().slice(0, 10), o, h, l, c, v: Number.isFinite(v) ? v : 0 });
		}
		if (bars.length === 0) throw new Error("kline-empty");
		return bars.slice(-count);
	});
}

/**
 * 拉取日 K。A股/港股/指数走腾讯 fqkline（美股数据不足时回退 Yahoo），
 * 加密货币走 Binance klines；外汇无日 K 数据源，返回 kline-unsupported-symbol 由前端降级提示。
 */
async function fetchKline(symbol, count, period) {
	const value = normalizeSymbol(symbol);
	const category = classifySymbol(value);
	if (category === "tencent") {
		let bars = [];
		try {
			bars = await fetchTencentKline(value, count, period);
		} catch {
			bars = [];
		}
		if (bars.length < KLINE_MIN_BARS && value.startsWith("us")) {
			// 腾讯对美股只返回 2 根，回退 Yahoo —— 属于设计内降级，但要能在指标里看到频率
			metrics.degraded("us-kline-yahoo-fallback");
			bars = await fetchYahooKline(value, count, period);
		}
		if (bars.length === 0) throw new Error("kline-empty");
		return { symbol: value, bars };
	}
	if (category === "crypto") {
		try {
			return { symbol: value, bars: await fetchBinanceKline(value, count, period) };
		} catch {
			metrics.degraded("crypto-kline-bitget-fallback");
			return { symbol: value, bars: await fetchBitgetKline(value, count, period) };
		}
	}
	throw new Error("kline-unsupported-symbol");
}

/** GET /plugins/dsh-stock/api/kline?symbol=sh600519&count=120 — 日 K 代理（60s 缓存 + in-flight 去重）。 */
function klineRoute() {
	return {
		kind: "exact",
		path: `${API_PREFIX}/kline`,
		handler: (req, res) => {
			if (!requireMethod(req, res, "GET")) return;
			if (!requireSameOrigin(req, res)) return;
			const query = new URL(req.url ?? "/", "http://x").searchParams;
			const symbol = normalizeSymbol(query.get("symbol") ?? "");
			if (symbol === "" || classifySymbol(symbol) === null) {
				json(res, 400, { ok: false, error: `invalid-symbol: ${symbol}` });
				return;
			}
			const count = Math.min(KLINE_MAX_COUNT, Math.max(KLINE_MIN_COUNT, Math.trunc(toNumber(query.get("count"))) || KLINE_DEFAULT_COUNT));
			const period = query.get("period") ?? "day";
			const cacheKey = `${symbol}:${period}:${count}`;
			let promise = cacheGet(klineCache, cacheKey);
			if (promise === undefined) {
				metrics.routeMiss("kline");
				promise = fetchKline(symbol, count, period);
				promise.catch(() => klineCache.delete(cacheKey));
				cacheSet(klineCache, cacheKey, promise, KLINE_CACHE_TTL_MS);
			} else {
				metrics.routeHit("kline");
			}
			promise.then(
				(result) => json(res, 200, { ok: true, ts: Date.now(), symbol: result.symbol, bars: result.bars }),
				// 失败也回 200 + ok:false，前端统一按“无数据”降级而不是抛网络错误
				(error) => json(res, 200, { ok: false, error: error instanceof Error ? error.message : String(error), symbol, bars: [] })
			);
		}
	};
}

/* ---------- SSE 推送（P2「轮询时效」） ---------- */

/** 当前 SSE 连接：{ res, symbols:Set<string>, heartbeat }。 */
const streamClients = new Set();
let streamLoop = null;
let streamIntervalMs = STREAM_DEFAULT_INTERVAL_MS;

function clampStreamInterval(value) {
	const n = Number(value);
	if (!Number.isFinite(n)) return STREAM_DEFAULT_INTERVAL_MS;
	return Math.min(STREAM_MAX_INTERVAL_MS, Math.max(STREAM_MIN_INTERVAL_MS, Math.trunc(n)));
}

function streamWrite(res, chunk) {
	try {
		if (res === null || typeof res.write !== "function") return false;
		res.write(chunk);
		return true;
	} catch {
		return false;
	}
}

function closeStreamClient(client) {
	if (!streamClients.delete(client)) return;
	if (client.heartbeat) clearInterval(client.heartbeat);
	client.heartbeat = 0;
	try {
		if (typeof client.res.end === "function") client.res.end();
	} catch {
		// 连接已断，忽略
	}
	// 最后一个连接走了就停掉轮询循环，避免空转打上游
	if (streamClients.size === 0 && streamLoop !== null) {
		clearInterval(streamLoop);
		streamLoop = null;
	}
}

/** 关闭全部 SSE 连接并停掉轮询循环（插件卸载/热重载时调用）。 */
function disposeStreams() {
	for (const client of [...streamClients]) closeStreamClient(client);
	if (streamLoop !== null) {
		clearInterval(streamLoop);
		streamLoop = null;
	}
}

/**
 * 一个轮询循环服务所有连接：按"当前订阅符号并集"拉一次（与 /quotes 共享同一份缓存），
 * 再按各连接订阅裁剪下发。多标签页因此只产生一份上游请求。
 */
async function streamTick() {
	if (streamClients.size === 0) return;
	const union = new Set();
	for (const client of streamClients) for (const symbol of client.symbols) union.add(symbol);
	const symbols = [...union];
	if (symbols.length === 0) return;
	let quotes = [];
	try {
		const cacheKey = symbols.slice().sort().join(",");
		let promise = cacheGet(quotesCache, cacheKey);
		if (promise === undefined) {
			metrics.routeMiss("stream");
			promise = fetchQuotes(symbols);
			promise.catch(() => quotesCache.delete(cacheKey));
			cacheSet(quotesCache, cacheKey, promise, QUOTES_CACHE_TTL_MS);
		} else {
			metrics.routeHit("stream");
		}
		quotes = await promise;
	} catch {
		quotes = [];
	}
	for (const client of [...streamClients]) {
		const subset = quotes.filter((quote) => client.symbols.has(quote.symbol));
		if (subset.length === 0) continue;
		const frame = `event: quotes\ndata: ${JSON.stringify({ ok: true, ts: Date.now(), quotes: subset })}\n\n`;
		if (!streamWrite(client.res, frame)) closeStreamClient(client);
	}
}

function ensureStreamLoop() {
	if (streamClients.size === 0 || streamLoop !== null) return;
	streamLoop = setInterval(() => { streamTick().catch(() => {}); }, streamIntervalMs);
	if (typeof streamLoop.unref === "function") streamLoop.unref();
}

/** GET /plugins/dsh-stock/api/stream?symbols=... — SSE 行情推送（同源护栏与参数边界与 /quotes 一致）。 */
function streamRoute() {
	return {
		kind: "exact",
		path: `${API_PREFIX}/stream`,
		handler: (req, res) => {
			if (!requireMethod(req, res, "GET")) return;
			if (!requireSameOrigin(req, res)) return;
			let symbols;
			try {
				const raw = new URL(req.url ?? "/", "http://x").searchParams.get("symbols") ?? "";
				symbols = [...new Set(raw.split(",").map((s) => normalizeSymbol(s)).filter((s) => s.length > 0))];
				if (symbols.length === 0) throw new Error("empty-symbols");
				if (symbols.length > 200) throw new Error("too-many-symbols");
				for (const symbol of symbols) {
					if (classifySymbol(symbol) === null) throw new Error(`invalid-symbol: ${symbol}`);
				}
			} catch (error) {
				json(res, 400, { ok: false, error: error instanceof Error ? error.message : String(error) });
				return;
			}
			// 连接上限：每个连接都要独立裁剪下发，且浏览器对同源连接数有限制
			if (streamClients.size >= STREAM_MAX_CONNECTIONS) {
				json(res, 429, { ok: false, error: "too-many-streams" });
				return;
			}
			try {
				res.writeHead(200, {
					"content-type": "text/event-stream; charset=utf-8",
					// no-transform 必须带：否则 gzip 中间件会把 SSE 缓冲住（0.2.2 默认压缩）
					"cache-control": "no-cache, no-transform",
					"connection": "keep-alive",
					"x-accel-buffering": "no"
				});
				if (typeof res.flushHeaders === "function") res.flushHeaders();
			} catch {
				return;
			}
			const client = { res, symbols: new Set(symbols), heartbeat: 0 };
			// 首帧 hello：客户端据此确认 SSE 真的通了，看门狗从此起算
			streamWrite(res, `retry: ${STREAM_HEARTBEAT_MS}\nevent: hello\ndata: ${JSON.stringify({ ok: true, ts: Date.now(), symbols })}\n\n`);
			client.heartbeat = setInterval(() => {
				if (!streamWrite(res, ": ping\n\n")) closeStreamClient(client);
			}, STREAM_HEARTBEAT_MS);
			if (typeof client.heartbeat.unref === "function") client.heartbeat.unref();
			streamClients.add(client);
			const cleanup = () => closeStreamClient(client);
			for (const emitter of [req, res]) {
				if (emitter !== null && typeof emitter === "object" && typeof emitter.on === "function") {
					emitter.on("close", cleanup);
					emitter.on("error", cleanup);
				}
			}
			ensureStreamLoop();
			// 订阅后立即推一次，不必等一个轮询周期
			streamTick().catch(() => {});
		}
	};
}

/** 日志兜底：优先用 cordis logger，缺失时回退 console（测试/异常环境不崩）。 */
function logWarn(ctx, message, error) {
	const logger = ctx && typeof ctx.logger === "object" && ctx.logger !== null ? ctx.logger : null;
	if (logger && typeof logger.warn === "function") {
		if (error === undefined) logger.warn(message);
		else logger.warn(message, error);
	} else if (error === undefined) {
		console.warn(message);
	} else {
		console.warn(message, error);
	}
}

/** info 级日志（周期指标汇总用），同样双向兜底。 */
function logInfo(ctx, message) {
	const logger = ctx && typeof ctx.logger === "object" && ctx.logger !== null ? ctx.logger : null;
	if (logger && typeof logger.info === "function") logger.info(message);
	else console.log(message);
}

/**
 * 清空进程内运行态（缓存 + 熔断 + 指标窗口）。
 * 真机上 apply 只会执行一次，这里是给"热重载 / 单元测试多次 apply"用的：
 * 不清会把上一轮的失败计数与陈旧缓存带进新的一轮，导致误熔断或读不到上游。
 */
function resetRuntimeState() {
	quotesCache.clear();
	suggestCache.clear();
	klineCache.clear();
	minuteCacheMap.clear();
	breaker.resetAll();
	metrics.reset();
	// 热重载时旧连接的 res 已失效，留着只会让新循环对着死连接写
	disposeStreams();
}

/**
 * 测试/排障用：读取 SSE 运行态（进程内调用，**不挂路由**，浏览器无法访问）。
 * 只暴露计数，不返回连接对象，避免被误用来操作别人的连接。
 */
export function __streamStats() {
	return { clients: streamClients.size, loop: streamLoop !== null, intervalMs: streamIntervalMs };
}

/**
 * 挂载路由与设置命名空间。失败只记日志、绝不让 GUI 启动失败（与 skin-center 同策略）。
 * @param ctx - cordis context。
 * @param config - 组合配置（cordis.yml config 字段，经 Config schema 校验）。
 */
export function apply(ctx, config = {}) {
	// 清空上一轮运行态（热重载 / 单测多次 apply 时避免把旧失败计数带进来）
	try {
		resetRuntimeState();
	} catch {
		// 理论上不会失败；即便失败也不该影响下面的注册流程
	}
	// 设置接入（可选注入，失败只记日志、绝不影响 GUI 启动）：
	//   DSH 0.2.x：ctx.settings.configure({ auto: true }) 允许官方按 Config schema 自动生成配置页；
	//               installSection 已在 0.2 移除。
	//   DSH 0.1.x：回退 ctx.settings.installSection（0.1 仍在）。
	// 只做能力探测，不写死单一版本，避免宿主升级后整段静默失效。
	try {
		ctx.inject(["settings"], (settingsCtx) => {
			try {
				const settings = settingsCtx.settings;
				if (settings && typeof settings.configure === "function") {
					settings.configure({ auto: true });
				} else if (settings && typeof settings.installSection === "function") {
					settings.installSection(ctx, STOCK_NS, StockSettingsSchema, config, {
						setSource: () => {},
						onChange: () => {}
					});
				}
			} catch (error) {
				logWarn(ctx, "[ui-skin-stock] settings registration failed", error);
			}
		});
	} catch (error) {
		logWarn(ctx, "[ui-skin-stock] settings registration failed", error);
	}
	try {
		ctx.effect(() => {
			const disposers = [];
			// SSE 轮询周期跟随用户偏好（config.refreshMs），夹在 5s~60s
			streamIntervalMs = clampStreamInterval(config.refreshMs);
			try {
				for (const route of [quotesRoute(), suggestRoute(), klineRoute(), minuteRoute(), streamRoute()]) disposers.push(ctx.webServer.register(route));
			} catch (error) {
				for (const dispose of disposers) dispose();
				throw error;
			}
			return () => {
				for (const dispose of disposers) dispose();
				// 路由撤了还留着 SSE 连接就是泄漏：一并清掉
				disposeStreams();
			};
		}, "ui-skin-stock: routes");
	} catch (error) {
		logWarn(ctx, "[ui-skin-stock] route registration failed", error);
	}
	// 指标周期汇总（默认 5 分钟一行 info 日志；空闲周期不输出）。
	// 指标**不挂 HTTP 端点**——只进宿主日志，避免把内部状态暴露给浏览器。
	try {
		ctx.effect(() => startMetricsReporter(metrics, {
			intervalMs: METRICS_INTERVAL_MS,
			log: (line) => logInfo(ctx, line)
		}), "ui-skin-stock: metrics");
	} catch (error) {
		logWarn(ctx, "[ui-skin-stock] metrics reporter failed", error);
	}
}
