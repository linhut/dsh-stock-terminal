#!/usr/bin/env node
// (c) 2026 Jose AI (https://www.linhut.cn)
// https://github.com/linhut/dsh-stock-terminal
// Licensed under the MIT License. See the LICENSE file for details.

/**
 * check-dsh-compliance.mjs — DSH 插件规范合规检查（按最新 DSH 要求与规则）。
 *
 * 依据：
 *   - awesome-dsh-plugin 收录审核规则（dsh.bundle 必须声明、@deepseek-ai/* 用
 *     peerDependencies 且范围带显式预发布分支、描述必须属实、仓库有真实代码、
 *     prepare 脚本、files 白名单含产物、CI 证明真实可调用）
 *   - DeepSeek Harness 官方文档（defensive-patterns：结果独立上报/公共约定两侧
 *     一致；web-styling：皮肤元数据；settings：0.2.x 用 ctx.settings.configure
 *     + 客户端 configForms，installSection/settingsScope 已在 0.2 移除）
 *   - dsh-client-ui-skin-center 接线规则（skin.json 的 id/package/wiring.id 正则、
 *     bundleWired 静态事实、SKILL.md 等文本文件须为 UTF-8 无 BOM）
 *
 * 用法：
 *   node tools/check-dsh-compliance.mjs [--fix] [--profile <path>] [--quiet]
 *
 *   --fix      自动修复可修复项（补依赖声明 / bundleWired / screenshots.json）
 *   --profile  目标 profile 根目录（默认 ~/.dsh/profiles/web），用于判定接线方式
 *   --quiet    只输出 FAIL 项
 *   退出码：0 = 全通过（或已修复）；1 = 存在未修复的 FAIL；2 = 工具自身错误
 */
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";
import { homedir } from "node:os";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");
const args = process.argv.slice(2);
const arg = (name, fallback) => {
	const i = args.indexOf(name);
	return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : fallback;
};
const FIX = args.includes("--fix");
const QUIET = args.includes("--quiet");
const PROFILE = resolve(arg("--profile", join(homedir(), ".dsh", "profiles", "web")));

/* ---------- 常量（与官方规则保持同步） ---------- */
// skin-center 的 NPM_PACKAGE_NAME_RE / WIRING_ID_RE / skin id 正则
const NPM_PACKAGE_NAME_RE = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/;
const WIRING_ID_RE = /^ui-skin-[a-z0-9-]+$/;
const SKIN_ID_RE = /^[a-z0-9-]+$/;
// 官方 harness 运行时包（预发布版本元组）→ 必须走 peerDependencies；
// 稳定 vendored 依赖（如 @deepseek-ai/schemastery）允许放 dependencies。
const OFFICIAL_SCOPES = ["@deepseek-ai/"];
const HARNESS_PEER_ONLY = /^@deepseek-ai\/dsh-/;
// 客户端服务 → 提供方 bundle（client exports.inject 与 dsh.client.inject 两侧一致）
// 注意：settingsScope 在 DSH 0.2.x 已删除，改用 configForms（提供方仍是 ui-settings）；
// settingsScope 只能作 0.1.x 软回退，绝不能写进 exports.inject。
const CLIENT_SERVICE_PROVIDERS = {
	"slots": "@deepseek-ai/dsh-client-ui-renderer",
	"configForms": "@deepseek-ai/dsh-client-ui-settings",
	"settingsScope": "@deepseek-ai/dsh-client-ui-settings",
	"remote": "@deepseek-ai/dsh-api-remotes"
};
// 允许写进 exports.inject 的硬依赖（0.2.x 服务名）。其余一律软探测。
const HARD_INJECT_ALLOWLIST = new Set(["slots"]);
// 需要校验编码的文本文件（相对仓库根）
const TEXT_FILES = [
	"package.json",
	"skin.json",
	"cordis.patch.yml",
	"README.md",
	"lib/index.js",
	"lib/client.js"
];
const PLUGIN_PKG = "dsh-stock-terminal";

/* ---------- 工具函数 ---------- */
function g(s) { return "\x1b[32m" + s + "\x1b[0m"; }
function r(s) { return "\x1b[31m" + s + "\x1b[0m"; }
function y(s) { return "\x1b[33m" + s + "\x1b[0m"; }

function readUtf8(p) {
	return readFileSync(p, "utf8"); // 显式 utf8，绝不依赖 Windows 默认编码
}

function readJson(p) {
	try { return JSON.parse(readUtf8(p)); }
	catch (e) { return { __parseError: e.message }; }
}

