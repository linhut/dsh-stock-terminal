// (c) 2026 Jose AI (https://www.linhut.cn)
// https://github.com/linhut/dsh-stock-terminal
// Licensed under the MIT License. See the LICENSE file for details.

// tests/stream.test.js — SSE /stream 端到端测试。
//
// 用真实的 node:http 服务器挂载 route.handler，再用真实 socket 订阅，
// 验证的是"浏览器会看到什么"：状态码、响应头、首帧 hello、行情帧、断连清理、连接上限。
//
// 关于 0.2.2 的 gzip：本测试环境没有压缩中间件，因此**不能**证明 0.2.2 上不会被缓冲
// （那是验收项 A4）。这里能证明的是：头按规范带了 no-transform、帧能按时到达、
// 连接能正确回收；客户端另有看门狗，即使被缓冲也只是回退轮询，不会卡死。

import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const { apply, __streamStats } = await import(pathToFileURL(join(ROOT, "lib", "index.js")).href);

const STREAM_PATH = "/plugins/dsh-stock/api/stream";

/** 最小 cordis ctx：只记录路由。 */
function makeCtx() {
	const routes = [];
	const ctx = {
		logger: { warn: () => {}, info: () => {} },
		inject(_services, callback) { callback({ settings: { configure() {} } }); },
		effect(fn) { return fn(); },
		webServer: { register(route) { routes.push(route); return () => {}; } }
	};
	return { ctx, routes };
}

/** 起一个真实 HTTP 服务，把某条路由挂上去。 */
async function startServer(route) {
	const server = http.createServer((req, res) => route.handler(req, res));
	await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
	const { port } = server.address();
	return { server, port, close: () => new Promise((resolve) => server.close(resolve)) };
}

/** 腾讯行情桩：按请求的符号生成 v_<sym>="..." 载荷（不发真实网络请求）。 */
function stubTencentFetch() {
	const original = globalThis.fetch;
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
	return { calls, restore: () => { globalThis.fetch = original; } };
}

/** 订阅 SSE，读到第一帧行情（或非 200 响应）就返回。 */
function openStream(port, path, headers = {}) {
	return new Promise((resolve, reject) => {
		const req = http.get(
			{ host: "127.0.0.1", port, path, headers: { "sec-fetch-site": "same-origin", ...headers } },
			(res) => {
				const state = { status: res.statusCode, headers: res.headers, text: "" };
				let settled = false;
				const done = () => { if (!settled) { settled = true; resolve({ req, res, state }); } };
				res.setEncoding("utf8");
				res.on("data", (chunk) => {
					state.text += chunk;
					if (state.text.includes("event: quotes")) done();
				});
				res.on("end", done);
				res.on("error", done);
				if (res.statusCode !== 200) done();
			}
		);
		req.on("error", reject);
		req.setTimeout(5000, () => req.destroy(new Error("stream read timeout")));
	});
}

/** 轮询等待条件成立（不用固定 sleep，避免 flaky 与拖慢测试）。 */
async function waitFor(predicate, timeoutMs = 3000) {
	const deadline = Date.now() + timeoutMs;
	while (Date.now() < deadline) {
		if (predicate()) return true;
		await new Promise((resolve) => setTimeout(resolve, 20));
	}
	return predicate();
}

/** 从 SSE 文本里取出指定事件的所有 data 并 JSON 解析。 */
function framesOf(text, eventName) {
	const out = [];
	for (const match of text.matchAll(new RegExp(`event: ${eventName}\\ndata: ([^\\n]+)`, "g"))) {
		try { out.push(JSON.parse(match[1])); } catch { /* 半截帧跳过 */ }
	}
	return out;
}

test("stream 拒绝非法符号（400）与跨站请求（403）", async () => {
	const stub = stubTencentFetch();
	try {
		const { ctx, routes } = makeCtx();
		apply(ctx, { refreshMs: 5000 });
		const route = routes.find((r) => r.path === STREAM_PATH);
		const { port, close } = await startServer(route);
		try {
			const bad = await openStream(port, STREAM_PATH + "?symbols=" + encodeURIComponent(";rm -rf"));
			assert.equal(bad.state.status, 400);
			assert.match(bad.state.text, /invalid-symbol/);
			bad.req.destroy();

			const empty = await openStream(port, STREAM_PATH);
			assert.equal(empty.state.status, 400, "空 symbols 也应拒绝");
			empty.req.destroy();

			const cross = await openStream(port, STREAM_PATH + "?symbols=sh600519", { "sec-fetch-site": "cross-site" });
			assert.equal(cross.state.status, 403);
			cross.req.destroy();
		} finally {
			await close();
		}
	} finally {
		stub.restore();
	}
});

