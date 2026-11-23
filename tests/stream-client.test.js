// (c) 2026 Jose AI (https://www.linhut.cn)
// https://github.com/linhut/dsh-stock-terminal
// Licensed under the MIT License. See the LICENSE file for details.

// tests/stream-client.test.js — 客户端 SSE 订阅器（含看门狗回退）行为测试。
//
// 与 dict 测试同思路：从 bundle 原文抽取 src/client/stream.ts 区段，放进 vm 执行，
// 用假 EventSource + 假定时器精确控制时间，验证"被缓冲/断连时一定会回退轮询"。

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { createContext, runInContext } from "node:vm";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const clientSrc = readFileSync(join(ROOT, "lib", "client.js"), "utf8");

/** 抽出 src/client/stream.ts 区段。 */
function extractStreamSection() {
	const start = clientSrc.indexOf("//#region src/client/stream.ts");
	assert.ok(start > 0, "未找到 stream 区段起点");
	const end = clientSrc.indexOf("//#endregion", start);
	assert.ok(end > start, "未找到 stream 区段终点");
	return clientSrc.slice(start, end);
}

const STREAM_SECTION = extractStreamSection();

/** 假 EventSource：记录实例、可手动触发事件。 */
class FakeEventSource {
	static instances = [];
	constructor(url) {
		this.url = url;
		this.closed = false;
		this.handlers = new Map();
		this.onopen = null;
		this.onerror = null;
		FakeEventSource.instances.push(this);
	}
	addEventListener(type, fn) {
		const list = this.handlers.get(type) || [];
		list.push(fn);
		this.handlers.set(type, list);
	}
	close() { this.closed = true; }
	emit(type, payload) {
		for (const fn of this.handlers.get(type) || []) fn(payload);
	}
}

/** 假定时器：手动 flush，避免真实等待 25s。 */
function fakeTimers() {
	const pending = new Map();
	let seq = 0;
	return {
		setTimeout(fn, ms) { seq += 1; pending.set(seq, { fn, ms }); return seq; },
		clearTimeout(id) { pending.delete(id); },
		get size() { return pending.size; },
		flush() {
			const items = [...pending.entries()];
			pending.clear();
			for (const [, item] of items) item.fn();
			return items.map(([, item]) => item.ms);
		}
	};
}

function loadStreamSandbox() {
	const sandbox = { __result: null };
	sandbox.globalThis = sandbox;
	createContext(sandbox);
	runInContext(STREAM_SECTION + "\nglobalThis.__createQuoteStream = createQuoteStream;", sandbox, { filename: "client.js#stream" });
	return sandbox;
}

const EMPTY = Symbol("empty");

/** 建一个订阅器并收集回调。 */
function makeStream(overrides = {}) {
	FakeEventSource.instances = [];
	const sandbox = loadStreamSandbox();
	const timers = fakeTimers();
	const events = { quotes: [], fallback: [] };
	const stream = sandbox.__createQuoteStream(Object.assign({
		EventSourceCtor: FakeEventSource,
		urlFor: (symbols) => "/stream?symbols=" + symbols.join(","),
		onQuotes: (list, ts) => events.quotes.push({ list, ts }),
		onFallback: (reason) => events.fallback.push(reason),
		watchdogMs: 25000,
		setTimeout: timers.setTimeout,
		clearTimeout: timers.clearTimeout
	}, overrides));
	return { stream, timers, events };
}

test("EventSource 不可用时 start 返回 false（直接走轮询）", () => {
	const { stream } = makeStream({ EventSourceCtor: null });
	assert.equal(stream.start(["sh600519"]), false);
	assert.equal(stream.active, false);
});

test("没有符号时不建连接", () => {
	const { stream } = makeStream();
	assert.equal(stream.start([]), false);
	assert.equal(FakeEventSource.instances.length, 0);
	assert.equal(stream.active, false);
});