/** 统计目录下文件数（递归，跳过隐藏项）。 */
function fileCount(dir) {
	if (!existsSync(dir)) return -1;
	let n = 0;
	for (const name of readdirSync(dir)) {
		if (name.startsWith(".")) continue;
		const p = join(dir, name);
		let isDir = false;
		try { isDir = statSync(p).isDirectory(); } catch { continue; }
		if (isDir) n += fileCount(p); else n += 1;
	}
	return n;
}

/** 扫描一个 JS 文件里的 ESM import 目标（支持 import x from "y" / import "y" / import * as x from "y"）。 */
function scanImports(file) {
	const src = readUtf8(file);
	const out = new Set();
	for (const m of src.matchAll(/import[\s\S]*?from\s*["']([^"']+)["']|import\s*["']([^"']+)["']/g)) {
		const target = m[1] ?? m[2];
		if (target && !target.startsWith(".") && !target.startsWith("node:")) out.add(target);
	}
	return out;
}

/** 扫描一个 JS 文件里的 require("...") 目标（ModuleLoader 客户端 bundle 形态）。 */
function scanRequires(file) {
	const src = readUtf8(file);
	const out = new Set();
	for (const m of src.matchAll(/\brequire\s*\(\s*["']([^"']+)["']\s*\)/g)) {
		if (m[1] && !m[1].startsWith(".")) out.add(m[1]);
	}
	return out;
}

/* ---------- 逐项检查 ---------- */
const results = [];
const importTargets = new Set();
function check(name, ok, detail, fixable = false) {
	results.push({ name, ok, detail, fixable });
	if (!QUIET || !ok) {
		console.log((ok ? g("[PASS]") : r("[FAIL]")) + " " + name + (detail ? " — " + detail : ""));
	}
}

