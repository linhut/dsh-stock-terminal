// (c) 2026 Jose AI (https://www.linhut.cn)
// https://github.com/linhut/dsh-stock-terminal
// Licensed under the MIT License. See the LICENSE file for details.

/**
 * core/breaker.js — 按数据源隔离的失败退避 + 熔断（OPTIMIZATION-DESIGN-0.2.md §3.4 / P2「无退避」）。
 *
 * 行为契约：
 *   - **连续失败阈值**：同一数据源连续失败 `threshold`（默认 5）次 → 熔断开闸。
 *   - **退避阶梯**：5s → 10s → 30s，重复开闸逐级上升，封顶 30s（不无限膨胀）。
 *   - **半开探测**：开闸到期后放行**一次**探针；探针成功即闭合并降一级，
 *     探针失败立刻回到开闸（不留"失败 1 次不算数"的口子）。
 *   - **按源隔离**：tencent 熔断不影响 binance/frankfurter/yahoo/sina。
 *
 * 为什么不直接重试：行情是"尽力而为"的数据。上游整体不可用时，重试只会放大压力、
 * 拖长首屏时间；快速失败（返回空切片、前端按"无数据"降级）体验更好，也保护上游。
 */

/** 默认连续失败阈值。 */
export const BREAKER_THRESHOLD = 5;

/** 默认退避阶梯（毫秒）。 */
export const BREAKER_BACKOFF_MS = [5000, 10000, 30000];

/**
 * 创建熔断注册表。
 * @param {{ threshold?: number, backoffMs?: number[], now?: () => number }} [options]
 *   now 可注入，便于单测用假时钟推进时间。
 */
export function createBreaker(options = {}) {
	const threshold = Number.isFinite(Number(options.threshold)) && Number(options.threshold) > 0
		? Math.trunc(Number(options.threshold))
		: BREAKER_THRESHOLD;
	const backoffMs = Array.isArray(options.backoffMs) && options.backoffMs.length > 0
		? options.backoffMs.map((n) => (Number.isFinite(Number(n)) && Number(n) > 0 ? Number(n) : BREAKER_BACKOFF_MS[0]))
		: BREAKER_BACKOFF_MS.slice();
	const now = typeof options.now === "function" ? options.now : () => Date.now();

	/** @type {Map<string, {failures:number, level:number, openUntil:number, probing:boolean, opened:number, lastDelayMs:number}>} */
	const states = new Map();

	function stateOf(name) {
		const key = String(name);
		let state = states.get(key);
		if (state === undefined) {
			state = { failures: 0, level: 0, openUntil: 0, probing: false, opened: 0, lastDelayMs: 0 };
			states.set(key, state);
		}
		return state;
	}

	function open(state) {
		const delay = backoffMs[Math.min(state.level, backoffMs.length - 1)];
		state.level += 1;
		state.failures = 0;
		state.probing = false;
		state.openUntil = now() + delay;
		state.opened += 1;
		state.lastDelayMs = delay;
	}

	/** 只读查询：不存在就返回 undefined，**不**创建状态（否则快照会被查询污染）。 */
	function peek(name) {
		return states.get(String(name));
	}

	function describe(name) {
		const state = peek(name);
		if (state === undefined) {
			return { failures: 0, level: 0, probing: false, open: false, retryAfterMs: 0, opened: 0, lastDelayMs: 0 };
		}
		const retryAfterMs = state.openUntil === 0 ? 0 : Math.max(0, state.openUntil - now());
		return {
			failures: state.failures,
			level: state.level,
			probing: state.probing,
			open: retryAfterMs > 0,
			retryAfterMs,
			opened: state.opened,
			lastDelayMs: state.lastDelayMs
		};
	}

	return {
		threshold,
		backoffMs,
		/** 当前是否已开闸（仍在退避窗口内）。 */
		isOpen(name) {
			return describe(name).open;
		},
		/**
		 * 是否放行本次调用。
		 * - 闭合态：true
		 * - 开闸且未到期：false
		 * - 开闸已到期：放行一次探针（并标记 probing，避免并发探针打爆上游）
		 */
		allow(name) {
			const state = stateOf(name);
			if (state.openUntil === 0) return true;
			if (now() < state.openUntil) return false;
			if (state.probing) return false;
			state.probing = true;
			return true;
		},
		/** 记录一次调用结果；成功会清除失败计数（并降一级退避）。 */
		record(name, ok) {
			const state = stateOf(name);
			if (ok) {
				state.failures = 0;
				state.probing = false;
				state.openUntil = 0;
				state.level = Math.max(0, state.level - 1);
				return;
			}
			state.failures += 1;
			// 探针失败立即重新开闸；闭合态需攒够 threshold 次连续失败
			if (state.probing || state.failures >= threshold) open(state);
		},
		/** 仍在退避窗口内的剩余毫秒数（未开闸为 0）。 */
		retryAfterMs(name) {
			return describe(name).retryAfterMs;
		},
		stateOf(name) {
			return describe(name);
		},
		/** 只重置某个源（上游恢复后手动恢复用）。 */
		reset(name) {
			states.delete(String(name));
		},
		/** 重置全部（apply 时调用，保证多次 apply / 多次单测互不污染）。 */
		resetAll() {
			states.clear();
		},
		/** 快照，便于测试与排障。 */
		snapshot() {
			const out = {};
			for (const name of [...states.keys()].sort()) out[name] = describe(name);
			return out;
		}
	};
}
