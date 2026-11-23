// (c) 2026 Jose AI (https://www.linhut.cn)
// https://github.com/linhut/dsh-stock-terminal
// Licensed under the MIT License. See the LICENSE file for details.

/**
 * core/metrics.js — 零依赖计数器 + 周期汇总（OPTIMIZATION-DESIGN-0.2.md §3.4 / P2「无观测」）。
 *
 * 设计约束（重要）：
 *   1. **不暴露任何 HTTP 端点**。指标只进宿主日志，避免把内部状态挂到公网可访问的路由上。
 *   2. 计数器键扁平化为 `<维度>.<字段>`（如 `tencent.errors`、`quotes.hits`），
 *      汇总时按维度聚合，既能一眼看懂又能机器解析。
 *   3. 周期汇总后**清零**（take），日志里每行代表"过去一个周期"，不会越读越大。
 *   4. 无外部依赖、无定时器副作用（定时器由 startMetricsReporter 提供并自动 unref）。
 */

/** 默认汇总周期：5 分钟（与设计文档一致）。 */
export const METRICS_INTERVAL_MS = 5 * 60 * 1000;

/**
 * 创建计数器实例。
 * @param {{ now?: () => number }} [options] - now 可注入，便于单测控制时间。
 * @returns 计数器对象（见下方方法注释）。
 */
export function createMetrics(options = {}) {
	const now = typeof options.now === "function" ? options.now : () => Date.now();
	const counters = new Map();
	let startedAt = now();

	function bump(key, delta = 1) {
		counters.set(key, (counters.get(key) || 0) + delta);
	}

	function snapshot() {
		const out = {};
		for (const key of [...counters.keys()].sort()) out[key] = counters.get(key);
		return out;
	}

	function clear() {
		counters.clear();
		startedAt = now();
	}

	/**
	 * 一行人类可读摘要，例如：
	 *   tencent ok=8 err=1 avg=142ms | quotes cache=3/5 | degraded circuit-open=2
	 * 无任何计数时返回 null（调用方据此跳过日志，空闲不刷屏）。
	 */
	function summary() {
		const snap = snapshot();
		const keys = Object.keys(snap);
		if (keys.length === 0) return null;

		const groups = new Map();
		for (const key of keys) {
			const dot = key.indexOf(".");
			if (dot <= 0) continue;
			const head = key.slice(0, dot);
			const tail = key.slice(dot + 1);
			const bucket = groups.get(head) || {};
			bucket[tail] = snap[key];
			groups.set(head, bucket);
		}

		const parts = [];
		for (const [head, f] of groups) {
			const ok = f.ok || 0;
			const errors = f.errors || 0;
			const calls = ok + errors;
			const hits = f.hits || 0;
			const misses = f.misses || 0;

			const bits = [];
			if (calls > 0) {
				bits.push(`ok=${ok}`, `err=${errors}`);
				const avg = Math.round((f.ms || 0) / calls);
				if (avg > 0) bits.push(`avg=${avg}ms`);
			}
			if (hits > 0 || misses > 0) bits.push(`cache=${hits}/${hits + misses}`);
			// 未匹配 ok/errors/hits/misses/ms 的字段原样追加（如 degraded 的告警名）
			for (const [k, v] of Object.entries(f)) {
				if (["ok", "errors", "ms", "hits", "misses"].includes(k)) continue;
				bits.push(`${k}=${v}`);
			}
			if (bits.length > 0) parts.push(`${head} ${bits.join(" ")}`);
		}
		return parts.length > 0 ? parts.join(" | ") : null;
	}

	return {
		/** 原始自增，供特殊维度使用（如 `degraded.xxx`）。 */
		bump,
		/** 读取单个计数。 */
		count(key) {
			return counters.get(key) || 0;
		},
		/** 路由层：命中缓存（未打上游）。 */
		routeHit(route) {
			bump(`${route}.hits`);
		},
		/** 路由层：未命中（通常会打一次上游）。 */
		routeMiss(route) {
			bump(`${route}.misses`);
		},
		/** 上游层：一次调用的成功/失败与耗时。 */
		upstream(source, result) {
			const ok = result !== null && typeof result === "object" && result.ok === true;
			bump(`${source}.${ok ? "ok" : "errors"}`);
			const ms = result !== null && typeof result === "object" ? Number(result.ms) : 0;
			if (Number.isFinite(ms) && ms > 0) bump(`${source}.ms`, ms);
		},
		/** 降级事件：熔断开闸、跨源回退、数据不足回落等。 */
		degraded(reason) {
			bump(`degraded.${reason}`);
		},
		snapshot,
		/** 取快照并清零（周期汇总用）。 */
		take() {
			const snap = snapshot();
			clear();
			return snap;
		},
		/** 清零并重置统计窗口起点（apply 时调用，保证多次 apply 互不污染）。 */
		reset() {
			clear();
		},
		summary,
		/** 统计窗口起始时间（毫秒），便于日志标注周期长度。 */
		get startedAt() {
			return startedAt;
		}
	};
}

/**
 * 启动周期汇总日志。定时器自动 `unref()`，不会拖住进程退出。
 * @param metrics - createMetrics() 的返回值。
 * @param {{ intervalMs?: number, log?: (line: string) => void }} [options]
 * @returns 停止函数。
 */
export function startMetricsReporter(metrics, options = {}) {
	const intervalMs = Number.isFinite(Number(options.intervalMs)) && Number(options.intervalMs) > 0
		? Number(options.intervalMs)
		: METRICS_INTERVAL_MS;
	const log = typeof options.log === "function" ? options.log : () => {};

	const timer = setInterval(() => {
		// 先取摘要再清零：一行日志 = 一个周期的增量
		const line = metrics.summary();
		metrics.take();
		if (line === null) return;
		try {
			log(`[ui-skin-stock] metrics ${line}`);
		} catch {
			// 日志失败绝不影响行情服务
		}
	}, intervalMs);

	if (typeof timer.unref === "function") timer.unref();

	return () => clearInterval(timer);
}
