// (c) 2026 Jose AI (https://www.linhut.cn)
// https://github.com/linhut/dsh-stock-terminal
// Licensed under the MIT License. See the LICENSE file for details.

// tests/resilience.test.js — 核心可靠性模块单测：熔断状态机 + 指标计数。
// 两个模块都是纯函数式、可注入时钟，因此这里用假时钟精确推进退避阶梯，
// 不依赖真实等待（测试总耗时保持在毫秒级）。

import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");

const {
	createBreaker,
	BREAKER_THRESHOLD,
	BREAKER_BACKOFF_MS
} = await import(pathToFileURL(join(ROOT, "lib", "core", "breaker.js")).href);
const {
	createMetrics,
	startMetricsReporter
} = await import(pathToFileURL(join(ROOT, "lib", "core", "metrics.js")).href);

/** 假时钟：手动推进毫秒，避免测试真的等 5s/10s/30s。 */
function fakeClock(start = 1_700_000_000_000) {
	let t = start;
	return {
		now: () => t,
		advance(ms) { t += ms; }
	};
}

test("默认阈值与退避阶梯符合设计文档（5 次 → 5s/10s/30s）", () => {
	assert.equal(BREAKER_THRESHOLD, 5);
	assert.deepEqual(BREAKER_BACKOFF_MS, [5000, 10000, 30000]);
});

test("连续失败 5 次才开闸，未到阈值仍放行", () => {
	const clock = fakeClock();
	const breaker = createBreaker({ now: clock.now });
	for (let i = 0; i < 4; i += 1) {
		assert.equal(breaker.allow("tencent"), true, `第 ${i + 1} 次失败后仍应放行`);
		breaker.record("tencent", false);
	}
	assert.equal(breaker.isOpen("tencent"), false, "4 次失败不该开闸");
	breaker.record("tencent", false); // 第 5 次
	assert.equal(breaker.isOpen("tencent"), true, "第 5 次失败应开闸");
	assert.equal(breaker.allow("tencent"), false, "开闸期间不得放行");
	assert.equal(breaker.stateOf("tencent").retryAfterMs, 5000);
});

test("退避阶梯逐级上升：5s → 10s → 30s → 封顶 30s", () => {
	const clock = fakeClock();
	const breaker = createBreaker({ now: clock.now });
	for (let i = 0; i < 5; i += 1) {
		breaker.allow("tencent");
		breaker.record("tencent", false);
	}
	assert.equal(breaker.stateOf("tencent").lastDelayMs, 5000, "首次开闸退避 5s");

	// 到期放行探针，探针再失败 → 立刻以**下一级**退避重新开闸
	const probeFailAndCheck = (expectedDelay) => {
		const wait = breaker.stateOf("tencent").retryAfterMs;
		clock.advance(wait);
		assert.equal(breaker.allow("tencent"), true, "到期后应放行一次探针");
		breaker.record("tencent", false);
		assert.equal(breaker.stateOf("tencent").lastDelayMs, expectedDelay);
	};
	probeFailAndCheck(10000);
	probeFailAndCheck(30000);
	probeFailAndCheck(30000); // 封顶，不无限膨胀
});

test("半开探针成功则闭合，并降一级退避", () => {
	const clock = fakeClock();
	const breaker = createBreaker({ now: clock.now });
	// 连开两闸，把 level 推到 2
	for (let round = 0; round < 2; round += 1) {
		for (let i = 0; i < 5; i += 1) {
			breaker.allow("binance");
			breaker.record("binance", false);
		}
		clock.advance(breaker.stateOf("binance").retryAfterMs);
	}
	const levelBefore = breaker.stateOf("binance").level;
	assert.equal(levelBefore, 2);
	assert.equal(breaker.allow("binance"), true, "到期应放行探针");
	breaker.record("binance", true);
	const after = breaker.stateOf("binance");
	assert.equal(after.open, false, "探针成功应闭合");
	assert.equal(after.failures, 0, "成功应清零失败计数");
	assert.equal(after.level, levelBefore - 1, "成功应降一级退避");
	assert.equal(breaker.allow("binance"), true);
});

test("半开期间只放行一个探针（避免并发打爆上游）", () => {
	const clock = fakeClock();
	const breaker = createBreaker({ now: clock.now });
	for (let i = 0; i < 5; i += 1) {
		breaker.allow("tencent");
		breaker.record("tencent", false);
	}
	clock.advance(5000);
	assert.equal(breaker.allow("tencent"), true, "第一个探针放行");
	assert.equal(breaker.allow("tencent"), false, "探针在途时其余请求快速失败");
	breaker.record("tencent", true);
	assert.equal(breaker.allow("tencent"), true, "探针完成后恢复正常");
});

test("熔断按数据源隔离（tencent 挂了不影响 binance）", () => {
	const clock = fakeClock();
	const breaker = createBreaker({ now: clock.now });
	for (let i = 0; i < 5; i += 1) breaker.record("tencent", false);
	assert.equal(breaker.isOpen("tencent"), true);
	assert.equal(breaker.isOpen("binance"), false);
	assert.equal(breaker.allow("binance"), true);
});

test("resetAll 清空所有源的熔断状态", () => {
	const breaker = createBreaker({ now: fakeClock().now });
	for (let i = 0; i < 5; i += 1) breaker.record("yahoo", false);
	assert.equal(breaker.isOpen("yahoo"), true);
	breaker.resetAll();
	assert.equal(breaker.isOpen("yahoo"), false);
	assert.deepEqual(breaker.snapshot(), {});
});

test("metrics：路由命中/未命中、上游成功/耗时与降级都可汇总", () => {
	const metrics = createMetrics();
	metrics.routeHit("quotes");
	metrics.routeHit("quotes");
	metrics.routeMiss("quotes");
	metrics.upstream("tencent", { ok: true, ms: 100 });
	metrics.upstream("tencent", { ok: true, ms: 40 });
	metrics.upstream("tencent", { ok: false, ms: 60 });
	metrics.degraded("tencent-circuit-open");

	assert.equal(metrics.count("quotes.hits"), 2);
	assert.equal(metrics.count("quotes.misses"), 1);
	assert.equal(metrics.count("tencent.ok"), 2);
	assert.equal(metrics.count("tencent.errors"), 1);
	assert.equal(metrics.count("tencent.ms"), 200);

	const line = metrics.summary();
	assert.match(line, /tencent ok=2 err=1 avg=67ms/);
	assert.match(line, /quotes cache=2\/3/);
	assert.match(line, /degraded .*circuit-open=1/);
});

test("metrics：take 取快照后清零，空闲周期 summary 返回 null", () => {
	const metrics = createMetrics();
	metrics.routeMiss("kline");
	const snap = metrics.take();
	assert.equal(snap["kline.misses"], 1);
	assert.equal(metrics.count("kline.misses"), 0, "take 后应清零");
	assert.equal(metrics.summary(), null, "无计数时不应输出空日志");
});

test("metrics：周期汇总日志只在有计数时输出，停止函数可回收", () => {
	const metrics = createMetrics();
	const lines = [];
	const stop = startMetricsReporter(metrics, { intervalMs: 20, log: (line) => lines.push(line) });
	assert.equal(typeof stop, "function");
	// 同步阶段先停掉，验证回收不抛错（真正计时输出依赖 20ms 定时器，此处只验契约）
	stop();
	assert.deepEqual(lines, []);
	metrics.routeHit("minute");
	assert.match(metrics.summary(), /minute cache=1\/1/);
});