test("真实连接：响应头合规 + 收到 hello 与 quotes 帧", async () => {
	const stub = stubTencentFetch();
	try {
		const { ctx, routes } = makeCtx();
		apply(ctx, { refreshMs: 5000 });
		const route = routes.find((r) => r.path === STREAM_PATH);
		const { port, close } = await startServer(route);
		let conn;
		try {
			conn = await openStream(port, STREAM_PATH + "?symbols=sh600519,usAAPL");
			assert.equal(conn.state.status, 200);
			// SSE 头：no-transform 是防 gzip 缓冲的关键，缺了 0.2.2 上可能被缓冲
			assert.match(conn.state.headers["content-type"], /^text\/event-stream/);
			assert.match(conn.state.headers["cache-control"], /no-transform/);
			assert.equal(conn.state.headers["x-accel-buffering"], "no");
			assert.match(conn.state.text, /^retry: 15000/);

			const hello = framesOf(conn.state.text, "hello");
			assert.equal(hello.length >= 1, true, "应收到 hello 帧");
			assert.deepEqual(hello[0].symbols, ["sh600519", "usAAPL"]);

			const quotes = framesOf(conn.state.text, "quotes");
			assert.equal(quotes.length >= 1, true, "应收到行情帧");
			const symbols = quotes[0].quotes.map((q) => q.symbol).sort();
			assert.deepEqual(symbols, ["sh600519", "usAAPL"]);
			assert.equal(quotes[0].quotes[0].price, 10);
			assert.equal(quotes[0].quotes[0].source, "tencent");
		} finally {
			if (conn !== undefined) conn.req.destroy();
			await close();
		}
	} finally {
		stub.restore();
	}
});

test("断连后连接与轮询循环都被回收（不泄漏、不空转打上游）", async () => {
	const stub = stubTencentFetch();
	try {
		const { ctx, routes } = makeCtx();
		apply(ctx, { refreshMs: 5000 });
		const route = routes.find((r) => r.path === STREAM_PATH);
		const { port, close } = await startServer(route);
		let conn;
		try {
			conn = await openStream(port, STREAM_PATH + "?symbols=sh600519");
			assert.equal(__streamStats().clients, 1, "订阅后应有一条连接");
			assert.equal(__streamStats().loop, true, "有连接时应启动轮询循环");
			conn.req.destroy();
			const cleaned = await waitFor(() => __streamStats().clients === 0 && __streamStats().loop === false);
			assert.equal(cleaned, true, "断连后应清空连接并停掉循环");
		} finally {
			if (conn !== undefined) conn.req.destroy();
			await close();
		}
	} finally {
		stub.restore();
	}
});

test("连接数上限 8：第 9 个连接被 429 拒绝", async () => {
	const stub = stubTencentFetch();
	try {
		const { ctx, routes } = makeCtx();
		apply(ctx, { refreshMs: 5000 });
		const route = routes.find((r) => r.path === STREAM_PATH);
		const { port, close } = await startServer(route);
		const conns = [];
		try {
			for (let i = 0; i < 8; i += 1) conns.push(await openStream(port, STREAM_PATH + "?symbols=sh6005" + i));
			assert.equal(__streamStats().clients, 8);
			const ninth = await openStream(port, STREAM_PATH + "?symbols=sh600519");
			assert.equal(ninth.state.status, 429);
			assert.match(ninth.state.text, /too-many-streams/);
			ninth.req.destroy();
		} finally {
			for (const conn of conns) conn.req.destroy();
			await waitFor(() => __streamStats().clients === 0);
			await close();
		}
	} finally {
		stub.restore();
	}
});

test("SSE 与 /quotes 共享缓存：多标签页订阅同一批符号只打一次上游", async () => {
	const stub = stubTencentFetch();
	try {
		const { ctx, routes } = makeCtx();
		apply(ctx, { refreshMs: 5000 });
		const route = routes.find((r) => r.path === STREAM_PATH);
		const { port, close } = await startServer(route);
		const conns = [];
		try {
			const first = await openStream(port, STREAM_PATH + "?symbols=sh600519");
			conns.push(first);
			const callsAfterFirst = stub.calls.length;
			assert.equal(callsAfterFirst >= 1, true, "首个订阅应触发一次上游");
			// 第二个标签页订阅同一符号：命中 5s 缓存，不再打上游
			const second = await openStream(port, STREAM_PATH + "?symbols=sh600519");
			conns.push(second);
			assert.equal(stub.calls.length, callsAfterFirst, "第二个订阅应命中缓存，不重复请求上游");
			assert.equal(__streamStats().clients, 2);
		} finally {
			for (const conn of conns) conn.req.destroy();
			await waitFor(() => __streamStats().clients === 0);
			await close();
		}
	} finally {
		stub.restore();
	}
});