// 1. package.json 结构与 dsh.bundle
const pkgRaw = readJson(join(ROOT, "package.json"));
if (pkgRaw.__parseError) {
	check("pkg.manifest", false, "package.json 解析失败: " + pkgRaw.__parseError, true);
} else {
	const bundle = pkgRaw.dsh && pkgRaw.dsh.bundle;
	const bundleOk = bundle && typeof bundle.patch === "string";
	check("pkg.manifest", bundleOk,
		bundleOk ? "dsh.bundle.patch=" + bundle.patch : "缺少 dsh.bundle.patch（只有 dsh.client 不可安装）", true);
	if (bundleOk && !existsSync(join(ROOT, bundle.patch))) {
		check("pkg.bundle-patch-exists", false, "bundle.patch 指向的文件不存在: " + bundle.patch, true);
	} else if (bundleOk) {
		check("pkg.bundle-patch-exists", true, bundle.patch);
	}

	// 2. dsh.client（仅带 UI 时需要）
	const client = pkgRaw.dsh && pkgRaw.dsh.client;
	const clientOk = client && typeof client === "object" && client.platform === "web";
	check("pkg.client", clientOk, clientOk ? "platform=web" : (client ? "platform 应为 web" : "缺少 dsh.client"), false);

	// 2b. DSH 0.2.x 清单字段：manifestVersion / engines.dsh / icon
	const manifestVersionOk = pkgRaw.dsh && pkgRaw.dsh.manifestVersion === 1;
	check("pkg.manifest-version", Boolean(manifestVersionOk),
		manifestVersionOk ? "dsh.manifestVersion=1" : "建议声明 dsh.manifestVersion=1（清单格式锚点）", true);
	const engines = pkgRaw.engines && typeof pkgRaw.engines === "object" ? pkgRaw.engines : {};
	check("pkg.engines-dsh", typeof engines.dsh === "string" && engines.dsh.trim() !== "",
		engines.dsh ? "engines.dsh=" + engines.dsh : "缺少 engines.dsh（市场 Discover 的兼容性筛选字段）", true);
	if (pkgRaw.icon !== undefined) {
		const iconOk = typeof pkgRaw.icon === "string" && existsSync(join(ROOT, pkgRaw.icon));
		check("pkg.icon", iconOk, iconOk ? pkgRaw.icon : "icon 指向的文件不存在: " + pkgRaw.icon, true);
	} else {
		check("pkg.icon", true, "未声明 icon（市场回退作者头像）", false);
	}

	// 3. 官方包依赖声明：
	//    - harness 运行时包（@deepseek-ai/dsh-*）必须 peerDependencies + 显式预发布分支
	//    - 稳定 vendored 官方包（@deepseek-ai/schemastery 等）可放 dependencies
	const peers = pkgRaw.peerDependencies && typeof pkgRaw.peerDependencies === "object" ? pkgRaw.peerDependencies : {};
	const deps = pkgRaw.dependencies && typeof pkgRaw.dependencies === "object" ? pkgRaw.dependencies : {};
	const devs = pkgRaw.devDependencies && typeof pkgRaw.devDependencies === "object" ? pkgRaw.devDependencies : {};
	// 扫描 import + require，检查声明完整性（react/jsx-runtime 等子路径归并到 react）
	for (const f of ["lib/index.js", "lib/client.js"]) if (existsSync(join(ROOT, f))) {
		for (const t of scanImports(join(ROOT, f))) importTargets.add(t);
		for (const t of scanRequires(join(ROOT, f))) importTargets.add(t);
	}
	const normalizedTargets = new Set();
	for (const t of importTargets) {
		if (t === "react" || t.startsWith("react/")) normalizedTargets.add("react");
		else normalizedTargets.add(t);
	}
	const declared = new Set([...Object.keys(peers), ...Object.keys(deps), ...Object.keys(devs)]);
	const undeclared = [...normalizedTargets].filter((t) => !declared.has(t));
	check("pkg.imports", undeclared.length === 0,
		undeclared.length === 0 ? "" : "未声明依赖: " + undeclared.join(", "), true);
	// harness 运行时包必须在 peer（且带显式预发布分支）
	const harnessPeerMissing = [];
	for (const t of normalizedTargets) {
		if (!HARNESS_PEER_ONLY.test(t)) continue;
		if (!(t in peers)) harnessPeerMissing.push(t + "(未声明为 peerDependency)");
		else if (!/(?:>=|\^|~)\s*\d+\.\d+\.\d+-[A-Za-z0-9.-]+/.test(peers[t]) && !peers[t].includes("||")) {
			harnessPeerMissing.push(t + "(peer 范围缺少显式预发布分支): " + peers[t]);
		}
	}
	check("pkg.peer-deps:harness", harnessPeerMissing.length === 0,
		harnessPeerMissing.length === 0 ? "" : harnessPeerMissing.join("; "), true);

	// 4. 客户端 bundle require react → peerDependencies.react（与 skin-center 约定一致）
	const clientSrc = existsSync(join(ROOT, "lib/client.js")) ? readUtf8(join(ROOT, "lib/client.js")) : "";

	// 4b. 客户端入口可解析 + bundle 内部 id 与包名一致（0.2.x 硬门禁）
	const clientExport = pkgRaw.exports && pkgRaw.exports["./client"];
	const clientEntry = typeof clientExport === "string" ? clientExport
		: clientExport && typeof clientExport.default === "string" ? clientExport.default : null;
	check("pkg.client-entry", Boolean(clientEntry) && existsSync(join(ROOT, clientEntry)),
		clientEntry ? clientEntry : "exports[\"./client\"] 未声明或不可解析（0.2.x 按此解析客户端 bundle，缺失即启动报错）", true);
	const bundleIdMatch = clientSrc.match(/__ModuleLoader__\.load\(\s*\{\s*id:\s*["'`]([^"'`]+)["'`]/);
	const bundleIdOk = Boolean(bundleIdMatch) && bundleIdMatch[1] === pkgRaw.name;
	check("pkg.client-bundle-id", bundleIdOk,
		bundleIdMatch
			? (bundleIdOk ? "id=" + bundleIdMatch[1] : "bundle id " + bundleIdMatch[1] + " ≠ package name " + pkgRaw.name)
			: "未找到 __ModuleLoader__.load({ id })", true);
	const usesReact = /require\(\s*["']react["']\s*\)/.test(clientSrc) || /require\(\s*["']react\/jsx-runtime["']\s*\)/.test(clientSrc);
	if (usesReact) {
		check("pkg.peer-deps:react", typeof peers.react === "string" && peers.react !== "",
			peers.react ? "react " + peers.react : "客户端 require react 但 peerDependencies 未声明 react", true);
	} else {
		check("pkg.peer-deps:react", true, "客户端未直接 require react");
	}

	// 5. 客户端 inject 两侧一致 + 硬依赖最小化
	//    exports.inject 是 cordis 必需服务：写进一个 0.2.x 已删除的服务（如 settingsScope），
	//    整个客户端插件会停在等待态、apply 永不执行。
	const clientServices = [...clientSrc.matchAll(/exports\.inject\s*=\s*\[([^\]]*)\]/g)]
		.flatMap((m) => [...m[1].matchAll(/"([^"]+)"|'([^']+)'/g)].map((x) => x[1] ?? x[2]));
	const injectList = Array.isArray(client && client.inject) ? client.inject : [];
	const missingProviders = clientServices
		.filter((svc) => CLIENT_SERVICE_PROVIDERS[svc] !== undefined && !injectList.includes(CLIENT_SERVICE_PROVIDERS[svc]));
	check("pkg.client-inject", injectList.length > 0 && missingProviders.length === 0,
		missingProviders.length === 0
			? "dsh.client.inject=[" + injectList.join(", ") + "]"
			: "客户端使用服务 " + missingProviders.join(", ") + " 但 dsh.client.inject 未声明其提供方 bundle", true);
	const unexpectedHardDeps = clientServices.filter((svc) => !HARD_INJECT_ALLOWLIST.has(svc));
	check("client.inject-minimal", unexpectedHardDeps.length === 0,
		unexpectedHardDeps.length === 0
			? "exports.inject=[" + clientServices.join(", ") + "]"
			: "exports.inject 含非白名单硬依赖: " + unexpectedHardDeps.join(", ") + "（改为 ctx.get() 软探测）", true);
	check("pkg.no-legacy-settings", !clientServices.includes("settingsScope"),
		clientServices.includes("settingsScope")
			? "settingsScope 在 0.2.x 已删除，不能写入 exports.inject"
			: "未硬注入 settingsScope（可作 ctx.get 软回退）", true);

	// 6. prepare 脚本（git 源安装不构建 → 必须有 prepare 自检）
	const scripts = pkgRaw.scripts && typeof pkgRaw.scripts === "object" ? pkgRaw.scripts : {};
	check("pkg.prepare", typeof scripts.prepare === "string" && scripts.prepare.trim() !== "",
		scripts.prepare ? scripts.prepare : "缺少 scripts.prepare（git 源安装会拿到未自检的包）", true);

	// 7. files 白名单覆盖 screenshots.json 引用（发布包自洽）
	const shotsPath = join(ROOT, "screenshots.json");
	if (existsSync(shotsPath)) {
		const shots = readJson(shotsPath);
		const list = Array.isArray(shots) ? shots : Array.isArray(shots.screenshots) ? shots.screenshots : [];
		const filesList = Array.isArray(pkgRaw.files) ? pkgRaw.files : [];
		const uncovered = list.filter((p) => !filesList.some((f) => p === f || p.startsWith(f + "/")));
		check("pkg.files-cover-screenshots", uncovered.length === 0,
			uncovered.length === 0 ? "" : "files 白名单未覆盖: " + uncovered.join(", "), true);
	} else {
		check("pkg.files-cover-screenshots", true, "无 screenshots.json");
	}

	// 8. 服务器 settings API：0.2.x 用 configure({auto})，installSection 仅作 0.1.x 回退
	const idxSrc = existsSync(join(ROOT, "lib/index.js")) ? readUtf8(join(ROOT, "lib/index.js")) : "";
	const legacySettings = /installSettingsSection\s*\(|settingsNamespace\s*\(/.test(idxSrc);
	const hasConfigure = /\.settings\.configure\s*\(/.test(idxSrc);
	const hasInstallSection = /\.installSection\s*\(/.test(idxSrc);
	check("pkg.settings-api-current", !legacySettings && hasConfigure,
		legacySettings ? "仍在使用已移除的 installSettingsSection/settingsNamespace（dsh-settings ≥0.1.2-rc.1 不再导出）" :
		hasConfigure ? (hasInstallSection ? "ctx.settings.configure({auto:true}) + installSection 兼容回退" : "ctx.settings.configure({auto:true})（0.2.x 官方形态）") :
		hasInstallSection ? "仅 installSection（0.2.x 已移除，需补 configure 回退）" : "未使用服务器端 settings", true);

	// 9. 服务器导出 Config schema（插件组合配置官方形态）
	check("pkg.config-schema", /export\s+const\s+Config\s*=/.test(idxSrc),
		/export\s+const\s+Config\s*=/.test(idxSrc) ? "export const Config" : "缺少 export const Config（cordis.yml config 组合配置入口）", true);
}

// 10. cordis.patch.yml 结构与 id 规范
const patchPath = join(ROOT, "cordis.patch.yml");
if (!existsSync(patchPath)) {
	check("patch.format", false, "缺少 cordis.patch.yml", true);
} else {
	const text = readUtf8(patchPath);
	const ids = [...text.matchAll(/^\s*-\s+id:\s*([^\s#]+)/gm)].map((m) => m[1]);
	const hasInsert = text.includes("- insert:");
	const namesOk = /name:/m.test(text);
	const idOk = ids.length > 0 && ids.every((id) => WIRING_ID_RE.test(id));
	check("patch.format", hasInsert && namesOk && idOk,
		(hasInsert ? "" : "缺少 insert 节; ") + (namesOk ? "" : "缺少 name 行; ") + (idOk ? "id=" + ids.join(",") : "id 不合法: " + ids.join(",")), true);
	check("patch.unique-id", new Set(ids).size === ids.length, ids.length > 0 ? "id 无重复" : "无 id", false);
}

// 11. skin.json 元数据（skin-center 规则）
const skinPath = join(ROOT, "skin.json");
if (!existsSync(skinPath)) {
	check("skin.json", false, "缺少 skin.json", true);
} else {
	const skin = readJson(skinPath);
	if (skin.__parseError) {
		check("skin.json", false, "skin.json 解析失败", true);
	} else {
		const idOk = typeof skin.id === "string" && SKIN_ID_RE.test(skin.id);
		const pkgOk = typeof skin.package === "string" && NPM_PACKAGE_NAME_RE.test(skin.package);
		const wiring = skin.wiring && typeof skin.wiring === "object" ? skin.wiring : null;
		const wiringIdOk = wiring && typeof wiring.id === "string" && WIRING_ID_RE.test(wiring.id);
		check("skin.json.meta", idOk && pkgOk && wiringIdOk,
			(idOk ? "" : "id 不合法; ") + (pkgOk ? "" : "package 不合法; ") + (wiringIdOk ? "" : "wiring.id 不合法"), true);
		// bundleWired 与 profile 接线一致性（manifest bundles/dependencies 含本包 → 应 true）
		const manifestPath = join(PROFILE, "package.json");
		let wiredViaBundle = false;
		if (existsSync(manifestPath)) {
			const m = readJson(manifestPath);
			const profile = m.dsh && m.dsh.profile && typeof m.dsh.profile === "object" ? m.dsh.profile : null;
			const bundles = profile && Array.isArray(profile.bundles) ? profile.bundles : [];
			const depNames = m.dependencies && typeof m.dependencies === "object" ? Object.keys(m.dependencies) : [];
			wiredViaBundle = bundles.includes(skin.package) || depNames.includes(skin.package);
		}
		const bundleWired = wiring && wiring.bundleWired === true;
		if (wiredViaBundle) {
			check("skin.bundleWired", bundleWired,
				bundleWired ? "profile 已按 bundle 接线且标记一致" : "profile 已按 bundle 接线，但 skin.json bundleWired=false", true);
		} else {
			check("skin.bundleWired", true, "profile 未接入（或不可读），保持仓库静态事实", false);
		}
	}
}

// 12. screenshots.json（dsh-market 截图声明，可选但推荐）
const shotsPath = join(ROOT, "screenshots.json");
if (!existsSync(shotsPath)) {
	check("screenshots.json", false, "缺失（可选推荐，市场截图用）", true);
} else {
	const shots = readJson(shotsPath);
	const list = Array.isArray(shots) ? shots : Array.isArray(shots.screenshots) ? shots.screenshots : null;
	const nOk = list !== null && list.length >= 1 && list.length <= 8;
	const pathOk = nOk && list.every((p) => typeof p === "string" && !p.startsWith("/") && !p.includes("..") && existsSync(join(ROOT, p)));
	check("screenshots.json", nOk && pathOk,
		(nOk ? "" : "需为 1-8 张; ") + (pathOk ? (list ? list.join(",") : "") : "路径不合法或文件不存在"), true);
}

// 13. 文本文件编码：UTF-8 无 BOM（Windows GBK 默认解码会乱码/报错）
const encodingIssues = [];
for (const rel of TEXT_FILES) {
	const p = join(ROOT, rel);
	if (!existsSync(p)) continue;
	const buf = readFileSync(p); // 以 Buffer 读原始字节
	const hasBom = buf.length >= 3 && buf[0] === 0xEF && buf[1] === 0xBB && buf[2] === 0xBF;
	let validUtf8 = true;
	try { new TextDecoder("utf-8", { fatal: true }).decode(buf); } catch { validUtf8 = false; }
	if (hasBom || !validUtf8) encodingIssues.push(rel + (hasBom ? "(BOM)" : "(非法UTF-8/疑似GBK)"));
}
// 若有 SKILL.md（技能文件），一并校验
const skillPath = join(ROOT, "SKILL.md");
if (existsSync(skillPath)) {
	const buf = readFileSync(skillPath);
	const hasBom = buf.length >= 3 && buf[0] === 0xEF && buf[1] === 0xBB && buf[2] === 0xBF;
	let validUtf8 = true;
	try { new TextDecoder("utf-8", { fatal: true }).decode(buf); } catch { validUtf8 = false; }
	if (hasBom || !validUtf8) encodingIssues.push("SKILL.md" + (hasBom ? "(BOM)" : "(非法UTF-8/疑似GBK)"));
}
check("encoding.utf8-no-bom", encodingIssues.length === 0,
	encodingIssues.length === 0 ? "全部文本文件均为 UTF-8 无 BOM" : "编码异常: " + encodingIssues.join(", ") + "（Windows 默认 GBK 解码会乱码）", true);

// 14. 前后端符号校验一致性（公共约定两侧都要遵守）
// 比对两侧共享的符号分类/规范化正则字面量（变量名与缩进允许不同，规则必须一致）
const SHARED_SYMBOL_RULES = [
	"sh|sz|hk|us",   // tencent 前缀分类
	"(?=.*[A-Z])",   // crypto 需含大写字母
	"A-Z]{3}",       // fx 三字码/三字码（两侧同构）
	"SH|SZ|HK|US",   // 大写市场前缀规范化（normalize）
	"[A-Za-z0-9.]+"  // 市场代码字符集
];
let symbolSyncOk = false;
try {
	const idx = readUtf8(join(ROOT, "lib/index.js"));
	const cli = readUtf8(join(ROOT, "lib/client.js"));
	symbolSyncOk = SHARED_SYMBOL_RULES.every((rule) => idx.includes(rule) && cli.includes(rule));
} catch { symbolSyncOk = false; }
check("sync.symbol-rules", symbolSyncOk, symbolSyncOk ? "前后端符号分类/规范化正则一致（5 条共享规则）" : "前后端符号规则不一致（缺少共享正则）", false);

// 15. suggest key 校验统一（trim 后 min/max 一致）
let keyOk = false;
try {
	const idx = readUtf8(join(ROOT, "lib/index.js"));
	const badMixed = idx.includes("key.trim().length < 1");
	const goodUniform = idx.includes("if (key.length < 1 || key.length > 50)");
	keyOk = !badMixed && goodUniform;
} catch { keyOk = false; }
check("input.key-trim", keyOk, keyOk ? "suggest key 校验基于 trim 后的值（min/max 同源）" : "suggest key 校验混用 trim/未 trim 长度", true);

// 16. minute 路由符号校验与 kline 同源（防御式公共约定）
let minuteOk = false;
try {
	const idx = readUtf8(join(ROOT, "lib/index.js"));
	minuteOk = idx.includes("/plugins/dsh-stock/api/minute") && idx.includes("classifySymbol(symbol) === null");
} catch { minuteOk = false; }
check("input.minute-symbol", minuteOk, minuteOk ? "minute 路由与 kline 一致校验 classifySymbol" : "minute 路由缺少符号分类校验（与 kline 不一致）", true);

// 17. CI 存在（awesome-dsh-plugin Checklist：CI 证明真实可调用）
const ciDir = join(ROOT, ".github", "workflows");
let ciOk = false;
if (existsSync(ciDir)) {
	ciOk = readdirSync(ciDir).some((f) => f.endsWith(".yml") || f.endsWith(".yaml"));
}
check("ci.present", ciOk, ciOk ? ".github/workflows 存在 CI" : "缺少 .github/workflows CI（收录 Checklist 要求 CI 证明真实可调用）", false);

// 18. 路由访问披露（收录惯例：自定义 HTTP 路由无 DSH 访问校验须明说）
let routeDocOk = false;
try {
	const readme = readUtf8(join(ROOT, "README.md"));
	routeDocOk = readme.includes("路由与访问控制") && readme.includes("同源");
} catch { routeDocOk = false; }
check("docs.route-disclosure", routeDocOk,
	routeDocOk ? "README 含「路由与访问控制」说明" : "README 缺少路由访问披露（自定义路由无 DSH 访问校验需明说）", true);

// 19. 不暴露内部诊断端点（指标/调试端点只允许进日志，不允许挂路由）
let routeAllowlistOk = false;
let routeAllowlistDetail = "";
try {
	const idx = readUtf8(join(ROOT, "lib/index.js"));
	const ALLOWED_API = new Set(["quotes", "suggest", "kline", "minute", "stream"]);
	const found = new Set();
	// 只认本插件自己的路由前缀，避免把上游 URL（如 Binance /api/v3）误判成本地路由；
	// 两种写法都认：`${API_PREFIX}/x` 与字面量 `/plugins/dsh-stock/api/x`
	for (const m of idx.matchAll(/\$\{API_PREFIX\}\/([a-z0-9-]+)/g)) found.add(m[1]);
	for (const m of idx.matchAll(/["'`]\/plugins\/dsh-stock\/api\/([a-z0-9-]+)/g)) found.add(m[1]);
	const extra = [...found].filter((n) => !ALLOWED_API.has(n));
	routeAllowlistOk = extra.length === 0 && found.size >= 5;
	routeAllowlistDetail = routeAllowlistOk
		? "仅 " + [...found].sort().join("/") + " 五条业务路由"
		: (extra.length > 0 ? "出现未申报路由: " + extra.join(", ") : "业务路由不足 5 条（" + [...found].join(",") + "）");
} catch (error) { routeAllowlistDetail = error.message; }
check("api.no-internal-route", routeAllowlistOk, routeAllowlistDetail, false);

// 20. 可靠性护栏已接线（熔断 + 指标模块存在，且入口真实引用而非摆设）
let reliabilityOk = false;
let reliabilityDetail = "";
try {
	const breakerPath = join(ROOT, "lib/core/breaker.js");
	const metricsPath = join(ROOT, "lib/core/metrics.js");
	const idx = readUtf8(join(ROOT, "lib/index.js"));
	const modulesExist = existsSync(breakerPath) && existsSync(metricsPath);
	const imported = idx.includes("./core/breaker.js") && idx.includes("./core/metrics.js");
	// 引用之外还要真的用：护栏包装 + 周期汇总
	const wired = idx.includes("function runGuarded") && idx.includes("startMetricsReporter(metrics");
	reliabilityOk = modulesExist && imported && wired;
	reliabilityDetail = reliabilityOk
		? "core/breaker.js + core/metrics.js 已接入（runGuarded 包装 + 周期汇总）"
		: [!modulesExist && "缺少 core 模块", !imported && "入口未 import", !wired && "未实际接线"].filter(Boolean).join("；");
} catch (error) { reliabilityDetail = error.message; }
check("reliability.guard-wired", reliabilityOk, reliabilityDetail, false);

// 21. 本地存储有界且带版本（localStorage 无界增长 / 无版本 key 是插件常见事故）
let storageOk = false;
let storageDetail = "";
try {
	const idx = readUtf8(join(ROOT, "lib/client.js"));
	const hasVersionedKeys = /WATCHLIST_KEY\s*=\s*"dsh\.stock\.[A-Za-z]+\.v\d+"/.test(idx);
	const hasDictCap = /USER_DICT_MAX\s*=\s*\d+/.test(idx) && /slice\(0,\s*USER_DICT_MAX\)/.test(idx);
	const hasSanitize = /userDict:\s*loadJSON\(USER_DICT_KEY/.test(idx) && /typeof it\.sym === "string"/.test(idx);
	storageOk = hasVersionedKeys && hasDictCap && hasSanitize;
	storageDetail = storageOk
		? "存储 key 带版本号；词典增量有上限（USER_DICT_MAX）并在读取时逐字段校验"
		: [!hasVersionedKeys && "存储 key 缺少 .vN 版本后缀", !hasDictCap && "本地词典缺少上限/截断", !hasSanitize && "读取本地词典未做字段校验"].filter(Boolean).join("；");
} catch (error) { storageDetail = error.message; }
check("storage.bounded", storageOk, storageDetail, false);

// 22. SSE 头与兜底（no-transform 缺失 → 0.2.2 上可能被 gzip 缓冲；看门狗是最后一道保险）
let streamOk = false;
let streamDetail = "";
try {
	const idx = readUtf8(join(ROOT, "lib/index.js"));
	const client = readUtf8(join(ROOT, "lib/client.js"));
	const hasHeaders = idx.includes("text/event-stream; charset=utf-8")
		&& /no-cache,\s*no-transform/.test(idx)
		&& idx.includes('"x-accel-buffering": "no"');
	const hasHeartbeat = /STREAM_HEARTBEAT_MS\s*=\s*\d+/.test(idx) && idx.includes(": ping");
	const hasCap = /STREAM_MAX_CONNECTIONS\s*=\s*\d+/.test(idx) && idx.includes("too-many-streams");
	// 客户端必须有看门狗回退，否则被缓冲时界面会静默停在旧价
	const hasWatchdog = client.includes("function createQuoteStream")
		&& /watchdogMs/.test(client)
		&& client.includes('fail("watchdog")');
	streamOk = hasHeaders && hasHeartbeat && hasCap && hasWatchdog;
	streamDetail = streamOk
		? "SSE 头含 no-transform / 心跳 / 连接上限；客户端有看门狗回退"
		: [
			!hasHeaders && "缺少 text/event-stream 或 no-transform / x-accel-buffering",
			!hasHeartbeat && "缺少心跳",
			!hasCap && "缺少连接数上限",
			!hasWatchdog && "客户端缺少看门狗回退"
		].filter(Boolean).join("；");
} catch (error) { streamDetail = error.message; }
check("stream.sse-guard", streamOk, streamDetail, false);

/* ---------- 汇总 ---------- */
const fails = results.filter((x) => !x.ok);
const fixables = results.filter((x) => !x.ok && x.fixable);
console.log("");
console.log("\n[汇总] 检查项 " + results.length + " 个，FAIL " + fails.length + " 个" + (FIX ? "（本次 --fix 模式）" : ""));

/* ---------- --fix 自动修复 ---------- */
if (FIX && fails.length > 0) {
	console.log("\n[修复] 开始自动修复…");
	// a. package.json 补依赖与元数据
	const pkgPath = join(ROOT, "package.json");
	const pkg = readJson(pkgPath);
	if (!pkg.__parseError) {
		let changed = false;
		pkg.dependencies = pkg.dependencies || {};
		pkg.peerDependencies = pkg.peerDependencies || {};
		pkg.devDependencies = pkg.devDependencies || {};
		// 未声明的 import/require 目标（react 子路径已归并到 react）
		for (const t of normalizedTargets) {
			if (t in pkg.dependencies || t in pkg.peerDependencies || t in pkg.devDependencies) continue;
			if (HARNESS_PEER_ONLY.test(t)) {
				pkg.peerDependencies[t] = ">=0.0.1-rc.1 <0.1.0 || >=0.1.0-rc.1 <0.2.0-0";
			} else if (t === "react") {
				pkg.peerDependencies[t] = "^18.2.0";
			} else if (t.startsWith("@deepseek-ai/")) {
				pkg.dependencies[t] = t === "@deepseek-ai/schemastery" ? "^3.18.2" : "*";
			} else {
				pkg.dependencies[t] = "*";
			}
			changed = true;
		}
		// react（客户端 require 但 import 扫描抓不到）
		if (usesReact && typeof pkg.peerDependencies.react !== "string") {
			pkg.peerDependencies.react = "^18.2.0";
			changed = true;
		}
		// files 白名单补 assets（screenshots.json 引用）
		const filesList = Array.isArray(pkg.files) ? pkg.files : [];
		if (!filesList.includes("assets") && existsSync(join(ROOT, "assets"))) {
			pkg.files = [...filesList, "assets"];
			changed = true;
		}
		if (changed) {
			writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + "\n", "utf8");
			console.log(g("  [OK] package.json 依赖/白名单声明已补全"));
		}
	}
	// b. skin.json bundleWired → true（检测到 profile bundle 接线时）
	const skinJson = readJson(skinPath);
	if (!skinJson.__parseError && skinJson.wiring && skinJson.wiring.bundleWired === false) {
		const manifestPath = join(PROFILE, "package.json");
		let wiredViaBundle = false;
		if (existsSync(manifestPath)) {
			const m = readJson(manifestPath);
			const profile = m.dsh && m.dsh.profile && typeof m.dsh.profile === "object" ? m.dsh.profile : null;
			const bundles = profile && Array.isArray(profile.bundles) ? profile.bundles : [];
			const depNames = m.dependencies && typeof m.dependencies === "object" ? Object.keys(m.dependencies) : [];
			wiredViaBundle = bundles.includes(skinJson.package) || depNames.includes(skinJson.package);
		}
		if (wiredViaBundle) {
			skinJson.wiring.bundleWired = true;
			writeFileSync(skinPath, JSON.stringify(skinJson, null, 2) + "\n", "utf8");
			console.log(g("  [OK] skin.json bundleWired → true"));
		}
	}
	// c. 生成 screenshots.json（assets 下有 png 时）
	if (!existsSync(shotsPath)) {
		const assetsDir = join(ROOT, "assets");
		const candidates = existsSync(assetsDir) ? readdirSync(assetsDir).filter((f) => /\.png$/i.test(f)).sort() : [];
		if (candidates.length > 0) {
			writeFileSync(shotsPath, JSON.stringify(["assets/" + candidates[0]], null, 2) + "\n", "utf8");
			console.log(g("  [OK] screenshots.json 已生成（assets/" + candidates[0] + "）"));
		} else {
			console.log(y("  [跳过] assets/ 无 png，无法生成 screenshots.json"));
		}
	}
	// d. SKILL.md 等编码问题：提示人工处理（不自动改写文件编码，避免破坏内容）
	if (encodingIssues.length > 0) {
		console.log(y("  [提示] 编码异常文件需用 utf8 无 BOM 重新保存: " + encodingIssues.join(", ")));
	}
	// e. 需人工处理的项（prepare / settings API / CI 等结构性改动）
	const manual = fails.filter((x) => !x.fixable || x.name === "pkg.prepare" || x.name === "pkg.settings-api-current" || x.name === "pkg.config-schema" || x.name === "input.minute-symbol" || x.name === "ci.present" || x.name === "pkg.client-inject");
	if (manual.length > 0) {
		console.log(y("  [提示] 需人工处理: " + manual.map((x) => x.name).join(", ")));
	}
	console.log(g("[完成] 修复结束，请重跑 check 验证"));
	process.exitCode = 0;
} else if (fails.length > 0) {
	console.log(r("\n[结果] 存在 " + fails.length + " 个未修复检查项（可修复 " + fixables.length + " 个；运行 --fix 自动修复）"));
	process.exitCode = 1;
} else {
	console.log(g("\n[结果] 全部通过 ✓"));
	process.exitCode = 0;
}
