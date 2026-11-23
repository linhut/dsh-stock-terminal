#!/usr/bin/env node
// (c) 2026 Jose AI (https://www.linhut.cn)
// https://github.com/linhut/dsh-stock-terminal
// Licensed under the MIT License. See the LICENSE file for details.

/**
 * verify-pack.mjs — 发布/安装前的自检脚本（作为 package.json 的 prepare/verify）。
 *
 * 为什么需要它（awesome-dsh-plugin 维护者 Checklist）：
 *   - prepare 脚本：git 源安装时自动执行，本插件是手写无构建产物（lib/ 已提交），
 *     prepare 只需证明“产物齐全、语法合法”，避免 git 安装得到残缺包。
 *   - files 白名单自检：确认 screenshots.json 引用的截图、皮肤元数据等都在发布白名单内。
 *
 * 用法：
 *   node tools/verify-pack.mjs
 *   退出码：0 = 通过；1 = 存在缺失/语法错误
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");

const REQUIRED = [
	"lib/client.js",
	"lib/index.js",
	"skin.json",
	"cordis.patch.yml",
	"package.json",
	"screenshots.json",
	"assets/screenshot.png",
	"assets/icon.svg"
];

// 清单 icon 字段的体积上限（DSH 清单规范：≤256KiB）
const ICON_MAX_BYTES = 256 * 1024;

const JS_FILES = ["lib/client.js", "lib/index.js", "lib/core/metrics.js", "lib/core/breaker.js", "tools/verify-pack.mjs"];

const failures = [];

function check(name, ok, detail) {
	if (!ok) failures.push(`${name}: ${detail}`);
	console.log((ok ? "[PASS] " : "[FAIL] ") + name + (detail ? " — " + detail : ""));
}

// 1. 必备文件存在
for (const rel of REQUIRED) {
	const p = join(ROOT, rel);
	const ok = existsSync(p) && statSync(p).isFile();
	check("file:" + rel, ok, ok ? "" : "缺失");
}

// 2. JSON 清单可解析
for (const rel of ["package.json", "skin.json", "screenshots.json"]) {
	const p = join(ROOT, rel);
	if (!existsSync(p)) continue;
	try {
		const parsed = JSON.parse(readFileSync(p, "utf8"));
		check("json:" + rel, parsed !== null && typeof parsed === "object", "");
	} catch (error) {
		check("json:" + rel, false, error.message);
	}
}

// 3. JS 语法检查（node --check，零依赖）
for (const rel of JS_FILES) {
	const p = join(ROOT, rel);
	if (!existsSync(p)) continue;
	const result = spawnSync(process.execPath, ["--check", p], { encoding: "utf8" });
	check("syntax:" + rel, result.status === 0, result.status === 0 ? "" : (result.stderr || result.stdout || "").trim().split("\n")[0]);
}

// 4. screenshots.json 引用都在 files 白名单内（发布包自洽）
try {
	const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
	const shots = JSON.parse(readFileSync(join(ROOT, "screenshots.json"), "utf8"));
	const list = Array.isArray(shots) ? shots : Array.isArray(shots.screenshots) ? shots.screenshots : [];
	const files = Array.isArray(pkg.files) ? pkg.files : [];
	const missing = list.filter((p) => !files.some((f) => p === f || p.startsWith(f + "/")));
	check("pack.screenshots-covered", missing.length === 0, missing.length === 0 ? "" : "files 白名单未覆盖: " + missing.join(", "));
} catch (error) {
	check("pack.screenshots-covered", false, error.message);
}

// 5. 图标资产：清单 icon 必须可解析、体积合规、且在白名单内
//    DSH 0.2.x 清单规范要求 icon 为包内相对路径且 ≤256KiB，市场列表页会直接取用。
try {
	const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
	const icon = typeof pkg.icon === "string" ? pkg.icon.trim() : "";
	if (!icon) {
		check("pack.icon", false, "package.json 缺少 icon 字段");
	} else {
		const iconPath = join(ROOT, icon);
		const exists = existsSync(iconPath) && statSync(iconPath).isFile();
		if (!exists) {
			check("pack.icon", false, `${icon} 不存在`);
		} else {
			const size = statSync(iconPath).size;
			const files = Array.isArray(pkg.files) ? pkg.files : [];
			const covered = files.some((f) => icon === f || icon.startsWith(f + "/"));
			const problems = [];
			if (size > ICON_MAX_BYTES) problems.push(`体积 ${size}B 超过 256KiB`);
			if (!covered) problems.push("files 白名单未覆盖");
			check("pack.icon", problems.length === 0, problems.length === 0 ? `${icon} (${size}B)` : problems.join("；"));
		}
	}
} catch (error) {
	check("pack.icon", false, error.message);
}

// 6. 目录完整（assets 非空且截图/图标齐全）
try {
	const assetsDir = join(ROOT, "assets");
	const all = existsSync(assetsDir) ? readdirSync(assetsDir) : [];
	const shots = all.filter((n) => /\.(png|jpe?g|webp|gif)$/i.test(n));
	const vectors = all.filter((n) => /\.svg$/i.test(n));
	const ok = shots.length > 0 && vectors.length > 0;
	check(
		"pack.assets",
		ok,
		ok ? `截图 ${shots.join(",")}；矢量 ${vectors.join(",")}` : `assets 下需同时有截图与 svg（当前 截图${shots.length} 矢量${vectors.length}）`
	);
} catch (error) {
	check("pack.assets", false, error.message);
}

// 7. assets 下每个文件都被 files 白名单覆盖（避免发布包漏资产）
try {
	const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
	const files = Array.isArray(pkg.files) ? pkg.files : [];
	const assetsDir = join(ROOT, "assets");
	const all = existsSync(assetsDir) ? readdirSync(assetsDir).filter((n) => statSync(join(assetsDir, n)).isFile()) : [];
	const uncovered = all.filter((n) => {
		const rel = "assets/" + n;
		return !files.some((f) => rel === f || rel.startsWith(f.replace(/\/+$/, "") + "/"));
	});
	check("pack.assets-covered", uncovered.length === 0, uncovered.length === 0 ? `${all.length} 个资产均被覆盖` : "未覆盖: " + uncovered.map((n) => "assets/" + n).join(", "));
} catch (error) {
	check("pack.assets-covered", false, error.message);
}

console.log("");
if (failures.length > 0) {
	console.error("[结果] " + failures.length + " 个检查未通过");
	process.exit(1);
}
console.log("[结果] 全部通过 ✓（产物齐全、语法合法、发布白名单自洽）");