test("正常路径：收到 hello/quotes 后保持 active，并把行情交给回调", () => {
	const { stream, timers, events } = makeStream();
	assert.equal(stream.start(["sh600519", "usAAPL"]), true);
	assert.equal(stream.active, true);
	const es = FakeEventSource.instances[0];
	assert.match(es.url, /symbols=sh600519,usAAPL/);

	es.onopen();
	es.emit("hello", { data: "{}" });
	stream.active; // 读一下 getter
	assert.equal(timers.size, 1, "应有一个看门狗在等");

	es.emit("quotes", { data: JSON.stringify({ ok: true, ts: 111, quotes: [{ symbol: "sh600519", price: 10 }] }) });
	assert.equal(events.quotes.length, 1);
	assert.equal(events.quotes[0].list[0].price, 10);
	assert.equal(events.quotes[0].ts, 111);
	assert.equal(stream.active, true, "收到帧后应仍在线");
	assert.equal(timers.size, 1, "收到帧后看门狗应重新计时（旧的被清掉）");
});

test("看门狗：完全收不到帧（被 gzip 缓冲的典型表现）→ 回退轮询且关闭连接", () => {
	const { stream, timers, events } = makeStream();
	stream.start(["sh600519"]);
	const es = FakeEventSource.instances[0];
	// 连 onopen 都不给，模拟"连接建立但一个字节都到不了"
	timers.flush();
	assert.deepEqual(events.fallback, ["watchdog"]);
	assert.equal(stream.active, false, "回退后必须停止推送模式");
	assert.equal(es.closed, true, "应关闭 EventSource，避免浏览器自动重连");
	assert.equal(timers.size, 0, "不应留下悬挂定时器");
});

test("连接报错（如 429 连接上限、服务端不可用）也回退", () => {
	const { stream, events } = makeStream();
	stream.start(["sh600519"]);
	FakeEventSource.instances[0].onerror();
	assert.deepEqual(events.fallback, ["error"]);
	assert.equal(stream.active, false);
});

test("坏帧不影响订阅（JSON 解析失败就丢弃，继续等下一帧）", () => {
	const { stream, events } = makeStream();
	stream.start(["sh600519"]);
	const es = FakeEventSource.instances[0];
	es.emit("quotes", { data: "{oops" });
	assert.equal(events.quotes.length, 0);
	assert.equal(events.fallback.length, 0, "坏帧不应触发回退");
	assert.equal(stream.active, true);
});

test("update：集合不变不重建，变了才重连", () => {
	const { stream } = makeStream();
	stream.start(["sh600519", "usAAPL"]);
	assert.equal(FakeEventSource.instances.length, 1);
	// 顺序不同但集合相同 → 不重建
	stream.update(["usAAPL", "sh600519"]);
	assert.equal(FakeEventSource.instances.length, 1, "集合相同不应重建连接");
	// 集合变化 → 重建
	stream.update(["sh600519", "usAAPL", "hk00700"]);
	assert.equal(FakeEventSource.instances.length, 2);
	assert.equal(FakeEventSource.instances[0].closed, true, "旧连接应关闭");
	assert.match(FakeEventSource.instances[1].url, /hk00700/);
});

test("stop/dispose：关闭连接、清定时器，dispose 后不再启动", () => {
	const { stream, timers } = makeStream();
	stream.start(["sh600519"]);
	const es = FakeEventSource.instances[0];
	stream.stop();
	assert.equal(stream.active, false);
	assert.equal(es.closed, true);
	assert.equal(timers.size, 0);
	assert.equal(stream.start(["sh600519"]), true, "stop 之后仍可重新订阅");

	const second = FakeEventSource.instances[1];
	stream.dispose();
	assert.equal(second.closed, true);
	assert.equal(stream.start(["sh600519"]), false, "dispose 后不得再启动");
});

test("bundle 已接线：boot 优先 SSE、在线时跳过轮询、卸载关闭订阅", () => {
	assert.match(clientSrc, /quoteStream = createQuoteStream\(\{/);
	assert.match(clientSrc, /if \(!quoteStream\.start\(wantedSymbolList\(\)\)\) refreshQuotes\(\);/);
	assert.match(clientSrc, /if \(quoteStream !== null && quoteStream\.active\) return;/);
	assert.match(clientSrc, /quoteStream\.dispose\(\)/);
	// 订阅集合随自选/持仓变更同步
	assert.match(clientSrc, /function syncStreamSubscription\(\)/);
	assert.match(clientSrc, /function persistWatchlist\(\) \{ saveJSON\(WATCHLIST_KEY, state\.watchlist\); syncStreamSubscription\(\); \}/);
});
