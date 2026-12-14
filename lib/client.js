// (c) 2026 Jose AI (https://www.linhut.cn)
// https://github.com/linhut/dsh-stock-terminal
// Licensed under the MIT License. See the LICENSE file for details.

// dsh-stock-terminal · 浏览器端 (client half)
// 股市行情皮肤 + 功能面板：
//   - 皮肤 chrome：顶栏（品牌 + 自选摘要芯片 + 设置齿轮）、自选跑马灯、状态栏（交易时段/指数快照/持仓盈亏）
//   - 功能面板：自选列表（增删/排序/模糊搜索联想）、持仓（数量/成本/盈亏）、设置；数据持久化到 localStorage
//   - 系统设置卡：在 DSH 设置 → 插件配置中显示行情配置入口
//   - 行情数据优先走宿主代理 /plugins/dsh-stock/api/quotes，失败则浏览器直连降级
// 加载形态与 dsh-client-ui-skin-trading 一致：window.__ModuleLoader__.load({...})。

window.__ModuleLoader__.load({
	id: "dsh-stock-terminal",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
		// 引入 React 供系统设置卡使用
		let react = require("react");
		let react_jsx_runtime = require("react/jsx-runtime");
		//#region \0dsh-css:src/client/stock.module.css
		const css = [
			`body[data-dsh-stock]{--dsw-font-family:"PingFang SC","Hiragino Sans GB","Microsoft YaHei","WenQuanYi Micro Hei","Segoe UI",sans-serif;--ds-font-family-code:"SFMono-Regular","Menlo","Consolas","Liberation Mono",monospace;--stk-desktop:#eef1f5;--stk-panel:#fff;--stk-titlebar-bg:linear-gradient(180deg,#fff,#f2f5f8);--stk-tape-bg:#fff;--stk-statusbar-bg:#f2f5f8;--stk-text:#1b2431;--stk-dim:#6b7788;--stk-border:#d4dce5;--stk-up:#e02e3d;--stk-down:#089981;--stk-flat:#8b96a5;--stk-warn:#c08a35;--stk-brand:#e02e3d;--stk-head:#f6f8fa;--stk-hover:#eef1f5;--stk-input:#fff;--stk-row-alt:#fafbfc;color:#1b2431;box-sizing:border-box;background-color:#eef1f5;padding:66px 10px 26px}`,
			`body[data-dsh-stock][data-ds-dark-theme]{--stk-desktop:#0a0e15;--stk-panel:#10151d;--stk-titlebar-bg:linear-gradient(180deg,#161d27,#10151d);--stk-tape-bg:#0e131b;--stk-statusbar-bg:#0e131b;--stk-text:#dbe2ec;--stk-dim:#7c8897;--stk-border:#222b39;--stk-up:#f23645;--stk-down:#089981;--stk-flat:#5f6b7a;--stk-warn:#d69a3a;--stk-brand:#f23645;--stk-head:#151b25;--stk-hover:#1a222e;--stk-input:#151b25;--stk-row-alt:#131a23;color:#dbe2ec;background-color:#0a0e15}`,
			`body[data-dsh-stock] [id=root]{box-sizing:border-box;background:var(--stk-panel);border:1px solid var(--stk-border);box-shadow:0 1px #fff,0 3px 12px #17202d1f}`,
			`body[data-dsh-stock][data-ds-dark-theme] [id=root]{border-color:#232c3a;box-shadow:0 1px #0a0e15,0 3px 12px #00000080}`,
			`body[data-dsh-stock] *{border-radius:3px!important}`,
			`body[data-dsh-stock] ::-webkit-scrollbar{width:10px;height:10px}body[data-dsh-stock] ::-webkit-scrollbar-track{background:0 0}body[data-dsh-stock] ::-webkit-scrollbar-thumb{background:var(--stk-border);background-clip:content-box;border:2px solid #0000;border-radius:5px}`,
			// ---- titlebar ----
			`.dsh-stk-titlebar{z-index:1000000;background:var(--stk-titlebar-bg);border-bottom:1px solid var(--stk-border);height:34px;color:var(--stk-text);font:600 13px/34px var(--dsw-font-family);user-select:none;align-items:center;gap:6px;padding:0 8px;display:flex;position:fixed;top:0;left:0;right:0}`,
			`.dsh-stk-titlebarIcon{background:var(--stk-brand);border-radius:5px;justify-content:center;align-items:center;width:20px;height:20px;display:inline-flex;box-shadow:inset 0 1px #ffffff40}.dsh-stk-titlebarIcon svg{width:14px;height:14px;display:block}`,
			`.dsh-stk-titlebarTitle{color:var(--stk-text);letter-spacing:.02em;white-space:nowrap}`,
			`.dsh-stk-titlebarChips{align-items:center;gap:14px;margin-left:auto;display:inline-flex;overflow:hidden}`,
			`.dsh-stk-chip{font:500 12px/1 var(--ds-font-family-code);font-variant-numeric:tabular-nums;white-space:nowrap;align-items:baseline;gap:5px;display:inline-flex}.dsh-stk-chipName{color:var(--stk-dim)}.dsh-stk-chipVal{color:var(--stk-text);font-weight:600}.dsh-stk-chipChg[data-trend=up]{color:var(--stk-up);font-weight:600}.dsh-stk-chipChg[data-trend=down]{color:var(--stk-down);font-weight:600}.dsh-stk-chipChg:not([data-trend]){color:var(--stk-flat)}.dsh-stk-posChip{font:500 12px/1 var(--ds-font-family-code);font-variant-numeric:tabular-nums;white-space:nowrap;align-items:center;gap:8px;margin-left:auto;padding-left:8px;border-left:1px solid var(--stk-border);display:flex;flex:0 1 auto;min-width:0;overflow:hidden}.dsh-stk-posChip .posItem{display:inline-flex;align-items:baseline;gap:3px}.dsh-stk-posChip .posItem[data-trend=up]{color:var(--stk-up)}.dsh-stk-posChip .posItem[data-trend=down]{color:var(--stk-down)}.dsh-stk-posChip .posItem:not([data-trend]){color:var(--stk-flat)}.dsh-stk-posChip .posItem .posSym{color:var(--stk-dim);font-size:11px}.dsh-stk-posChip[data-trend=up]{color:var(--stk-up)}.dsh-stk-posChip[data-trend=down]{color:var(--stk-down)}.dsh-stk-posChip:not([data-trend]){color:var(--stk-flat)}`,
			`.dsh-stk-titlebarBtn{text-align:center;width:26px;color:var(--stk-dim);border-radius:4px;border:0;background:0 0;cursor:pointer;font-size:14px;display:inline-flex;align-items:center;justify-content:center;height:26px;padding:0}.dsh-stk-titlebarBtn:hover{background:var(--stk-hover);color:var(--stk-text)}`,
			// ---- tape ----
			`.dsh-stk-tape{z-index:999999;background:var(--stk-tape-bg);border-bottom:1px solid var(--stk-border);user-select:none;height:30px;position:fixed;top:34px;left:0;right:0;overflow:hidden}`,
			`.dsh-stk-tapeTrack{white-space:nowrap;will-change:transform;align-items:center;height:100%;animation:60s linear infinite dsh-stk-tapeMove;display:inline-flex}`,
			`.dsh-stk-tape:hover .dsh-stk-tapeTrack{animation-play-state:paused}`,
			`.dsh-stk-tapeItem{border-right:1px solid var(--stk-border);height:100%;font:500 12px/30px var(--ds-font-family-code);font-variant-numeric:tabular-nums;align-items:baseline;gap:6px;padding:0 16px;display:inline-flex;cursor:pointer}.dsh-stk-tapeItem:hover{background:var(--stk-hover)}`,
			`.dsh-stk-tapeName{color:var(--stk-dim);white-space:nowrap}.dsh-stk-tapePrice{color:var(--stk-text);font-weight:600}`,
			`.dsh-stk-tapeChg[data-trend=up]{color:var(--stk-up);font-weight:600}.dsh-stk-tapeChg[data-trend=down]{color:var(--stk-down);font-weight:600}.dsh-stk-tapeChg:not([data-trend]){color:var(--stk-flat)}`,
			`@keyframes dsh-stk-tapeMove{0%{transform:translate(0)}to{transform:translate(-50%)}}`,
			// ---- statusbar ----
			`.dsh-stk-statusbar{z-index:1000000;background:var(--stk-statusbar-bg);border-top:1px solid var(--stk-border);height:26px;color:var(--stk-dim);font:500 12px/26px var(--ds-font-family-code);font-variant-numeric:tabular-nums;user-select:none;white-space:nowrap;align-items:center;gap:14px;padding:0 10px;display:flex;position:fixed;bottom:0;left:0;right:0;overflow:hidden}`,
			`.dsh-stk-statusbarGroup{align-items:center;gap:12px;display:inline-flex}.dsh-stk-statusbarSpacer{flex:1}`,
			`.dsh-stk-statusbarCell{color:var(--stk-dim);align-items:baseline;gap:4px;display:inline-flex}.dsh-stk-statusbarCell[data-phase=trading]{color:var(--stk-up)}.dsh-stk-statusbarCell[data-phase=lunch],.dsh-stk-statusbarCell[data-phase=pre]{color:var(--stk-warn)}.dsh-stk-statusbarCell[data-trend=up]{color:var(--stk-up)}.dsh-stk-statusbarCell[data-trend=down]{color:var(--stk-down)}`,
			`.dsh-stk-statusbarLabel{color:var(--stk-brand);font-weight:600}`,
			`.dsh-stk-statusbarBtn{cursor:pointer;border:1px solid var(--stk-border);color:var(--stk-text);background:var(--stk-hover);font:500 12px/20px var(--ds-font-family-code);padding:0 10px;border-radius:4px;user-select:none}.dsh-stk-statusbarBtn:hover{color:var(--stk-brand);border-color:var(--stk-brand)}`,
			// ---- panel (bigger, resizable) ----
			`.dsh-stk-panel{z-index:1000002;position:fixed;right:12px;bottom:38px;width:min(600px,calc(100vw - 24px));height:75vh;max-height:calc(100vh - 150px);min-width:400px;min-height:260px;overflow:hidden;display:flex;flex-direction:column;background:var(--stk-panel);border:1px solid var(--stk-border);box-shadow:0 8px 30px #17202d33;color:var(--stk-text);font:400 13px/1.5 var(--dsw-font-family)}`,
			`.dsh-stk-panel[hidden]{display:none}`,
				`.dsh-stk-dragbar{flex:none;height:5px;cursor:ns-resize;background:var(--stk-border);user-select:none;position:relative}.dsh-stk-dragbar:after{content:'';position:absolute;left:50%;top:1px;width:30px;height:3px;border-radius:2px;background:var(--stk-dim);transform:translateX(-50%);opacity:.5}.dsh-stk-dragbar:hover:after{opacity:1}.dsh-stk-dragbar[data-dragging]{background:var(--stk-brand)}.dsh-stk-dragbar[data-dragging]:after{background:#fff;opacity:1}`,
			`.dsh-stk-panelHead{flex:none;background:var(--stk-head);border-bottom:1px solid var(--stk-border);align-items:center;gap:8px;padding:6px 8px;display:flex;user-select:none}`,
			`.dsh-stk-panelTitle{font-weight:600;font-size:13px;color:var(--stk-text)}`,
			`.dsh-stk-tabs{flex-direction:row;align-items:center;gap:4px;margin-left:auto;display:flex}`,
			`.dsh-stk-tab{border:1px solid transparent;background:0 0;color:var(--stk-dim);font:500 12px/1 var(--dsw-font-family);cursor:pointer;padding:4px 10px;border-radius:4px}.dsh-stk-tab:hover{color:var(--stk-text);background:var(--stk-hover)}.dsh-stk-tab[aria-selected=true]{color:var(--stk-brand);border-color:var(--stk-brand);background:var(--stk-hover)}`,
			`.dsh-stk-panelClose{cursor:pointer;border:0;background:0 0;color:var(--stk-dim);font-size:15px;padding:2px 6px}.dsh-stk-panelClose:hover{color:var(--stk-up)}`,
			`.dsh-stk-panelBody{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain}`,
			`.dsh-stk-section{padding:10px}.dsh-stk-section[hidden]{display:none}`,
			// ---- panel bits ----
			`.dsh-stk-addrow{position:relative;display:flex;gap:6px;margin-bottom:8px}.dsh-stk-addinput{flex:1;min-width:0;border:1px solid var(--stk-border);background:var(--stk-input);color:var(--stk-text);font:400 13px var(--dsw-font-family);padding:5px 8px}.dsh-stk-addinput:focus{outline:none;border-color:var(--stk-brand)}`,
			`.dsh-stk-btn{border:1px solid var(--stk-border);background:var(--stk-hover);color:var(--stk-text);font:500 12px var(--dsw-font-family);cursor:pointer;padding:5px 12px;white-space:nowrap}.dsh-stk-btn:hover{border-color:var(--stk-brand);color:var(--stk-brand)}.dsh-stk-btn[data-armed]{border-color:var(--stk-up);color:var(--stk-up);font-weight:600}`,
			`.dsh-stk-btnPrimary{border:1px solid var(--stk-brand);background:var(--stk-brand);color:#fff}.dsh-stk-btnPrimary:hover{border-color:var(--stk-up);color:#fff;opacity:.9}`,
			`.dsh-stk-btnDanger{border:1px solid transparent;background:0 0;color:var(--stk-dim);cursor:pointer;font:500 12px var(--dsw-font-family);padding:3px 6px}.dsh-stk-btnDanger:hover{color:var(--stk-up)}`,
			`.dsh-stk-hint{color:var(--stk-dim);margin:8px 0 0;font-size:11px;line-height:1.6}`,
			`.dsh-stk-empty{color:var(--stk-dim);margin:12px 0;font-size:12px;text-align:center}`,
			// autocomplete dropdown
			`.dsh-stk-autocomplete{position:absolute;left:0;right:0;top:100%;z-index:1000004;background:var(--stk-panel);border:1px solid var(--stk-border);box-shadow:0 4px 12px #17202d33;max-height:300px;overflow-y:auto;display:none}.dsh-stk-autocomplete.open{display:block}`,
			`.dsh-stk-acItem{padding:6px 8px;cursor:pointer;display:flex;gap:6px;align-items:center;font-size:12px}.dsh-stk-acItem:hover,.dsh-stk-acItem[aria-selected=true]{background:var(--stk-hover)}.dsh-stk-acItem .acSym{color:var(--stk-dim);font-size:11px;white-space:nowrap}.dsh-stk-acItem .acCode{color:var(--stk-text);font-weight:500;white-space:nowrap}.dsh-stk-acItem .acName{flex:1;min-width:0;white-space:nowrap;text-overflow:ellipsis;overflow:hidden}.dsh-stk-acItem .acMarket{color:var(--stk-dim);font-size:10px;padding:1px 4px;border:1px solid var(--stk-border);border-radius:3px;white-space:nowrap}`,
			// watchlist rows
			`.dsh-stk-wlList{flex-direction:column;display:flex}.dsh-stk-wlRow{align-items:center;gap:6px;padding:5px 6px;border-bottom:1px solid var(--stk-border);display:flex}.dsh-stk-wlRow:hover{background:var(--stk-hover)}`,
			`.dsh-stk-wlName{flex:1 1 auto;min-width:0;font-weight:500;white-space:nowrap;text-overflow:ellipsis;overflow:hidden}.dsh-stk-wlSym{color:var(--stk-dim);font-size:11px;white-space:nowrap}`,
			`.dsh-stk-wlPrice{font:600 13px var(--ds-font-family-code);font-variant-numeric:tabular-nums;white-space:nowrap;min-width:64px;text-align:right}`,
			`.dsh-stk-wlChg{font:600 12px var(--ds-font-family-code);font-variant-numeric:tabular-nums;white-space:nowrap;min-width:64px;text-align:right}`,
			`.dsh-stk-wlChg[data-trend=up]{color:var(--stk-up)}.dsh-stk-wlChg[data-trend=down]{color:var(--stk-down)}.dsh-stk-wlChg:not([data-trend]){color:var(--stk-flat)}`,
			`.dsh-stk-rowbtn{flex:none;width:24px;height:24px;border:1px solid var(--stk-border);background:0 0;color:var(--stk-dim);cursor:pointer;font-size:12px;padding:0}.dsh-stk-rowbtn:hover{color:var(--stk-text);border-color:var(--stk-text)}.dsh-stk-rowbtn.danger:hover{color:var(--stk-up);border-color:var(--stk-up)}`,
			// positions
			`.dsh-stk-posToolbar{display:flex;gap:8px;margin-bottom:8px;align-items:center}`,
			`.dsh-stk-posform{flex-direction:column;gap:6px;border:1px dashed var(--stk-border);padding:8px;margin-bottom:8px;display:flex}.dsh-stk-posform[hidden]{display:none}`,
			`.dsh-stk-formrow{display:flex;gap:6px;align-items:center;position:relative}.dsh-stk-formrow label{color:var(--stk-dim);font-size:12px;flex:none;width:44px}.dsh-stk-formrow input{flex:1;min-width:0;border:1px solid var(--stk-border);background:var(--stk-input);color:var(--stk-text);font:400 13px var(--dsw-font-family);padding:4px 6px;font-variant-numeric:tabular-nums}`,
			`.dsh-stk-posTable{width:100%;border-collapse:collapse;font:400 12px/1.5 var(--dsw-font-family);font-variant-numeric:tabular-nums}.dsh-stk-posTable th{color:var(--stk-dim);font-weight:500;text-align:right;padding:4px 6px;border-bottom:1px solid var(--stk-border);white-space:nowrap}.dsh-stk-posTable th:first-child{text-align:left}.dsh-stk-posTable td{padding:4px 6px;border-bottom:1px solid var(--stk-border);text-align:right;white-space:nowrap}.dsh-stk-posTable td:first-child{text-align:left}.dsh-stk-posTable tr:nth-child(even){background:var(--stk-row-alt)}`,
			`.dsh-stk-posName{font-weight:500}.dsh-stk-posSym{color:var(--stk-dim);font-size:11px}`,
			`.dsh-stk-trend[data-trend=up]{color:var(--stk-up)}.dsh-stk-trend[data-trend=down]{color:var(--stk-down)}.dsh-stk-trend:not([data-trend]){color:var(--stk-flat)}`,
			`.dsh-stk-posSummary{margin-top:8px;padding-top:6px;border-top:1px solid var(--stk-border);display:flex;gap:14px;flex-wrap:wrap;color:var(--stk-text);font-weight:500}`,
			`.dsh-stk-posSummary .dsh-stk-dim{color:var(--stk-dim);font-weight:400}`,
			// settings
			`.dsh-stk-setrow{display:flex;align-items:center;gap:10px;margin-bottom:10px}.dsh-stk-setrow label{color:var(--stk-text);font-size:13px}.dsh-stk-setrow select{border:1px solid var(--stk-border);background:var(--stk-input);color:var(--stk-text);font:400 13px var(--dsw-font-family);padding:4px 6px}`,
			`.dsh-stk-note{color:var(--stk-dim);margin:10px 0;font-size:11px;line-height:1.7;border:1px solid var(--stk-border);padding:8px;background:var(--stk-hover)}`,
			`.dsh-stk-danger-row{display:flex;gap:8px;margin-top:12px;flex-wrap:wrap}`,
		// stock popup (K线弹窗)
			// 盯盘提醒（alert）
			`.dsh-stk-statusbarAlert{align-items:center;gap:4px;display:inline-flex;color:var(--stk-dim);cursor:default}.dsh-stk-statusbarAlert[data-active=1]{color:var(--stk-brand);font-weight:600}`,
			`.dsh-stk-alertCell{font-size:12px;white-space:nowrap;text-align:center!important}.dsh-stk-alertCell:first-child{text-align:left}`,
			`.dsh-stk-alertBadge{display:inline-flex;align-items:center;gap:4px;cursor:pointer;font:500 11px/1 var(--ds-font-family-code);font-variant-numeric:tabular-nums;padding:3px 6px;border-radius:3px;border:1px solid var(--stk-border);color:var(--stk-dim);background:var(--stk-hover);white-space:nowrap}.dsh-stk-alertBadge:hover{border-color:var(--stk-brand);color:var(--stk-text)}`,
			`.dsh-stk-alertBadge[data-state=armed]{color:var(--stk-brand);border-color:var(--stk-brand)}`,
			`.dsh-stk-alertBadge[data-state=fired]{color:var(--stk-warn);border-color:var(--stk-warn)}`,
			`.dsh-stk-alertModal{z-index:1000006}`,
			`.dsh-stk-alertCard{width:min(400px,calc(100vw - 48px));max-width:400px;height:auto;display:flex;flex-direction:column;background:var(--stk-panel);border:1px solid var(--stk-border);box-shadow:0 12px 40px #17202d55;color:var(--stk-text);font:400 13px/1.5 var(--dsw-font-family)}`,
			`.dsh-stk-alertBody{flex:1;min-height:0;padding:14px 12px;display:flex;flex-direction:column;gap:8px;overflow-y:auto}`,
			`.dsh-stk-alertBody .dsh-stk-formrow label{width:58px;flex:none}`,
			`.dsh-stk-alertHint{color:var(--stk-dim);font-size:11px;line-height:1.6;margin-top:2px}`,
			`.dsh-stk-alertFoot{flex:none;display:flex;gap:8px;padding:10px 12px;border-top:1px solid var(--stk-border);justify-content:flex-end}`,
		`.dsh-stk-modal{z-index:1000005;position:fixed;inset:0;background:#17202d99;display:flex;align-items:center;justify-content:center;padding:24px}`,
		`.dsh-stk-modalCard{width:min(820px,calc(100vw - 48px));height:min(520px,calc(100vh - 96px));display:flex;flex-direction:column;background:var(--stk-panel);border:1px solid var(--stk-border);box-shadow:0 12px 40px #17202d55;color:var(--stk-text);font:400 13px/1.5 var(--dsw-font-family);position:relative}.dsh-stk-modalCard[data-size]{width:auto;height:auto;min-width:360px;min-height:240px}`,
		`.dsh-stk-modalHead{flex:none;display:flex;align-items:baseline;gap:10px;padding:10px 12px;border-bottom:1px solid var(--stk-border);user-select:none;flex-wrap:wrap}`,
		`.dsh-stk-modalName{font-weight:600;font-size:15px;white-space:nowrap}`,
		`.dsh-stk-modalSym{color:var(--stk-dim);font:500 11px var(--ds-font-family-code);white-space:nowrap}`,
		`.dsh-stk-modalQuote{margin-left:auto;display:inline-flex;align-items:baseline;gap:8px;font:600 13px var(--ds-font-family-code);font-variant-numeric:tabular-nums;white-space:nowrap}
		.dsh-stk-modalPeriods{display:inline-flex;gap:2px;margin-left:4px;font:500 12px/1 var(--dsw-font-family)}
		.dsh-stk-modalPeriods button{padding:2px 8px;border:1px solid transparent;border-radius:4px;background:transparent;color:var(--stk-dim);cursor:pointer;font:inherit;white-space:nowrap}
		.dsh-stk-modalPeriods button:hover{color:var(--stk-text);background:var(--stk-hover)}
		.dsh-stk-modalPeriods button[data-active]{color:var(--stk-brand);border-color:var(--stk-brand);background:var(--stk-hover)}`,
		`.dsh-stk-modalQuote [data-trend=up]{color:var(--stk-up)}.dsh-stk-modalQuote [data-trend=down]{color:var(--stk-down)}.dsh-stk-modalQuote [data-trend=flat],.dsh-stk-modalQuote [data-trend=""]{color:var(--stk-flat)}`,
		`.dsh-stk-modalClose{flex:none;cursor:pointer;border:0;background:0 0;color:var(--stk-dim);font-size:16px;line-height:1;padding:2px 6px}.dsh-stk-modalClose:hover{color:var(--stk-up)}`,
		`.dsh-stk-modalBody{flex:1;min-height:0;position:relative;display:flex;flex-direction:column}`,
		`.dsh-stk-modalBody canvas{display:block;width:100%;height:100%;flex:1;min-height:160px}`,
		`.dsh-stk-modalMsg{position:absolute;inset:0;display:flex;flex-direction:column;gap:10px;align-items:center;justify-content:center;color:var(--stk-dim);font-size:13px;background:var(--stk-panel);text-align:center;padding:0 20px}`,
		`.dsh-stk-modalFoot{flex:none;display:flex;gap:12px;padding:6px 12px;border-top:1px solid var(--stk-border);font:500 11px/1 var(--ds-font-family-code);font-variant-numeric:tabular-nums;align-items:center;flex-wrap:wrap}.dsh-stk-modalResize{position:absolute;right:0;bottom:0;width:16px;height:16px;cursor:nwse-resize;background:linear-gradient(135deg,transparent 50%,var(--stk-dim) 50%,var(--stk-dim) 55%,transparent 55%,transparent 70%,var(--stk-dim) 70%,var(--stk-dim) 75%,transparent 75%);user-select:none;z-index:1}.dsh-stk-modalResize:hover{opacity:.8}`,
		// toast
		`.dsh-stk-toast{z-index:1000003;position:fixed;left:50%;bottom:44px;transform:translateX(-50%);background:#2b3948;color:#fff;font:500 12px/1 var(--dsw-font-family);padding:8px 14px;border-radius:4px;box-shadow:0 4px 16px #0004;opacity:0;transition:opacity .2s;pointer-events:none}.dsh-stk-toast.show{opacity:1}`
		].join("");
		const tagId = "dsh-stock-terminal/stock.module.css";
		if (typeof document !== "undefined" && document.querySelector("style[data-plugin-css=" + JSON.stringify(tagId) + "]") === null) {
			const tag = document.createElement("style");
			tag.dataset.plugin = "dsh-stock-terminal";
			tag.dataset.pluginCss = tagId;
			tag.textContent = css;
			document.head.appendChild(tag);
		}
		//#endregion
		//#region src/client/quotes.ts
		/** 统一涨跌方向：红涨绿跌，平灰。 */
		function trendOf(q) {
			if (q.changeAbs > 0) return "up";
			if (q.changeAbs < 0) return "down";
			if (q.changePct > 0) return "up";
			if (q.changePct < 0) return "down";
			return "flat";
		}
		function timeoutSignal(ms) {
			if (typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function") return AbortSignal.timeout(ms);
			const controller = new AbortController();
			setTimeout(() => controller.abort(), ms);
			return controller.signal;
		}
		function toNumber(value) {
			if (typeof value === "number") return Number.isFinite(value) ? value : NaN;
			if (typeof value === "string") return Number.parseFloat(value);
			return NaN;
		}
		function parseTencentRow(raw) {
			const f = raw.split("~");
			if (f.length < 35) return null;
			const price = toNumber(f[3]);
			if (!Number.isFinite(price)) return null;
			return { name: f[1] !== void 0 && f[1] !== "" ? f[1] : f[2] ?? "", price, prevClose: toNumber(f[4]), change: toNumber(f[31]), changePct: toNumber(f[32]), high: toNumber(f[33]), low: toNumber(f[34]), open: toNumber(f[5]), volume: toNumber(f[6]) };
		}
		function loadTencentQuotes(symbols, timeoutMs = 8e3) {
			return new Promise((resolve) => {
				if (symbols.length === 0) { resolve(new Map()); return; }
				const globals = symbols.map((s) => `v_${s}`);
				let settled = false;
				const script = document.createElement("script");
				const finish = (out) => { if (settled) return; settled = true; clearTimeout(timer); script.remove(); for (const g of globals) try { delete window[g]; } catch {} resolve(out); };
				const timer = window.setTimeout(() => finish(new Map()), timeoutMs);
				script.onload = () => {
					const out = new Map();
					for (const s of symbols) { const raw = window[`v_${s}`]; if (typeof raw !== "string") continue; const row = parseTencentRow(raw); if (row !== null) out.set(s, row); }
					finish(out);
				};
				script.onerror = () => finish(new Map());
				script.src = `https://qt.gtimg.cn/q=${symbols.join(",")}&_t=${Date.now()}`;
				document.head.append(script);
			});
		}
		const BINANCE_ENDPOINTS = ["https://api.binance.com/api/v3/ticker/24hr", "https://data-api.binance.vision/api/v3/ticker/24hr"];
		const BITGET_TICKER_ENDPOINT = "https://api.bitget.com/api/v3/market/tickers";
		const CRYPTO_NAMES = { BTCUSDT: "比特币", ETHUSDT: "以太坊", BNBUSDT: "BNB", SOLUSDT: "Solana", XRPUSDT: "瑞波币", DOGEUSDT: "狗狗币", ADAUSDT: "Cardano", AVAXUSDT: "Avalanche", LINKUSDT: "Chainlink", LTCUSDT: "莱特币", DOTUSDT: "Polkadot", TRXUSDT: "波场", SHIBUSDT: "SHIB", TONUSDT: "TON", BCHUSDT: "BCH", UNIUSDT: "Uniswap", ATOMUSDT: "Cosmos", NEARUSDT: "NEAR", APTUSDT: "Aptos", ARBUSDT: "Arbitrum", OPUSDT: "Optimism", FILUSDT: "Filecoin", SUIUSDT: "SUI", PEPEUSDT: "PEPE" };
		async function fetchBinanceQuotes(symbols, timeoutMs = 8e3) {
			const out = new Map();
			if (symbols.length === 0) return out;
			for (const endpoint of BINANCE_ENDPOINTS) {
				try {
					const response = await fetch(`${endpoint}?symbols=${encodeURIComponent(JSON.stringify(symbols))}`, { signal: timeoutSignal(timeoutMs) });
					if (!response.ok) continue;
					const rows = await response.json();
					for (const row of rows) {
						const symbol = String(row.symbol ?? ""); const price = toNumber(row.lastPrice);
						if (symbol === "" || !Number.isFinite(price)) continue;
						out.set(symbol, { symbol, name: CRYPTO_NAMES[symbol] ?? symbol, price, changeAbs: toNumber(row.priceChange), changePct: toNumber(row.priceChangePercent), high: toNumber(row.highPrice), low: toNumber(row.lowPrice), open: toNumber(row.openPrice), volume: toNumber(row.volume), source: "binance" });
					}
					if (out.size > 0) return out;
				} catch {}
			}
			return out;
		}
		/** Bitget 现货 ticker 兜底（浏览器直连）：v3 tickers 不支持逗号多符号，逐个并发拉。 */
		async function fetchBitgetQuotes(symbols, timeoutMs = 8e3) {
			const out = new Map();
			if (symbols.length === 0) return out;
			await Promise.all(symbols.map(async (symbol) => {
				try {
					const response = await fetch(`${BITGET_TICKER_ENDPOINT}?category=SPOT&symbol=${encodeURIComponent(symbol)}`, { signal: timeoutSignal(timeoutMs) });
					if (!response.ok) return;
					const payload = await response.json();
					const row = Array.isArray(payload?.data) ? payload.data[0] : null;
					if (payload?.code !== "00000" || row === null) return;
					const price = toNumber(row.lastPrice);
					if (!Number.isFinite(price)) return;
					const open = toNumber(row.openPrice24h);
					const changePct = toNumber(row.price24hPcnt);
					out.set(symbol, { symbol, name: CRYPTO_NAMES[symbol] ?? symbol, price, changeAbs: Number.isFinite(open) ? price - open : NaN, changePct: Number.isFinite(changePct) ? changePct * 100 : NaN, high: toNumber(row.highPrice24h), low: toNumber(row.lowPrice24h), open, volume: toNumber(row.volume24h), source: "bitget" });
				} catch {}
			}));
			return out;
		}
		/** 聚合加密行情：Binance 优先，缺失符号用 Bitget 补齐；Bitget 失败保留 Binance 结果。 */
		async function fetchCryptoQuotes(symbols, timeoutMs = 8e3) {
			const out = await fetchBinanceQuotes(symbols, timeoutMs);
			const missing = symbols.filter((symbol) => !out.has(symbol));
			if (missing.length === 0) return out;
			const fallback = await fetchBitgetQuotes(missing, timeoutMs);
			for (const [symbol, quote] of fallback) out.set(symbol, quote);
			return out;
		}
		const FRANKFURTER_ENDPOINTS = ["https://api.frankfurter.dev/v1", "https://api.frankfurter.app/v1"];
		const FX_CURRENCY_NAMES = { CNY: "人民币", USD: "美元", EUR: "欧元", JPY: "日元", GBP: "英镑", HKD: "港元", AUD: "澳元", CAD: "加元", CHF: "瑞士法郎", KRW: "韩元", SGD: "新加坡元", TWD: "新台币", THB: "泰铢", RUB: "卢布", INR: "卢比", BRL: "雷亚尔", MXN: "比索", TRY: "里拉", ZAR: "兰特", SEK: "瑞典克朗", NOK: "挪威克朗", DKK: "丹麦克朗", NZD: "新西兰元" };
		function isoDaysAgo(date, days) { return new Date(date.getTime() - days * 864e5).toISOString().slice(0, 10); }
		async function frankfurterRates(base, targets) {
			const symbols = targets.join(",");
			const date = new Date();
			for (const endpoint of FRANKFURTER_ENDPOINTS) {
				try {
					const latestResponse = await fetch(`${endpoint}/latest?base=${base}&symbols=${symbols}`, { signal: timeoutSignal(8e3) });
					if (!latestResponse.ok) continue;
					const latest = await latestResponse.json();
					if (latest.rates === void 0) continue;
					const rates = new Map();
					for (const [code, value] of Object.entries(latest.rates)) { const n = toNumber(value); if (Number.isFinite(n)) rates.set(code, n); }
					let prev = new Map();
					for (let back = 1; back <= 4 && prev.size === 0; back += 1) {
						try {
							const prevResponse = await fetch(`${endpoint}/${isoDaysAgo(date, back)}?base=${base}&symbols=${symbols}`, { signal: timeoutSignal(6e3) });
							if (!prevResponse.ok) continue;
							const prevJson = await prevResponse.json();
							prev = new Map();
							for (const [code, value] of Object.entries(prevJson.rates ?? {})) { const n = toNumber(value); if (Number.isFinite(n)) prev.set(code, n); }
						} catch {}
					}
					return { base, rates, prev };
				} catch {}
			}
			return null;
		}
		async function fetchFrankfurterQuotes(pairs, timeoutMs = 8e3) {
			const out = new Map();
			if (pairs.length === 0) return out;
			const byBase = new Map();
			for (const pair of pairs) {
				const [base, target] = pair.split("/");
				if (base === void 0 || target === void 0 || base === target) continue;
				const list = byBase.get(base) ?? []; list.push(target); byBase.set(base, list);
			}
			const results = await Promise.all([...byBase.entries()].map(([base, targets]) => frankfurterRates(base, targets)));
			for (const result of results) {
				if (result === null) continue;
				for (const [target, rate] of result.rates) {
					const symbol = `${result.base}/${target}`;
					const prevRate = result.prev.get(target);
					const changeAbs = Number.isFinite(prevRate) && prevRate !== 0 ? rate - prevRate : 0;
					const changePct = Number.isFinite(prevRate) && prevRate !== 0 ? (rate - prevRate) / prevRate * 100 : 0;
					out.set(symbol, { symbol, name: `${FX_CURRENCY_NAMES[result.base] ?? result.base}/${FX_CURRENCY_NAMES[target] ?? target}`, price: rate, changeAbs, changePct, source: "frankfurter" });
				}
			}
			return out;
		}
		const STOCK_API_BASE = "/plugins/dsh-stock/api";
		async function fetchQuotes(symbols, timeoutMs = 8e3) {
			const list = symbols.filter((s) => typeof s === "string" && s.length > 0);
			if (list.length === 0) return [];
			try {
				const response = await fetch(`${STOCK_API_BASE}/quotes?symbols=${encodeURIComponent(list.join(","))}`, { signal: timeoutSignal(timeoutMs) });
				if (response.ok) { const data = await response.json(); if (data.ok === true && Array.isArray(data.quotes)) return data.quotes; }
			} catch {}
			return fetchDirectQuotes(list, timeoutMs);
		}
		/** 规范化符号：大写市场前缀（SH/SZ/HK/US）统一转小写，避免被误判为加密货币；外汇对（含 /）保持原样。 */
		function normalizeSymbol(symbol) {
			const value = String(symbol).trim();
			if (value.includes("/")) return value;
			const m = value.match(/^(SH|SZ|HK|US)([A-Za-z0-9.]+)$/);
			return m ? m[1].toLowerCase() + m[2] : value;
		}
		function classifyDirectSymbol(symbol) {
			const value = normalizeSymbol(symbol);
			if (/^(?:sh|sz|hk|us)[A-Za-z0-9.]+$/.test(value)) return "tencent";
			if (/^(?=.*[A-Z])[A-Z0-9]{4,12}$/.test(value)) return "crypto";
			if (/^[A-Z]{3}\/[A-Z]{3}$/.test(value)) return "fx";
			return null;
		}
		async function fetchDirectQuotes(symbols, timeoutMs = 8e3) {
			const tencentSymbols = [], cryptoSymbols = [], fxSymbols = [];
			for (const symbol of symbols) {
				const category = classifyDirectSymbol(symbol);
				if (category === "tencent") tencentSymbols.push(symbol);
				else if (category === "crypto") cryptoSymbols.push(symbol);
				else if (category === "fx") fxSymbols.push(symbol);
			}
			const [tencent, crypto, fx] = await Promise.all([loadTencentQuotes(tencentSymbols, timeoutMs), fetchCryptoQuotes(cryptoSymbols, timeoutMs), fetchFrankfurterQuotes(fxSymbols, timeoutMs)]);
			const quotes = [];
			for (const [symbol, row] of tencent) quotes.push({ symbol, name: row.name !== "" ? row.name : symbol, price: row.price, changeAbs: row.change, changePct: row.changePct, source: "tencent" });
	for (const quote of crypto.values()) quotes.push(quote); for (const quote of fx.values()) quotes.push(quote);
	return quotes;
	}
	//#endregion
	//#region src/client/kline.ts
	/** 宿主 /api/kline 代理拉日 K；失败抛错由弹窗降级为错误态。 */
	async function fetchKline(symbol, count = 120, period = "day", timeoutMs = 1e4) {
		const response = await fetch(`${STOCK_API_BASE}/kline?symbol=${encodeURIComponent(symbol)}&count=${count}&period=${period}`, { signal: timeoutSignal(timeoutMs) });
		if (!response.ok) throw new Error(`http-${response.status}`);
		const data = await response.json();
		if (data === null || typeof data !== "object" || data.ok !== true || !Array.isArray(data.bars) || data.bars.length === 0) {
			const reason = data && typeof data.error === "string" && data.error !== "" ? data.error : "kline-empty";
			throw new Error(reason);
		}
		return data.bars;
	}
	/** ISO 周键（YYYY-Www） */
	function isoWeekKey(dateStr) {
		const d = new Date(dateStr + "T00:00:00"); const day = (d.getDay() + 6) % 7;
		d.setDate(d.getDate() - day + 3); const first = new Date(d.getFullYear(), 0, 4);
		const w = 1 + Math.round((d - first + (first.getDay() + 6) % 7 * 864e5) / 6048e5);
		return d.getFullYear() + "-W" + String(w).padStart(2, "0");
	}
	/** 将日K聚合为周K/月K。若数据间隔已满足目标周期（服务端已返回原生数据），则跳过聚合。 */
	function aggregateToPeriod(bars, period) {
		if (!period || period === "day" || bars.length < 2) return bars;
		let gapSum = 0, gapN = 0;
		for (let i = 1; i < Math.min(bars.length, 20); i++) {
			const d0 = Date.parse(bars[i - 1].t), d1 = Date.parse(bars[i].t);
			if (Number.isFinite(d0) && Number.isFinite(d1) && d1 >= d0) { gapSum += (d1 - d0) / 864e5; gapN++; }
		}
		const avgGap = gapN > 0 ? gapSum / gapN : 1;
		const needAgg = period === "week" ? avgGap < 5 : period === "month" ? avgGap < 25 : false;
		if (!needAgg) return bars;
		const keyFn = period === "week" ? isoWeekKey : (t) => t.slice(0, 7);
		const groups = new Map();
		for (const b of bars) {
			const k = keyFn(b.t); const g = groups.get(k);
			if (!g) groups.set(k, { t: b.t, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v || 0 });
			else { if (b.h > g.h) g.h = b.h; if (b.l < g.l) g.l = b.l; g.c = b.c; g.v = (g.v || 0) + (b.v || 0); }
		}
		return [...groups.values()];
	}
	
	/** 分时画布几何（与绘制共用，供命中测试/悬浮定位）。 */
	function minuteLayout(canvas) {
		const cssW = canvas.clientWidth || 640, cssH = canvas.clientHeight || 320;
		return { padL: 8, padR: 58, padT: 10, padB: 18, cssW, cssH };
	}

	/** Canvas 绘制分时图：价格线 + 昨收基准 + 均价线 + 分时成交量 + 十字光标悬浮。 */
	function drawMinuteChart(canvas, data, hover) {
		var points = data.points, prevClose = data.prevClose;
		var n = points.length;
		if (n < 2) return;
		var L = minuteLayout(canvas);
		var cssW = L.cssW, cssH = L.cssH;
		if (cssW <= 0 || cssH <= 0) return;
		var dpr = window.devicePixelRatio || 1;
		canvas.width = Math.round(cssW * dpr); canvas.height = Math.round(cssH * dpr);
		var g = canvas.getContext("2d"); if (g === null) return;
		g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, cssW, cssH);
		var style = getComputedStyle(document.body);
		var cUp = style.getPropertyValue("--stk-up").trim() || "#e02e3d";
		var cDown = style.getPropertyValue("--stk-down").trim() || "#089981";
		var cDim = style.getPropertyValue("--stk-dim").trim() || "#6b7788";
		var cBorder = style.getPropertyValue("--stk-border").trim() || "#d4dce5";
		var cPanel = style.getPropertyValue("--stk-panel").trim() || "#fff";
		var cAvg = style.getPropertyValue("--stk-avg").trim() || "#d9a13b";
		var codeFont = style.getPropertyValue("--ds-font-family-code").trim() || "monospace";
		var padL = L.padL, padR = L.padR, padT = L.padT, padB = L.padB;
		var volH = Math.min(48, Math.max(24, cssH * 0.14)), volGap = 12;
		var priceH = cssH - padT - padB - volH - volGap;
		var plotW = cssW - padL - padR;
		if (priceH <= 10 || plotW <= 10) return;
		// 腾讯分时第 3/4 列为累计值，单分钟成交量 = 累计量差分
		var vols = new Array(n);
		var avgOk = true;
		for (var i = 0; i < n; i++) { var v0 = points[i].v; vols[i] = i > 0 ? Math.max(0, v0 - points[i - 1].v) : Math.max(0, v0); if (!(points[i].v > 0) || !Number.isFinite(points[i].a)) avgOk = false; }
		var hi = -Infinity, lo = Infinity, maxVol = 0;
		for (var i = 0; i < n; i++) { var p = points[i].p; if (p > hi) hi = p; if (p < lo) lo = p; var dv = vols[i]; if (dv > maxVol) maxVol = dv; }
		if (!Number.isFinite(hi) || !Number.isFinite(lo) || hi === lo) { hi = hi + 1; lo = lo - 1; }
		if (Number.isFinite(prevClose) && prevClose > 0) { hi = Math.max(hi, prevClose); lo = Math.min(lo, prevClose); }
		var span = Math.max(hi - lo, 0.01);
		hi += span * 0.05; lo -= span * 0.05;
		var yPrice = function(p) { return padT + priceH * (1 - (p - lo) / (hi - lo)); };
		var step = plotW / (n - 1);
		var xPos = function(i) { return padL + step * i; };
		var volTop = padT + priceH + volGap, volBase = volTop + volH;
		g.font = "10px " + codeFont; g.textBaseline = "middle";
		for (var k = 0; k <= 4; k++) {
			var p = lo + (hi - lo) * k / 4, y = yPrice(p);
			g.strokeStyle = cBorder; g.globalAlpha = 0.45;
			g.beginPath(); g.moveTo(padL, y); g.lineTo(padL + plotW, y); g.stroke();
			g.globalAlpha = 1; g.fillStyle = cDim; g.textAlign = "left";
			g.fillText(klinePriceText(p), padL + plotW + 6, y);
		}
		if (Number.isFinite(prevClose) && prevClose > 0) {
			var y0 = yPrice(prevClose);
			g.strokeStyle = "#8b96a5"; g.globalAlpha = 0.7; g.lineWidth = 1; g.setLineDash([3, 3]);
			g.beginPath(); g.moveTo(padL, y0); g.lineTo(padL + plotW, y0); g.stroke();
			g.setLineDash([]); g.globalAlpha = 1;
			g.fillStyle = cDim; g.textAlign = "left"; g.fillText(klinePriceText(prevClose), padL + plotW + 6, y0 + 12);
		}
		// 时间轴：按数据实际点位取四等分标签（兼容 A股午休 / 港股 / 美股时段差异）
		g.textAlign = "center"; g.fillStyle = cDim; g.font = "10px " + codeFont;
		for (var t = 0; t <= 4; t++) {
			var idx = Math.round((n - 1) * t / 4);
			var tl = points[idx].t;
			g.fillText(tl.slice(0, 2) + ":" + tl.slice(2), xPos(idx), cssH - padB / 2);
		}
		// 成交量（单分钟增量）
		for (var i3 = 0; i3 < n; i3++) {
			var p2 = points[i3], up = p2.p >= prevClose;
			var h = maxVol > 0 ? vols[i3] / maxVol * volH : 0;
			g.fillStyle = up ? cUp : cDown; g.globalAlpha = 0.4;
			g.fillRect(xPos(i3) - 1, volBase - Math.max(h, 0.5), Math.max(2, step - 1), Math.max(h, 0.5));
		}
		g.globalAlpha = 1;
		g.strokeStyle = cBorder; g.globalAlpha = 0.6;
		g.beginPath(); g.moveTo(padL, volTop - volGap / 2); g.lineTo(padL + plotW, volTop - volGap / 2); g.stroke();
		g.globalAlpha = 1;
		var last = points[n - 1];
		var trendColor = last.p >= prevClose ? cUp : cDown;
		// 均价线（累计成交额/累计成交量，官方口径；与价格线同图对比强弱）
		if (avgOk) {
			g.strokeStyle = cAvg; g.globalAlpha = 0.9; g.lineWidth = 1;
			g.beginPath();
			var started = false;
			for (var ia = 0; ia < n; ia++) {
				var avg = points[ia].v > 0 && Number.isFinite(points[ia].a) ? points[ia].a / points[ia].v : NaN;
				if (!Number.isFinite(avg)) continue;
				var ya = yPrice(avg);
				if (!started) { g.moveTo(xPos(ia), ya); started = true; } else g.lineTo(xPos(ia), ya);
			}
			if (started) g.stroke();
		}
		g.beginPath(); g.moveTo(xPos(0), yPrice(points[0].p));
		for (var i4 = 1; i4 < n; i4++) g.lineTo(xPos(i4), yPrice(points[i4].p));
		g.lineTo(xPos(n - 1), volTop); g.lineTo(xPos(0), volTop); g.closePath();
		g.fillStyle = trendColor; g.globalAlpha = 0.08; g.fill();
		g.globalAlpha = 1; g.strokeStyle = trendColor; g.lineWidth = 1.5;
		g.beginPath(); g.moveTo(xPos(0), yPrice(points[0].p));
		for (var i5 = 1; i5 < n; i5++) g.lineTo(xPos(i5), yPrice(points[i5].p));
		g.stroke();
		// 悬浮十字光标 + 信息框（参考 lightweight-charts crosshair 交互）
		if (hover !== void 0 && hover >= 0 && hover < n) {
			var hp = points[hover];
			var hx = xPos(hover), hy = yPrice(hp.p);
			var hUp = hp.p >= prevClose;
			var hColor = hUp ? cUp : cDown;
			g.strokeStyle = "#8b96a5"; g.globalAlpha = 0.55; g.lineWidth = 1; g.setLineDash([4, 3]);
			g.beginPath(); g.moveTo(hx, padT); g.lineTo(hx, volBase); g.stroke();
			g.beginPath(); g.moveTo(padL, hy); g.lineTo(padL + plotW, hy); g.stroke();
			g.setLineDash([]); g.globalAlpha = 1;
			g.fillStyle = hColor; g.beginPath(); g.arc(hx, hy, 3, 0, Math.PI * 2); g.fill();
			g.fillStyle = hColor; g.globalAlpha = 0.55;
			var hv = maxVol > 0 ? vols[hover] / maxVol * volH : 0;
			g.fillRect(xPos(hover) - 1, volBase - Math.max(hv, 0.5), Math.max(2, step - 1), Math.max(hv, 0.5));
			g.globalAlpha = 1;
			var hChg = Number.isFinite(prevClose) && prevClose > 0 ? (hp.p / prevClose - 1) * 100 : NaN;
			var hAvg = hp.v > 0 && Number.isFinite(hp.a) ? hp.a / hp.v : NaN;
			var lines = [
				"时间  " + hp.t.slice(0, 2) + ":" + hp.t.slice(2),
				"价格  " + klinePriceText(hp.p) + (Number.isFinite(hChg) ? (hChg > 0 ? "  +" : "  ") + hChg.toFixed(2) + "%" : ""),
				"成交量  " + Math.round(vols[hover]),
				"均价  " + (Number.isFinite(hAvg) ? klinePriceText(hAvg) : "--")
			];
			var bw = 132, bh = 15 * lines.length + 10;
			var bx = hx + 14 + bw > padL + plotW ? hx - bw - 14 : hx + 14;
			var by = Math.max(padT, Math.min(volBase - bh, hy - bh / 2));
			g.fillStyle = cPanel; g.globalAlpha = 0.96;
			g.fillRect(bx, by, bw, bh);
			g.strokeStyle = cBorder; g.globalAlpha = 0.7; g.strokeRect(bx, by, bw, bh);
			g.globalAlpha = 1; g.fillStyle = cDim; g.textAlign = "left"; g.textBaseline = "middle"; g.font = "10px " + codeFont;
			for (var li = 0; li < lines.length; li++) g.fillText(lines[li], bx + 6, by + 7.5 + li * 15);
		}
		var lastY = yPrice(last.p);
		g.fillStyle = cPanel; g.fillRect(padL + plotW, lastY - 7, padR, 14);
		g.fillStyle = trendColor; g.textAlign = "left"; g.textBaseline = "middle";
		g.fillText(klinePriceText(last.p), padL + plotW + 6, lastY);
		var chgPct = Number.isFinite(prevClose) && prevClose > 0 ? ((last.p / prevClose - 1) * 100) : NaN;
		g.fillStyle = cPanel; g.globalAlpha = 0.92;
		g.fillRect(padL + 2, padT - 4, 150, 20);
		g.globalAlpha = 1;
		g.fillStyle = trendColor; g.textAlign = "left"; g.textBaseline = "middle";
		g.fillText(klinePriceText(last.p) + "  " + (Number.isFinite(chgPct) ? (chgPct > 0 ? "+" : "") + chgPct.toFixed(2) + "%" : "--"), padL + 8, padT + 6);
	}
function klinePriceText(p) { return p >= 1000 ? p.toFixed(0) : p.toFixed(2); }
		/** K线画布几何布局（每帧/每次交互重算，供绘制与命中测试共用）。 */
	function klineLayout(canvas, bars, view) {
		const cssW = canvas.clientWidth || 640, cssH = canvas.clientHeight || 320;
		const padL = 8, padR = 58, padT = 10, padB = 18;
		const volH = Math.min(64, Math.max(34, cssH * 0.18)), volGap = 16;
		const priceH = cssH - padT - padB - volH - volGap;
		const plotW = cssW - padL - padR;
		const count = Math.max(2, Math.min(view.count, bars.length));
		const start = Math.max(0, Math.min(bars.length - count, view.start));
		const slice = bars.slice(start, start + count);
		let hi = -Infinity, lo = Infinity, maxVol = 0;
		for (const b of slice) { if (b.h > hi) hi = b.h; if (b.l < lo) lo = b.l; if (b.v > maxVol) maxVol = b.v; }
		if (!Number.isFinite(hi) || !Number.isFinite(lo) || hi === lo) { hi = hi + 1; lo = lo - 1; }
		const rawSpan = hi - lo;
		if (!Number.isFinite(rawSpan) || rawSpan <= 0) { hi += 1; lo -= 1; } else { hi += rawSpan * 0.05; lo -= rawSpan * 0.05; }
		const step = plotW / count;
		const bodyW = Math.max(1, Math.min(12, step * 0.62));
		return {
			cssW, cssH, padL, padR, padT, padB, volH, volGap, priceH, plotW,
			start, count, slice, hi, lo, maxVol, step, bodyW,
			yPrice: (p) => padT + priceH * (1 - (p - lo) / (hi - lo)),
			xCenter: (i) => padL + step * (i + 0.5),
			volTop: padT + priceH + volGap,
			volBase: padT + priceH + volGap + volH
		};
	}
	function klineVolText(v) { if (!Number.isFinite(v)) return "--"; if (v >= 1e8) return (v / 1e8).toFixed(2) + "亿"; if (v >= 1e4) return (v / 1e4).toFixed(2) + "万"; return String(Math.round(v)); }
	/**
	 * Canvas 绘制K线：蜡烛 + MA5/MA10 + 成交量副图 + 网格/轴/十字光标。
	 * view: { start, count } 可视窗口；hover: 悬浮 bar 绝对索引（-1 不显示）。
	 * 交互范式参考 tradingview/lightweight-charts 与 klinecharts（不引入第三方依赖，原生 canvas 实现）。
	 */

	/** 获取今日分时数据（腾讯分钟接口）。 */
	async function fetchMinute(symbol, timeoutMs) {
		if (timeoutMs === void 0) timeoutMs = 1e4;
		const controller = new AbortController(); const timer = setTimeout(function() { controller.abort(); }, timeoutMs);
		try {
			const response = await fetch("/plugins/dsh-stock/api/minute?symbol=" + encodeURIComponent(symbol), { signal: controller.signal });
			if (!response.ok) throw new Error("http-" + response.status);
			const json = await response.json();
			if (!json.ok) throw new Error(json.error || "minute-fail");
			return { points: json.points, prevClose: json.prevClose, date: json.date };
		} finally { clearTimeout(timer); }
	}
	function drawKlineChart(canvas, bars, view, hover) {
		const L = klineLayout(canvas, bars, view || { start: 0, count: bars.length });
		if (L.count < 2 || L.priceH <= 10 || L.plotW <= 10) return;
		const dpr = window.devicePixelRatio || 1;
		canvas.width = Math.round(L.cssW * dpr); canvas.height = Math.round(L.cssH * dpr);
		const g = canvas.getContext("2d"); if (g === null) return;
		g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, L.cssW, L.cssH);
		const style = getComputedStyle(document.body);
		const cUp = style.getPropertyValue("--stk-up").trim() || "#e02e3d";
		const cDown = style.getPropertyValue("--stk-down").trim() || "#089981";
		const cDim = style.getPropertyValue("--stk-dim").trim() || "#6b7788";
		const cBorder = style.getPropertyValue("--stk-border").trim() || "#d4dce5";
		const cPanel = style.getPropertyValue("--stk-panel").trim() || "#fff";
		const codeFont = style.getPropertyValue("--ds-font-family-code").trim() || "monospace";
		// 网格 + 价格轴
		g.font = `10px ${codeFont}`; g.textBaseline = "middle";
		for (let k = 0; k <= 4; k += 1) {
			const p = L.lo + (L.hi - L.lo) * k / 4, y = L.yPrice(p);
			g.strokeStyle = cBorder; g.globalAlpha = 0.45;
			g.beginPath(); g.moveTo(L.padL, y); g.lineTo(L.padL + L.plotW, y); g.stroke();
			g.globalAlpha = 1; g.fillStyle = cDim; g.textAlign = "left";
			g.fillText(klinePriceText(p), L.padL + L.plotW + 6, y);
		}
		// 日期轴（可视窗口首/中/尾）
		g.textAlign = "center"; g.fillStyle = cDim;
		const mid = Math.floor(L.count / 2);
		for (const i of [0, mid, L.count - 1]) { const b = L.slice[i]; if (b) g.fillText(String(b.t).slice(0, 10), L.xCenter(i), L.cssH - L.padB / 2); }
		// 成交量副图
		for (let i = 0; i < L.count; i += 1) {
			const b = L.slice[i], up = b.c >= b.o;
			const h = L.maxVol > 0 ? b.v / L.maxVol * L.volH : 0;
			g.fillStyle = up ? cUp : cDown; g.globalAlpha = 0.5;
			g.fillRect(L.xCenter(i) - L.bodyW / 2, L.volBase - Math.max(h, 0.5), L.bodyW, Math.max(h, 0.5));
		}
		g.globalAlpha = 1;
		// 价格/成交量分隔线
		g.strokeStyle = cBorder; g.globalAlpha = 0.6;
		g.beginPath(); g.moveTo(L.padL, L.volTop - L.volGap / 2); g.lineTo(L.padL + L.plotW, L.volTop - L.volGap / 2); g.stroke();
		g.globalAlpha = 1;
		// 蜡烛（先影线后实体）
		for (let i = 0; i < L.count; i += 1) {
			const b = L.slice[i], up = b.c >= b.o, x = L.xCenter(i);
			g.strokeStyle = up ? cUp : cDown; g.lineWidth = 1;
			g.beginPath(); g.moveTo(x, L.yPrice(b.h)); g.lineTo(x, L.yPrice(b.l)); g.stroke();
			g.fillStyle = up ? cUp : cDown;
			const top = Math.min(L.yPrice(b.o), L.yPrice(b.c));
			g.fillRect(x - L.bodyW / 2, top, L.bodyW, Math.max(Math.abs(L.yPrice(b.c) - L.yPrice(b.o)), 1));
		}
		// MA5 / MA10（跨窗口边界取未显示历史计算，保证边缘均线连续）
		const maSeries = (period) => {
			const out = new Array(L.count).fill(NaN);
			for (let i = 0; i < L.count; i += 1) {
				const endIdx = L.start + i;
				if (endIdx < period - 1) continue;
				let s = 0; let valid = true;
				for (let j = endIdx - period + 1; j <= endIdx; j += 1) { const b = bars[j]; if (!b) { valid = false; break; } s += b.c; }
				if (valid) out[i] = s / period;
			}
			return out;
		};
		const drawMA = (series, color) => {
			g.strokeStyle = color; g.lineWidth = 1;
			g.beginPath(); let started = false;
			for (let i = 0; i < L.count; i += 1) {
				const v = series[i];
				if (!Number.isFinite(v)) continue;
				const x = L.xCenter(i), y = L.yPrice(v);
				if (!started) { g.moveTo(x, y); started = true; } else g.lineTo(x, y);
			}
			g.stroke();
		};
		drawMA(maSeries(5), "#c08a35"); drawMA(maSeries(10), "#4a7ede");
		// 十字光标 + OHLC 浮层
		if (hover !== void 0 && hover >= 0 && hover >= L.start && hover < L.start + L.count) {
			const i = hover - L.start, b = bars[hover], x = L.xCenter(i), y = L.yPrice(b.c);
			const dot = [3, 3];
			g.strokeStyle = cDim; g.globalAlpha = 0.75; g.lineWidth = 1; g.setLineDash(dot);
			g.beginPath(); g.moveTo(x, L.padT); g.lineTo(x, L.volBase); g.moveTo(L.padL, y); g.lineTo(L.padL + L.plotW, y); g.stroke();
			g.setLineDash([]); g.globalAlpha = 1;
			// 右侧价格标签块
			g.fillStyle = cPanel; g.fillRect(L.padL + L.plotW, y - 7, L.padR, 14);
			g.fillStyle = cDim; g.textAlign = "left"; g.textBaseline = "middle";
			g.fillText(klinePriceText(b.c), L.padL + L.plotW + 6, y);
			// 顶部 OHLC 浮层
			const up = b.c >= b.o;
			g.fillStyle = cPanel; g.globalAlpha = 0.92;
			g.fillRect(L.padL + 2, L.padT - 4, 200, 34);
			g.globalAlpha = 1;
			g.fillStyle = up ? cUp : cDown; g.textAlign = "left"; g.textBaseline = "middle";
			g.fillText(`${String(b.t).slice(0, 10)}  开${klinePriceText(b.o)} 高${klinePriceText(b.h)} 低${klinePriceText(b.l)} 收${klinePriceText(b.c)}`, L.padL + 8, L.padT + 6);
			g.fillStyle = cDim;
			g.fillText(`量${klineVolText(b.v)}   涨跌 ${b.o > 0 ? ((b.c / b.o - 1) * 100).toFixed(2) : "--"}%`, L.padL + 8, L.padT + 20);
		}
	}	//#endregion
	//#region src/client/session.ts
	function tzWeekday(timeZone, date) { return new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short" }).format(date); }
	function tzMinutes(timeZone, date) {
		const parts = new Intl.DateTimeFormat("en-US", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(date);
		return Number(parts.find((p) => p.type === "hour")?.value ?? 0) * 60 + Number(parts.find((p) => p.type === "minute")?.value ?? 0);
	}
	function isWeekday(timeZone, now) { const day = tzWeekday(timeZone, now); return day !== "Sat" && day !== "Sun"; }
	function continuousPhase(minutes, open, close, preOpen) { if (minutes >= open && minutes < close) return "trading"; if (preOpen !== void 0 && minutes >= preOpen && minutes < open) return "pre"; return "closed"; }
	function splitPhase(minutes, open, lunch, resume, close) { if (minutes >= open && minutes < lunch) return "trading"; if (minutes >= lunch && minutes < resume) return "lunch"; if (minutes >= resume && minutes < close) return "trading"; return "closed"; }
	function marketSessions(now = new Date()) {
		const aShareOpen = isWeekday("Asia/Shanghai", now), hkOpen = isWeekday("Asia/Hong_Kong", now), usOpen = isWeekday("America/New_York", now);
		return { aShare: aShareOpen ? splitPhase(tzMinutes("Asia/Shanghai", now), 570, 690, 780, 900) : "closed", hk: hkOpen ? splitPhase(tzMinutes("Asia/Hong_Kong", now), 570, 720, 780, 960) : "closed", us: usOpen ? continuousPhase(tzMinutes("America/New_York", now), 570, 960, 240) : "closed" };
	}
	function phaseLabel(phase) { switch (phase) { case "trading": return "盘中"; case "lunch": return "午休"; case "pre": return "盘前"; case "closed": return "休市"; } }
	//#endregion
	//#region src/client/storage.ts
	const WATCHLIST_KEY = "dsh.stock.watchlist.v1", POSITIONS_KEY = "dsh.stock.positions.v1", SETTINGS_KEY = "dsh.stock.settings.v1", PANEL_HEIGHT_KEY = "dsh.stock.panelHeight.v1";
	// 本地词典增量（P3）：用户加过的品种沉淀下来，联想不再完全依赖在线建议接口
	const USER_DICT_KEY = "dsh.stock.userDict.v1", USER_DICT_MAX = 200;
	function loadJSON(key, fallback) { try { const raw = localStorage.getItem(key); if (raw === null || raw === "") return fallback; const value = JSON.parse(raw); return value === void 0 || value === null ? fallback : value; } catch { return fallback; } }
	function saveJSON(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} }
	//#endregion
	//#region src/client/dict.ts — 行情符号字典（首字母 / 代码 / 名称模糊搜索）
	const SYMBOL_DICT = [
		// 指数
		{sym:"sh000001",code:"000001",name:"上证指数",initials:"szzs",mkt:"A股"},
		{sym:"sz399001",code:"399001",name:"深证成指",initials:"szcz",mkt:"A股"},
		{sym:"sz399006",code:"399006",name:"创业板指",initials:"cybz",mkt:"A股"},
		{sym:"sh000300",code:"000300",name:"沪深300",initials:"hs300",mkt:"A股"},
		{sym:"hkHSI",code:"HSI",name:"恒生指数",initials:"hszs",mkt:"港股"},
		{sym:"hkHSTECH",code:"HSTECH",name:"恒生科技",initials:"hskj",mkt:"港股"},
		{sym:"usDJI",code:"DJI",name:"道琼斯",initials:"dqs",mkt:"美股"},
		{sym:"usINX",code:"INX",name:"标普500",initials:"bp500",mkt:"美股"},
		{sym:"usIXIC",code:"IXIC",name:"纳斯达克",initials:"nsdk",mkt:"美股"},
		// A 股
		{sym:"sh600519",code:"600519",name:"贵州茅台",initials:"gzmt",mkt:"A股"},
		{sym:"sz000858",code:"000858",name:"五粮液",initials:"wly",mkt:"A股"},
		{sym:"sz300750",code:"300750",name:"宁德时代",initials:"ndsd",mkt:"A股"},
		{sym:"sz002594",code:"002594",name:"比亚迪",initials:"byd",mkt:"A股"},
		{sym:"sh601012",code:"601012",name:"隆基绿能",initials:"ljln",mkt:"A股"},
		{sym:"sh601318",code:"601318",name:"中国平安",initials:"zgpa",mkt:"A股"},
		{sym:"sh600036",code:"600036",name:"招商银行",initials:"zsyh",mkt:"A股"},
		{sym:"sh601398",code:"601398",name:"工商银行",initials:"gsyh",mkt:"A股"},
		{sym:"sh601288",code:"601288",name:"农业银行",initials:"nyyh",mkt:"A股"},
		{sym:"sh601988",code:"601988",name:"中国银行",initials:"zgyh",mkt:"A股"},
		{sym:"sh601939",code:"601939",name:"建设银行",initials:"jsyh",mkt:"A股"},
		{sym:"sh601166",code:"601166",name:"兴业银行",initials:"xyyh",mkt:"A股"},
		{sym:"sh600030",code:"600030",name:"中信证券",initials:"zxzq",mkt:"A股"},
		{sym:"sz300059",code:"300059",name:"东方财富",initials:"dfcf",mkt:"A股"},
		{sym:"sh688981",code:"688981",name:"中芯国际",initials:"zxgj",mkt:"A股"},
		{sym:"sh603259",code:"603259",name:"药明康德",initials:"ymkd",mkt:"A股"},
		{sym:"sh600276",code:"600276",name:"恒瑞医药",initials:"hryy",mkt:"A股"},
		{sym:"sz300760",code:"300760",name:"迈瑞医疗",initials:"mryl",mkt:"A股"},
		{sym:"sz300015",code:"300015",name:"爱尔眼科",initials:"aeyk",mkt:"A股"},
		{sym:"sh600436",code:"600436",name:"片仔癀",initials:"pzh",mkt:"A股"},
		{sym:"sz000538",code:"000538",name:"云南白药",initials:"ynby",mkt:"A股"},
		{sym:"sh600031",code:"600031",name:"三一重工",initials:"syzg",mkt:"A股"},
		{sym:"sz000333",code:"000333",name:"美的集团",initials:"mdjt",mkt:"A股"},
		{sym:"sz000651",code:"000651",name:"格力电器",initials:"gldq",mkt:"A股"},
		{sym:"sh600690",code:"600690",name:"海尔智家",initials:"hezj",mkt:"A股"},
		{sym:"sz000002",code:"000002",name:"万科A",initials:"wk",mkt:"A股"},
		{sym:"sh600048",code:"600048",name:"保利发展",initials:"blfz",mkt:"A股"},
		{sym:"sh601888",code:"601888",name:"中国中免",initials:"zgzm",mkt:"A股"},
		{sym:"sh601857",code:"601857",name:"中国石油",initials:"zgsy",mkt:"A股"},
		{sym:"sh600028",code:"600028",name:"中国石化",initials:"zgsh",mkt:"A股"},
		{sym:"sh601088",code:"601088",name:"中国神华",initials:"zgsh",mkt:"A股"},
		{sym:"sh601899",code:"601899",name:"紫金矿业",initials:"zjky",mkt:"A股"},
		{sym:"sh600309",code:"600309",name:"万华化学",initials:"whhx",mkt:"A股"},
		{sym:"sh603288",code:"603288",name:"海天味业",initials:"htwy",mkt:"A股"},
		{sym:"sh600887",code:"600887",name:"伊利股份",initials:"ylgf",mkt:"A股"},
		{sym:"sz000895",code:"000895",name:"双汇发展",initials:"shfz",mkt:"A股"},
		{sym:"sh600600",code:"600600",name:"青岛啤酒",initials:"qdpj",mkt:"A股"},
		{sym:"sz000568",code:"000568",name:"泸州老窖",initials:"lzlj",mkt:"A股"},
		{sym:"sh600809",code:"600809",name:"山西汾酒",initials:"sxfj",mkt:"A股"},
		{sym:"sz002304",code:"002304",name:"洋河股份",initials:"yhgf",mkt:"A股"},
		{sym:"sz000596",code:"000596",name:"古井贡酒",initials:"gjgj",mkt:"A股"},
		{sym:"sh600585",code:"600585",name:"海螺水泥",initials:"hlsn",mkt:"A股"},
		{sym:"sh600104",code:"600104",name:"上汽集团",initials:"sqjt",mkt:"A股"},
		{sym:"sz002415",code:"002415",name:"海康威视",initials:"hkws",mkt:"A股"},
		{sym:"sh600900",code:"600900",name:"长江电力",initials:"cjdl",mkt:"A股"},
		{sym:"sh601985",code:"601985",name:"中国核电",initials:"zghd",mkt:"A股"},
		{sym:"sh600050",code:"600050",name:"中国联通",initials:"zglt",mkt:"A股"},
		{sym:"sh601728",code:"601728",name:"中国电信",initials:"zgdx",mkt:"A股"},
		{sym:"sh600941",code:"600941",name:"中国移动",initials:"zgyd",mkt:"A股"},
		{sym:"sh601668",code:"601668",name:"中国建筑",initials:"zgjz",mkt:"A股"},
		{sym:"sh601390",code:"601390",name:"中国中铁",initials:"zgzt",mkt:"A股"},
		{sym:"sh601766",code:"601766",name:"中国中车",initials:"zgzc",mkt:"A股"},
		{sym:"sh601111",code:"601111",name:"中国国航",initials:"zggk",mkt:"A股"},
		{sym:"sh600029",code:"600029",name:"南方航空",initials:"nfhk",mkt:"A股"},
		{sym:"sh601006",code:"601006",name:"大秦铁路",initials:"dqtl",mkt:"A股"},
		{sym:"sh601225",code:"601225",name:"陕西煤业",initials:"sxmy",mkt:"A股"},
		{sym:"sh600547",code:"600547",name:"山东黄金",initials:"sdhj",mkt:"A股"},
		{sym:"sz002460",code:"002460",name:"赣锋锂业",initials:"gfly",mkt:"A股"},
		{sym:"sz002466",code:"002466",name:"天齐锂业",initials:"tqly",mkt:"A股"},
		// 港股
		{sym:"hk00700",code:"0700",name:"腾讯控股",initials:"txkg",mkt:"港股"},
		{sym:"hk09988",code:"9988",name:"阿里巴巴",initials:"albb",mkt:"港股"},
		{sym:"hk03690",code:"3690",name:"美团",initials:"mt",mkt:"港股"},
		{sym:"hk01810",code:"1810",name:"小米集团",initials:"xmjt",mkt:"港股"},
		{sym:"hk09618",code:"9618",name:"京东集团",initials:"jdjt",mkt:"港股"},
		{sym:"hk09999",code:"9999",name:"网易",initials:"wy",mkt:"港股"},
		{sym:"hk01024",code:"1024",name:"快手",initials:"ks",mkt:"港股"},
		{sym:"hk01211",code:"1211",name:"比亚迪股份",initials:"bydgf",mkt:"港股"},
		{sym:"hk00941",code:"0941",name:"中国移动",initials:"zgyd",mkt:"港股"},
		{sym:"hk02318",code:"2318",name:"中国平安",initials:"zgpa",mkt:"港股"},
		{sym:"hk00005",code:"0005",name:"汇丰控股",initials:"hfkg",mkt:"港股"},
		{sym:"hk00388",code:"0388",name:"香港交易所",initials:"gajys",mkt:"港股"},
		{sym:"hk01299",code:"1299",name:"友邦保险",initials:"ybbx",mkt:"港股"},
		{sym:"hk09633",code:"9633",name:"农夫山泉",initials:"nfsq",mkt:"港股"},
		{sym:"hk09961",code:"9961",name:"携程集团",initials:"xcjt",mkt:"港股"},
		{sym:"hk02015",code:"2015",name:"理想汽车",initials:"lxqc",mkt:"港股"},
		{sym:"hk09866",code:"9866",name:"蔚来",initials:"wl",mkt:"港股"},
		{sym:"hk09626",code:"9626",name:"哔哩哔哩",initials:"bldy",mkt:"港股"},
		{sym:"hk09888",code:"9888",name:"百度集团",initials:"bdjt",mkt:"港股"},
		{sym:"hk00300",code:"0300",name:"中国交建",initials:"zgjj",mkt:"港股"},
		// 美股
		{sym:"usAAPL",code:"AAPL",name:"苹果",initials:"pg",mkt:"美股"},
		{sym:"usNVDA",code:"NVDA",name:"英伟达",initials:"ywd",mkt:"美股"},
		{sym:"usTSLA",code:"TSLA",name:"特斯拉",initials:"tsl",mkt:"美股"},
		{sym:"usMSFT",code:"MSFT",name:"微软",initials:"wr",mkt:"美股"},
		{sym:"usGOOGL",code:"GOOGL",name:"谷歌",initials:"gg",mkt:"美股"},
		{sym:"usMETA",code:"META",name:"Meta",initials:"meta",mkt:"美股"},
		{sym:"usAMZN",code:"AMZN",name:"亚马逊",initials:"ymx",mkt:"美股"},
		{sym:"usAMD",code:"AMD",name:"超威半导体",initials:"cwbdt",mkt:"美股"},
		{sym:"usINTC",code:"INTC",name:"英特尔",initials:"yte",mkt:"美股"},
		{sym:"usNFLX",code:"NFLX",name:"奈飞",initials:"nf",mkt:"美股"},
		{sym:"usDIS",code:"DIS",name:"迪士尼",initials:"dsn",mkt:"美股"},
		{sym:"usKO",code:"KO",name:"可口可乐",initials:"kkkl",mkt:"美股"},
		{sym:"usPEP",code:"PEP",name:"百事",initials:"bs",mkt:"美股"},
		{sym:"usJPM",code:"JPM",name:"摩根大通",initials:"mgdt",mkt:"美股"},
		{sym:"usWMT",code:"WMT",name:"沃尔玛",initials:"wem",mkt:"美股"},
		{sym:"usHD",code:"HD",name:"家得宝",initials:"jdb",mkt:"美股"},
		{sym:"usNKE",code:"NKE",name:"耐克",initials:"nk",mkt:"美股"},
		{sym:"usSBUX",code:"SBUX",name:"星巴克",initials:"xbk",mkt:"美股"},
		{sym:"usMCD",code:"MCD",name:"麦当劳",initials:"mdl",mkt:"美股"},
		{sym:"usXOM",code:"XOM",name:"埃克森美孚",initials:"aksmf",mkt:"美股"},
		{sym:"usJNJ",code:"JNJ",name:"强生",initials:"qs",mkt:"美股"},
		{sym:"usPFE",code:"PFE",name:"辉瑞",initials:"hr",mkt:"美股"},
		{sym:"usMRK",code:"MRK",name:"默沙东",initials:"msd",mkt:"美股"},
		{sym:"usUNH",code:"UNH",name:"联合健康",initials:"lhjk",mkt:"美股"},
		{sym:"usV",code:"V",name:"Visa",initials:"visa",mkt:"美股"},
		{sym:"usMA",code:"MA",name:"万事达",initials:"wsd",mkt:"美股"},
		{sym:"usAVGO",code:"AVGO",name:"博通",initials:"bt",mkt:"美股"},
		{sym:"usORCL",code:"ORCL",name:"甲骨文",initials:"jgw",mkt:"美股"},
		{sym:"usCRM",code:"CRM",name:"赛富时",initials:"sfs",mkt:"美股"},
		{sym:"usADBE",code:"ADBE",name:"Adobe",initials:"adobe",mkt:"美股"},
		{sym:"usCSCO",code:"CSCO",name:"思科",initials:"sk",mkt:"美股"},
		{sym:"usQCOM",code:"QCOM",name:"高通",initials:"gt",mkt:"美股"},
		{sym:"usIBM",code:"IBM",name:"IBM",initials:"ibm",mkt:"美股"},
		{sym:"usUBER",code:"UBER",name:"优步",initials:"yb",mkt:"美股"},
		{sym:"usPYPL",code:"PYPL",name:"贝宝",initials:"bb",mkt:"美股"},
		{sym:"usCOIN",code:"COIN",name:"Coinbase",initials:"coinbase",mkt:"美股"},
		{sym:"usSNAP",code:"SNAP",name:"Snap",initials:"snap",mkt:"美股"},
		{sym:"usSHOP",code:"SHOP",name:"Shopify",initials:"shopify",mkt:"美股"},
		{sym:"usSPOT",code:"SPOT",name:"Spotify",initials:"spotify",mkt:"美股"},
		{sym:"usTSM",code:"TSM",name:"台积电",initials:"tjd",mkt:"美股"},
		{sym:"usBA",code:"BA",name:"波音",initials:"by",mkt:"美股"},
		{sym:"usGE",code:"GE",name:"通用电气",initials:"tydq",mkt:"美股"},
		{sym:"usMMM",code:"MMM",name:"3M",initials:"3m",mkt:"美股"},
		{sym:"usCAT",code:"CAT",name:"卡特彼勒",initials:"ktbl",mkt:"美股"},
		{sym:"usCVX",code:"CVX",name:"雪佛龙",initials:"xfl",mkt:"美股"},
		// 加密
		{sym:"BTCUSDT",code:"BTCUSDT",name:"比特币",initials:"btc",mkt:"加密"},
		{sym:"ETHUSDT",code:"ETHUSDT",name:"以太坊",initials:"eth",mkt:"加密"},
		{sym:"BNBUSDT",code:"BNBUSDT",name:"BNB",initials:"bnb",mkt:"加密"},
		{sym:"SOLUSDT",code:"SOLUSDT",name:"Solana",initials:"sol",mkt:"加密"},
		{sym:"XRPUSDT",code:"XRPUSDT",name:"瑞波币",initials:"xrp",mkt:"加密"},
		{sym:"DOGEUSDT",code:"DOGEUSDT",name:"狗狗币",initials:"doge",mkt:"加密"},
		{sym:"ADAUSDT",code:"ADAUSDT",name:"Cardano",initials:"ada",mkt:"加密"},
		{sym:"AVAXUSDT",code:"AVAXUSDT",name:"Avalanche",initials:"avax",mkt:"加密"},
		{sym:"LINKUSDT",code:"LINKUSDT",name:"Chainlink",initials:"link",mkt:"加密"},
		{sym:"LTCUSDT",code:"LTCUSDT",name:"莱特币",initials:"ltc",mkt:"加密"},
		{sym:"DOTUSDT",code:"DOTUSDT",name:"Polkadot",initials:"dot",mkt:"加密"},
		{sym:"TRXUSDT",code:"TRXUSDT",name:"波场",initials:"trx",mkt:"加密"},
		{sym:"SHIBUSDT",code:"SHIBUSDT",name:"SHIB",initials:"shib",mkt:"加密"},
		{sym:"TONUSDT",code:"TONUSDT",name:"TON",initials:"ton",mkt:"加密"},
		{sym:"SUIUSDT",code:"SUIUSDT",name:"SUI",initials:"sui",mkt:"加密"},
		{sym:"PEPEUSDT",code:"PEPEUSDT",name:"PEPE",initials:"pepe",mkt:"加密"},
		// 外汇
		{sym:"USD/CNY",code:"USD/CNY",name:"美元/人民币",initials:"usdcny",mkt:"外汇"},
		{sym:"EUR/USD",code:"EUR/USD",name:"欧元/美元",initials:"eurusd",mkt:"外汇"},
		{sym:"GBP/USD",code:"GBP/USD",name:"英镑/美元",initials:"gbpusd",mkt:"外汇"},
		{sym:"USD/JPY",code:"USD/JPY",name:"美元/日元",initials:"usdjpy",mkt:"外汇"},
		{sym:"USD/HKD",code:"USD/HKD",name:"美元/港元",initials:"usdhkd",mkt:"外汇"},
		{sym:"USD/KRW",code:"USD/KRW",name:"美元/韩元",initials:"usdkrw",mkt:"外汇"},
		{sym:"USD/SGD",code:"USD/SGD",name:"美元/新加坡元",initials:"usdsgd",mkt:"外汇"},
		{sym:"USD/AUD",code:"USD/AUD",name:"美元/澳元",initials:"usdaud",mkt:"外汇"},
		{sym:"USD/CAD",code:"USD/CAD",name:"美元/加元",initials:"usdcad",mkt:"外汇"}
	];
	/**
	 * 本地词典增量（P3）：静态 SYMBOL_DICT 只覆盖常见品种，用户加过的冷门代码
	 * （如 sh603288、hk09988 之类）下次搜索时在线接口不可用就再也搜不到。
	 * 这里把这些品种沉淀进 localStorage，联想时与静态词典合并并按"本地优先"加分。
	 * 上限 USER_DICT_MAX，按最近使用排序（重复加入会前置），避免无界增长。
	 */
	function userDictEntries() {
		return Array.isArray(state.userDict) ? state.userDict : [];
	}
	function isUserSymbol(sym) {
		const target = normalizeSymbol(String(sym));
		if (target === "") return false;
		return userDictEntries().some((item) => item.sym === target);
	}
	/** 从代码前缀推断市场标签（词库与在线接口都可能缺 mkt）。 */
	function marketOfSymbol(sym) {
		if (/^(?:sh|sz)/.test(sym)) return "A股";
		if (/^hk/.test(sym)) return "港股";
		if (/^us/.test(sym)) return "美股";
		if (sym.includes("/")) return "外汇";
		return "加密";
	}
	/** 写入/前置一条本地词典记录（同 sym 覆盖并前置）。 */
	function rememberSymbol(entry) {
		const source = entry !== null && typeof entry === "object" ? entry : {};
		const sym = normalizeSymbol(typeof source.sym === "string" ? source.sym : "");
		if (sym === "") return;
		const code = typeof source.code === "string" && source.code !== "" ? source.code : sym.replace(/^(?:sh|sz|hk|us)/, "");
		const name = typeof source.name === "string" && source.name !== "" ? source.name : sym;
		const initials = typeof source.initials === "string" && source.initials !== "" ? source.initials : (code + sym).toLowerCase();
		const mkt = typeof source.mkt === "string" && source.mkt !== "" ? source.mkt : marketOfSymbol(sym);
		const rest = userDictEntries().filter((item) => item.sym !== sym);
		state.userDict = [{ sym, code, name, initials, mkt, ts: Date.now() }].concat(rest).slice(0, USER_DICT_MAX);
		persistUserDict();
	}
	/** 只有拿到更完整的名称信息才覆盖；否则仅在首次出现时占位，避免把名字冲成裸代码。 */
	function touchSymbol(sym, entry) {
		const target = normalizeSymbol(String(sym));
		if (target === "") return;
		if (entry !== null && typeof entry === "object" && typeof entry.name === "string" && entry.name !== "") {
			rememberSymbol(Object.assign({}, entry, { sym: target }));
			return;
		}
		if (!isUserSymbol(target)) rememberSymbol({ sym: target });
	}
	/** 首字母/代码/名称模糊搜索，返回前 8 条（本地词典增量优先）。 */
	function suggestSymbols(input) {
		if (!input || input.length < 1) return [];
		const q = input.trim().toLowerCase();
		const scored = [];
		const seen = new Set();
		// 本地词典在前遍历：同 sym 命中后静态词典会被 seen 跳过，本地版本（名称可能更新）优先
		const pool = userDictEntries().map((entry) => ({ entry, local: true }))
			.concat(SYMBOL_DICT.map((entry) => ({ entry, local: false })));
		for (const item of pool) {
			const entry = item.entry;
			if (seen.has(entry.sym)) continue;
			const sym = String(entry.sym).toLowerCase(), code = String(entry.code).toLowerCase(), initials = String(entry.initials).toLowerCase(), name = String(entry.name).toLowerCase();
			let score = 0;
			if (sym === q) score = 100;
			else if (code === q) score = 95;
			else if (initials === q) score = 90;
			else if (name === q) score = 85;
			else if (sym.startsWith(q)) score = 80;
			else if (code.startsWith(q)) score = 75;
			else if (initials.startsWith(q)) score = 70;
			else if (name.startsWith(q)) score = 65;
			else if (sym.includes(q)) score = 50;
			else if (code.includes(q)) score = 45;
			else if (initials.includes(q)) score = 40;
			else if (name.includes(q)) score = 35;
			else continue;
			// 用户自己的品种略加权：同样的匹配度下排在自己加过的品种之后更符合直觉
			if (item.local) score += 6;
			seen.add(entry.sym);
			scored.push({ entry, score });
		}
		scored.sort((a, b) => b.score - a.score);
		return scored.slice(0, 8).map((s) => s.entry);
	}
	/** 调用宿主 suggest 代理（新浪股票建议 API），GBK 已由宿主解码。 */
	async function fetchSuggestions(key) {
		try {
			const response = await fetch(`${STOCK_API_BASE}/suggest?key=${encodeURIComponent(key)}`, { signal: timeoutSignal(5000) });
			if (!response.ok) return [];
			const data = await response.json();
			if (data.ok !== true || !Array.isArray(data.results)) return [];
			return data.results;
		} catch { return []; }
	}
	//#endregion
	//#region src/client/stream.ts — SSE 订阅（带看门狗）
	/**
	 * 创建行情 SSE 订阅器（/plugins/dsh-stock/api/stream）。
	 *
	 * 为什么要看门狗：0.2.2 的 web 组合默认开 gzip，SSE 若被压缩/缓冲，
	 * 表现是"连接建立成功但一个事件都收不到"——界面会静默停在旧价格上，
	 * 比不做 SSE 更糟。因此只要 watchdogMs 内没收到任何帧，就永久回退轮询，
	 * 把"是否被缓冲"从正确性问题降级成性能问题（对应验收 A4）。
	 *
	 * 依赖全部注入，方便脱离浏览器用假 EventSource 单测。
	 */
	function createQuoteStream(options) {
		const opts = options !== null && typeof options === "object" ? options : {};
		const Ctor = opts.EventSourceCtor;
		const urlFor = typeof opts.urlFor === "function" ? opts.urlFor : () => "";
		const onQuotes = typeof opts.onQuotes === "function" ? opts.onQuotes : () => {};
		const onFallback = typeof opts.onFallback === "function" ? opts.onFallback : () => {};
		const watchdogMs = Number.isFinite(opts.watchdogMs) && opts.watchdogMs > 0 ? opts.watchdogMs : 25000;
		const setTimer = typeof opts.setTimeout === "function" ? opts.setTimeout : setTimeout;
		const clearTimer = typeof opts.clearTimeout === "function" ? opts.clearTimeout : clearTimeout;
		let source = null;
		let watchdog = 0;
		let active = false;
		let disposed = false;
		let symbols = [];

		function disarm() { if (watchdog !== 0) { clearTimer(watchdog); watchdog = 0; } }
		function arm() { disarm(); watchdog = setTimer(() => { fail("watchdog"); }, watchdogMs); }
		function closeSource() { if (source !== null) { try { source.close(); } catch { /* 忽略 */ } source = null; } }
		function fail(reason) {
			if (!active) return;
			active = false;
			disarm();
			closeSource();
			onFallback(reason);
		}
		function start(nextSymbols) {
			if (disposed || typeof Ctor !== "function") return false;
			const next = Array.isArray(nextSymbols) ? nextSymbols.slice() : [];
			if (next.length === 0) return false;
			symbols = next;
			disarm();
			closeSource();
			try { source = new Ctor(urlFor(next)); } catch { active = false; return false; }
			if (source === null || typeof source !== "object") { active = false; return false; }
			active = true;
			// 连 onopen 都等不到（完全被缓冲）时，看门狗也能兜住
			arm();
			source.onopen = () => { if (active) arm(); };
			source.onerror = () => { fail("error"); };
			try {
				source.addEventListener("hello", () => { if (active) arm(); });
				source.addEventListener("quotes", (event) => {
					if (!active) return;
					arm();
					let payload = null;
					try { payload = JSON.parse(event.data); } catch { return; }
					if (payload !== null && Array.isArray(payload.quotes)) onQuotes(payload.quotes, payload.ts);
				});
			} catch { fail("subscribe-failed"); return false; }
			return true;
		}
		return {
			get active() { return active; },
			start,
			/** 订阅集合变化时重建连接（低频操作：改自选/改持仓时才发生）。 */
			update(nextSymbols) {
				if (!active) return false;
				const next = Array.isArray(nextSymbols) ? nextSymbols : [];
				if (next.slice().sort().join(",") === symbols.slice().sort().join(",")) return true;
				return start(next);
			},
			stop() { active = false; disarm(); closeSource(); },
			dispose() { disposed = true; active = false; disarm(); closeSource(); }
		};
	}
	//#endregion
	//#region src/client/index.ts
	const SKIN_TITLE = "股市行情 · DeepSeek 在线";
	/** 显示名：优先用 Config.title，留空回落到内置默认。 */
	function skinTitle() {
		const custom = state.settings && typeof state.settings.title === "string" ? state.settings.title.trim() : "";
		return custom || SKIN_TITLE;
	}
	const QUOTES_REFRESH_MS = 3e4;
	const SESSION_REFRESH_MS = 6e4;
	const WORKSPACES_REFRESH_MS = 3e4;
	const TITLEBAR_GLYPHS = ["–", "□", "×"];
	const DEFAULT_WATCHLIST = ["sh000001", "sz399001", "sz399006", "hkHSI", "hk00700", "hk09988", "usDJI", "usIXIC", "usNVDA", "usAAPL", "usTSLA", "BTCUSDT", "ETHUSDT", "USD/CNY"];
	const INDEX_SYMBOLS = ["sh000001", "sz399001", "sz399006", "hkHSI", "usDJI", "usIXIC"];
	const CANDLE_SVG = ['<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><rect x="6" y="14" width="8" height="20" fill="#fff"/><rect x="9" y="6" width="2" height="36" fill="#fff"/><rect x="17" y="20" width="8" height="18" fill="#fff"/><rect x="20" y="12" width="2" height="34" fill="#fff"/><rect x="28" y="10" width="8" height="16" fill="#fff"/><rect x="31" y="4" width="2" height="28" fill="#fff"/></svg>'].join("");
	const FAVICON_SVG = ['<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><rect x="2" y="2" width="60" height="60" rx="14" fill="#e02e3d"/><rect x="14" y="24" width="8" height="16" rx="1" fill="#fff"/><rect x="17" y="18" width="2" height="28" rx="1" fill="#fff"/><rect x="28" y="30" width="8" height="14" rx="1" fill="#fff"/><rect x="31" y="24" width="2" height="26" rx="1" fill="#fff"/><rect x="42" y="22" width="8" height="12" rx="1" fill="#fff"/><rect x="45" y="16" width="2" height="24" rx="1" fill="#fff"/></svg>'].join("");
	function placeholderQuote(symbol) { return { symbol, name: symbol, price: NaN, changePct: NaN, changeAbs: NaN, high: NaN, low: NaN, open: NaN, volume: NaN, source: "tencent" }; }
	function pctText(trend, pct) { if (trend === "flat") return "—"; return `${trend === "up" ? "+" : ""}${Math.abs(pct).toFixed(2)}%`; }
	function priceText(price) { return Number.isFinite(price) ? price.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "--"; }
	function moneyText(value) { return Number.isFinite(value) ? value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "--"; }
	function signedMoneyText(value) { if (!Number.isFinite(value)) return "--"; return `${value > 0 ? "+" : ""}${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`; }
	function applyTrend(el, trend) { if (trend === "flat") delete el.dataset.trend; else el.dataset.trend = trend; }
	/** 当前状态（含持久化配置）。watchlist/positions 存 localStorage；偏好项与宿主 Config 双向同步（0.2.x configForms / 0.1.x settingsScope）。 */
	const state = {
		watchlist: loadJSON(WATCHLIST_KEY, []).filter((s) => typeof s === "string" && s.length > 0),
		positions: loadJSON(POSITIONS_KEY, []).filter((p) => p && typeof p.symbol === "string"),
		// 本地词典增量：存储可能被用户手改或旧版本写坏，逐字段校验后再用
		userDict: loadJSON(USER_DICT_KEY, [])
			.filter((it) => it !== null && typeof it === "object" && typeof it.sym === "string" && it.sym !== "")
			.map((it) => ({
				sym: normalizeSymbol(it.sym),
				code: typeof it.code === "string" ? it.code : "",
				name: typeof it.name === "string" && it.name !== "" ? it.name : it.sym,
				initials: typeof it.initials === "string" ? it.initials : "",
				mkt: typeof it.mkt === "string" ? it.mkt : "",
				ts: Number.isFinite(it.ts) ? it.ts : 0
			}))
			.filter((it) => it.sym !== "")
			.slice(0, USER_DICT_MAX),
		settings: Object.assign({ refreshMs: QUOTES_REFRESH_MS, showTape: true, showPanel: false, tab: "watchlist", title: "" }, loadJSON(SETTINGS_KEY, {})),
		quotes: new Map(),
		toastTimer: 0,
		settingsCtrl: null,
		configForm: null,
		configUnsub: null
	};
	// SSE 订阅句柄：DOM/EventSource 就绪后创建，这里先占位（persist* 会通知它重建订阅）
	let quoteStream = null;
	/** 需要行情的符号并集（自选 + 持仓 + 固定指数快照），SSE 与轮询共用同一份。 */
	function wantedSymbolList() {
		return [...new Set([...state.watchlist, ...state.positions.map((p) => p.symbol), ...INDEX_SYMBOLS])];
	}
	/** 自选/持仓变化后让 SSE 重建订阅（回调内保底判断，避免初始化顺序问题）。 */
	function syncStreamSubscription() {
		if (quoteStream === null) return;
		try { quoteStream.update(wantedSymbolList()); } catch { /* SSE 失败不影响主流程 */ }
	}
	function persistWatchlist() { saveJSON(WATCHLIST_KEY, state.watchlist); syncStreamSubscription(); }
	function persistPositions() { saveJSON(POSITIONS_KEY, state.positions); syncStreamSubscription(); }
	function persistSettings() { saveJSON(SETTINGS_KEY, state.settings); }
	function persistUserDict() { saveJSON(USER_DICT_KEY, state.userDict); }
	// ---- DSH 设置接入（能力探测，绝不硬注入）----
	// 0.2.x：ctx.configForms.get(entryId) 读写宿主 Config（单一事实源）
	// 0.1.x：ctx.get("settingsScope").bind() 回退
	// 两者都不进 exports.inject：0.2.x 已删除 settingsScope，硬注入会让整个客户端
	// 插件停在服务等待态，apply 永不执行（表现是皮肤与面板全部不出现）。
	const CONFIG_ENTRY_ID = "ui-skin-stock";
	const CONFIG_FIELDS = ["refreshMs", "showTape", "title"];
	function configSnapshotValue() {
		if (state.configForm) {
			try {
				const snap = state.configForm.getSnapshot();
				if (snap && snap.status === "ready" && snap.value) return snap.value;
			} catch {}
		}
		if (state.settingsCtrl) {
			try {
				const snap = state.settingsCtrl.getSnapshot();
				if (snap && snap.status === "ready" && snap.value) return snap.value;
			} catch {}
		}
		return null;
	}
	/** 采纳宿主配置：只覆盖 Config 拥有的字段，其余 UI 状态不动。 */
	function adoptConfig() {
		const value = configSnapshotValue();
		if (!value) return;
		let changed = false;
		for (const field of CONFIG_FIELDS) {
			if (value[field] === undefined) continue;
			// 宿主 title 默认为空串：不要用它覆盖浏览器里已保存的自定义显示名
			if (field === "title" && value[field] === "" && state.settings.title) continue;
			if (state.settings[field] !== value[field]) { state.settings[field] = value[field]; changed = true; }
		}
		if (!changed) return;
		persistSettings();
		try { window.dispatchEvent(new CustomEvent("dsh-stock:settings")); } catch {}
	}
	/** 写回宿主配置（0.2.x 有 revision 冲突保护，失败不清空本地值）。 */
	function writeConfig(field, value) {
		state.settings[field] = value;
		persistSettings();
		try {
			if (state.configForm) {
				const pending = state.configForm.set(field, value);
				if (pending && typeof pending.catch === "function") pending.catch(() => {});
			} else if (state.settingsCtrl) {
				state.settingsCtrl.set(field, value);
			}
		} catch {}
		try { window.dispatchEvent(new CustomEvent("dsh-stock:settings")); } catch {}
	}
	function bindSettings(ctx) {
		try {
			const forms = ctx.get("configForms");
			if (forms && typeof forms.get === "function") {
				const form = forms.get(CONFIG_ENTRY_ID);
				if (form) {
					state.configForm = form;
					try { state.configUnsub = form.subscribe(() => adoptConfig()); } catch {}
					adoptConfig();
					return;
				}
			}
		} catch {}
		try {
			const scope = ctx.get("settingsScope");
			if (scope) {
				state.settingsCtrl = scope.bind({ namespace: "dsh-stock" });
				adoptConfig();
			}
		} catch {}
	}
	function quoteOf(symbol) { return state.quotes.get(symbol) ?? placeholderQuote(symbol); }
	function toast(message) {
		if (!document.body) return;
		let el = document.querySelector(".dsh-stk-toast");
		if (!el) { el = document.createElement("div"); el.className = "dsh-stk-toast"; document.body.append(el); }
		el.textContent = message; el.classList.add("show"); clearTimeout(state.toastTimer);
		state.toastTimer = window.setTimeout(() => el.classList.remove("show"), 2200);
	}
		// 盯盘通知：Toast 始终提示 + 浏览器桌面通知（Notification API）
	let notifPermission = typeof Notification !== "undefined" ? Notification.permission : "denied";
	function ensureNotifPermission() {
		if (typeof Notification === "undefined" || notifPermission !== "default") return;
		try {
			const r = Notification.requestPermission();
			if (r && typeof r.then === "function") r.then((p) => { notifPermission = p; });
		} catch {}
	}
	function notifyAlert(name, symbol, dir, level, price) {
		const dirText = dir === "high" ? "到达盯盘高价" : "跌破盯盘低价";
		const msg = `\uD83D\uDD14 ${name}（${symbol}）${dirText} ${klinePriceText(level)}，现价 ${klinePriceText(price)}`;
		toast(msg);
		if (typeof Notification !== "undefined" && notifPermission === "granted") {
			try {
				const n = new Notification("股市行情 · 盯盘提醒", { body: `${name}（${symbol}）${dirText} ${klinePriceText(level)}，现价 ${klinePriceText(price)}`, tag: "dsh-stock-alert" });
				setTimeout(() => { try { n.close(); } catch {} }, 10000);
			} catch {}
		}
	}
	let armTimer = 0;
	function armButton(btn, label, fn) {
		if (btn.dataset.armed) { delete btn.dataset.armed; btn.textContent = label; fn(); return; }
		btn.dataset.armed = "1"; btn.textContent = "再点一次确认";
		clearTimeout(armTimer);
		armTimer = window.setTimeout(() => { if (btn.dataset.armed) { delete btn.dataset.armed; btn.textContent = label; } }, 3000);
	}
	function buildQuoteLine(container, quote, nameClass, valueClass, chgClass) {
		const name = document.createElement("span"); name.className = nameClass;
		const price = document.createElement("span"); price.className = valueClass;
		const chg = document.createElement("span"); chg.className = chgClass;
		container.append(name, price, chg);
		updateQuoteLine(container, quote);
	}
	/** 原地更新一行行情（不重建 DOM，避免跑马灯动画被重置）。 */
	function updateQuoteLine(container, quote) {
		const [name, price, chg] = container.children;
		if (name === void 0 || price === void 0 || chg === void 0) return;
		const trend = trendOf(quote);
		name.textContent = quote.name;
		price.textContent = priceText(quote.price);
		const chgAmt = Number.isFinite(quote.changeAbs) ? `${quote.changeAbs > 0 ? "+" : ""}${quote.changeAbs.toFixed(2)}` : "";
		chg.textContent = `${trend === "up" ? "▲" : trend === "down" ? "▼" : ""}${chgAmt !== "" ? chgAmt + " " : ""}${pctText(trend, quote.changePct)}`;
		applyTrend(chg, trend);
	}
	function renderQuoteLine(container, quote, nameClass, valueClass, chgClass) {
		container.textContent = "";
		buildQuoteLine(container, quote, nameClass, valueClass, chgClass);
	}
	/** 系统设置卡（settings.section 分区，在设置侧边栏出现独立入口）。 */
	/** 设置页「股市行情」分区组件：行情设置 + 自选列表 + 持仓管理。 */
	function StockSettingsCard(props) {
		const [refreshMs, setRefreshMs] = react.useState(30000);
		const [showTape, setShowTape] = react.useState(true);
		const [wlItems, setWlItems] = react.useState([]);
		const [wlInput, setWlInput] = react.useState("");
		const [wlAc, setWlAc] = react.useState([]);
		const [wlAcIdx, setWlAcIdx] = react.useState(-1);
		const [posItems, setPosItems] = react.useState([]);
		const [posSym, setPosSym] = react.useState("");
		const [posQty, setPosQty] = react.useState("");
		const [posCost, setPosCost] = react.useState("");
		const [titleName, setTitleName] = react.useState("");
		const wlTimer = react.useRef(null);
		const titleTimer = react.useRef(null);
		react.useEffect(() => {
			setWlItems([...state.watchlist]);
			setPosItems([...state.positions]);
			adoptConfig();
			const value = configSnapshotValue();
			if (value) {
				setRefreshMs(value.refreshMs ?? 30000);
				setShowTape(value.showTape ?? true);
				setTitleName(typeof value.title === "string" && value.title !== ""
					? value.title : (state.settings.title || ""));
			}
		}, []);
	const hRefresh = (e) => { const v = Number(e.target.value); setRefreshMs(v); writeConfig("refreshMs", v); };
	const hTape = (e) => { const v = e.target.checked; setShowTape(v); writeConfig("showTape", v); };
	// 显示名：输入即时改标题，写宿主配置节流 250ms，避免逐字符写 settings.yaml
	const applyTitle = (v) => {
		setTitleName(v); state.settings.title = v; persistSettings();
		try { window.dispatchEvent(new CustomEvent("dsh-stock:settings")); } catch {}
		if (titleTimer.current) clearTimeout(titleTimer.current);
		titleTimer.current = setTimeout(() => writeConfig("title", v), 250);
	};
	const hTitle = (e) => applyTitle(e.target.value);
	const resetTitle = () => applyTitle("");
		const hWlInput = (e) => {
			const v = e.target.value; setWlInput(v); const q = v.trim();
			if (q.length < 1) { setWlAc([]); setWlAcIdx(-1); return; }
			const dict = suggestSymbols(q); setWlAc(dict); setWlAcIdx(-1);
			if (wlTimer.current) clearTimeout(wlTimer.current);
			wlTimer.current = setTimeout(async () => {
				const api = await fetchSuggestions(q);
				const seen = new Set(dict.map((x) => x.sym));
				const merged = dict.slice();
				for (const r of api) { if (!seen.has(r.sym)) { seen.add(r.sym); merged.push({ sym: r.sym, code: r.code, name: r.name, initials: "", mkt: r.mkt }); } }
				setWlAc(merged);
			}, 300);
		};
		const hWlKey = (e) => {
			if (e.key === "ArrowDown") { e.preventDefault(); setWlAcIdx((i) => Math.min(i + 1, wlAc.length - 1)); }
			else if (e.key === "ArrowUp") { e.preventDefault(); setWlAcIdx((i) => Math.max(i - 1, -1)); }
			else if (e.key === "Enter" && wlAcIdx >= 0 && wlAcIdx < wlAc.length) { e.preventDefault(); addWl(wlAc[wlAcIdx].sym); }
			else if (e.key === "Escape") { setWlAc([]); setWlAcIdx(-1); }
		};
	const addWl = (sym) => {
		const s = normalizeSymbol(String(sym));
		if (!s) return;
		if (!state.watchlist.includes(s)) { state.watchlist.push(s); persistWatchlist(); setWlItems([...state.watchlist]); }
		setWlInput(""); setWlAc([]); setWlAcIdx(-1);
	};
	const delWl = (sym) => { state.watchlist = state.watchlist.filter((s) => s !== sym); persistWatchlist(); setWlItems([...state.watchlist]); };
	const addPos = () => {
		const sym = normalizeSymbol(posSym.trim()), qty = Number(posQty), cost = Number(posCost);
			if (!sym || !isFinite(qty) || !isFinite(cost)) return;
			const idx = state.positions.findIndex((p) => p.symbol === sym);
			if (idx >= 0) { state.positions[idx] = { symbol: sym, qty, cost }; } else { state.positions.push({ symbol: sym, qty, cost }); }
			persistPositions(); setPosItems([...state.positions]); setPosSym(""); setPosQty(""); setPosCost("");
		};
		const delPos = (sym) => { state.positions = state.positions.filter((p) => p.symbol !== sym); persistPositions(); setPosItems([...state.positions]); };
		// 内联样式
		const s = { st: { fontSize: "14px", fontWeight: 600, marginBottom: "12px", paddingBottom: "8px", borderBottom: "1px solid var(--dsw-alias-border-divider, #e8eaed)" }, row: { marginBottom: "10px", display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }, lbl: { fontSize: "13px", minWidth: "70px" }, inp: { padding: "4px 8px", fontSize: "13px", border: "1px solid var(--dsw-alias-border-divider, #e8eaed)", borderRadius: "4px", background: "var(--dsw-alias-bg-layer-2, #fff)", color: "var(--dsw-alias-label-primary, #1b2431)" }, btn: { padding: "4px 12px", fontSize: "12px", border: "none", borderRadius: "4px", cursor: "pointer", background: "var(--dsw-alias-interactive-bg-hover, #eef1f5)", color: "var(--dsw-alias-label-primary, #1b2431)" }, dbtn: { padding: "2px 8px", fontSize: "11px", border: "none", borderRadius: "4px", cursor: "pointer", background: "#e02e3d20", color: "#e02e3d" }, tag: { display: "inline-flex", alignItems: "center", gap: "4px", padding: "2px 8px", background: "var(--dsw-alias-interactive-bg-hover, #eef1f5)", borderRadius: "4px", fontSize: "12px", margin: "2px 4px 2px 0" }, dim: { fontSize: "12px", color: "var(--dsw-alias-label-tertiary, #666)" }, acPos: { position: "relative", display: "inline-block" }, acBox: { position: "absolute", top: "100%", left: 0, zIndex: 1000004, background: "var(--dsw-alias-bg-layer-2, #fff)", border: "1px solid var(--dsw-alias-border-divider, #e8eaed)", boxShadow: "0 4px 12px #17202d33", maxHeight: "200px", overflowY: "auto", minWidth: "260px" }, acIt: { padding: "4px 8px", cursor: "pointer", fontSize: "12px", display: "flex", gap: "8px" } };
		return react.createElement("div", { style: { padding: "4px 0" } },
			// === 行情设置 ===
			react.createElement("div", { style: s.st }, "行情设置"),
			react.createElement("div", { style: s.row },
				react.createElement("label", { style: s.lbl }, "刷新间隔"),
				react.createElement("select", { value: refreshMs, onChange: hRefresh, style: s.inp },
					react.createElement("option", { value: 15000 }, "15 秒"),
					react.createElement("option", { value: 30000 }, "30 秒"),
					react.createElement("option", { value: 60000 }, "60 秒")
				)
			),
			react.createElement("div", { style: s.row },
				react.createElement("label", { style: { ...s.lbl, display: "flex", alignItems: "center", gap: "6px" } },
					react.createElement("input", { type: "checkbox", checked: showTape, onChange: hTape }),
					" 跑马灯"
				)
			),
			react.createElement("div", { style: s.row },
				react.createElement("label", { style: s.lbl }, "显示名称"),
				react.createElement("input", {
					type: "text", style: { ...s.inp, width: "220px" }, value: titleName,
					onChange: hTitle, placeholder: SKIN_TITLE, maxLength: 40, "aria-label": "标题栏显示名称"
				}),
				react.createElement("button", { style: s.btn, onClick: resetTitle, type: "button" }, "恢复默认")
			),
			react.createElement("div", { style: { ...s.dim, marginBottom: "10px", marginTop: "-4px" } },
				"留空或点「恢复默认」回到默认标题；同步作用于顶部标题栏与浏览器标签。"),
			// === 自选列表 ===
			react.createElement("div", { style: { ...s.st, marginTop: "20px" } }, "自选列表"),
			react.createElement("div", { style: s.row },
				react.createElement("div", { style: s.acPos },
					react.createElement("input", { style: { ...s.inp, width: "180px" }, value: wlInput, onChange: hWlInput, onKeyDown: hWlKey, placeholder: "代码/名称/首字母" }),
					wlAc.length > 0 && react.createElement("div", { style: s.acBox },
						wlAc.map((entry, i) => react.createElement("div", { key: entry.sym, style: i === wlAcIdx ? { ...s.acIt, background: "var(--dsw-alias-interactive-bg-hover, #eef1f5)" } : s.acIt, onMouseDown: () => addWl(entry.sym) },
							react.createElement("span", { style: { color: "var(--dsw-alias-label-tertiary, #666)", minWidth: "80px" } }, entry.sym),
							react.createElement("span", { style: { flex: 1 } }, entry.name),
							react.createElement("span", { style: { color: "var(--dsw-alias-label-tertiary, #666)", width: "30px", textAlign: "right" } }, entry.mkt)
						))
					)
				),
				react.createElement("button", { onClick: () => addWl(wlInput.trim()), style: s.btn }, "添加")
			),
			react.createElement("div", { style: { marginBottom: "10px" } },
				wlItems.length === 0
					? react.createElement("span", { style: s.dim }, "暂无自选。在上方输入代码/名称/首字母搜索后添加。")
					: wlItems.map((sym) => react.createElement("span", { key: sym, style: s.tag },
						react.createElement("span", null, sym),
						react.createElement("button", { style: s.dbtn, onClick: () => delWl(sym) }, "✕")
					))
			),
			// === 持仓管理 ===
			react.createElement("div", { style: { ...s.st, marginTop: "20px" } }, "持仓管理"),
			react.createElement("div", { style: s.row },
				react.createElement("input", { style: { ...s.inp, width: "100px" }, value: posSym, onChange: (e) => setPosSym(e.target.value), placeholder: "代码" }),
				react.createElement("input", { style: { ...s.inp, width: "70px" }, value: posQty, onChange: (e) => setPosQty(e.target.value), placeholder: "数量", type: "number" }),
				react.createElement("input", { style: { ...s.inp, width: "90px" }, value: posCost, onChange: (e) => setPosCost(e.target.value), placeholder: "成本价", type: "number" }),
				react.createElement("button", { onClick: addPos, style: s.btn }, "添加/更新")
			),
			react.createElement("div", { style: { fontSize: "12px" } },
				posItems.length === 0
					? react.createElement("span", { style: s.dim }, "暂无持仓。填入代码、数量、成本价后添加。")
					: posItems.map((p) => react.createElement("div", { key: p.symbol, style: { display: "flex", alignItems: "center", gap: "8px", padding: "3px 0", fontSize: "12px" } },
						react.createElement("span", { style: { minWidth: "80px", fontWeight: 500 } }, p.symbol),
						react.createElement("span", { style: { color: "var(--dsw-alias-label-tertiary, #666)" } }, `${p.qty} 股 @ ${Number(p.cost).toFixed(2)}`),
						react.createElement("button", { style: s.dbtn, onClick: () => delPos(p.symbol) }, "删除")
					))
			)
		);
	}
	/** 应用皮肤：body 属性、chrome 骨架、面板、轮询、系统设置卡。全部写操作由 effect disposer 收回。 */
	function apply(ctx) {
		const body = document.body;
		const originalTitle = document.title;
		// 标题栏 / 浏览器标签的显示名（设置 → 股市行情 → 行情设置 → 显示名称）
		let titleEl = null;
		const renderTitle = () => {
			const next = skinTitle();
			if (titleEl) titleEl.textContent = next;
			document.title = next;
		};
		body.dataset.dshStock = "";
		let disposed = false;
		// ---- 初始化设置接线（0.2.x configForms / 0.1.x settingsScope，均为软探测）----
		bindSettings(ctx);
		// ---- 注册系统设置卡（settings.section = 在 设置 侧边栏出现独立分区） ----
		try {
			const slots = ctx.get("slots");
			if (slots) {
				slots.inject("settings.section", () => slots.register({
					name: "settings.section",
					id: "stock-terminal",
					order: 100,
					label: "股市行情",
					locale: "settings",
					inject: () => ({})
				}, StockSettingsCard));
			}
		} catch {}
		// ---- titlebar ----
		const titlebar = document.createElement("div");
		titlebar.className = "dsh-stk-titlebar"; titlebar.dataset.skinChrome = "titlebar";
		const brand = document.createElement("span"); brand.className = "dsh-stk-titlebarIcon"; brand.innerHTML = CANDLE_SVG;
		const title = document.createElement("span"); title.className = "dsh-stk-titlebarTitle"; title.textContent = skinTitle(); titleEl = title;
    title.title = "显示名可在 设置 → 股市行情 → 行情设置 修改";
		const chips = document.createElement("span"); chips.className = "dsh-stk-titlebarChips"; chips.hidden = true;
		const posChip = document.createElement("span"); posChip.className = "dsh-stk-posChip"; titlebar.append(brand, title, posChip);
		// 设置齿轮按钮（标题栏右侧）
		const gearBtn = document.createElement("button");
		gearBtn.className = "dsh-stk-titlebarBtn"; gearBtn.title = "设置";
		gearBtn.innerHTML = "⚙"; gearBtn.setAttribute("aria-label", "设置");
		gearBtn.onclick = () => { state.settings.showPanel = true; state.settings.tab = "settings"; panel.hidden = false; persistSettings(); };
		titlebar.append(gearBtn);
		for (const glyph of TITLEBAR_GLYPHS) {
			const btn = document.createElement("span"); btn.className = "dsh-stk-titlebarBtn"; btn.setAttribute("aria-hidden", "true"); btn.textContent = glyph; titlebar.append(btn);
		}
		// ---- tape ----
		const tape = document.createElement("div"); tape.className = "dsh-stk-tape"; tape.dataset.skinChrome = "tape";
		const track = document.createElement("div"); track.className = "dsh-stk-tapeTrack"; tape.append(track);
		// ---- statusbar ----
		const statusbar = document.createElement("div"); statusbar.className = "dsh-stk-statusbar"; statusbar.dataset.skinChrome = "statusbar";
		const leftGroup = document.createElement("span"); leftGroup.className = "dsh-stk-statusbarGroup";
		const sessionCells = new Map(); const sessionLabels = [["aShare", "A股"], ["hk", "港股"], ["us", "美股"]];
		for (const [key, label] of sessionLabels) {
			const cell = document.createElement("span"); cell.className = "dsh-stk-statusbarCell"; cell.textContent = `${label} 休市`;
			sessionCells.set(key, cell); leftGroup.append(cell);
		}
		const idxGroup = document.createElement("span"); idxGroup.className = "dsh-stk-statusbarGroup";
		const idxLabel = document.createElement("span"); idxLabel.className = "dsh-stk-statusbarLabel"; idxLabel.textContent = "指数";
		const idxCells = [];
		for (let i = 0; i < INDEX_SYMBOLS.length; i += 1) {
			const cell = document.createElement("span"); cell.className = "dsh-stk-statusbarCell"; cell.textContent = "-- --";
			idxCells.push(cell); idxGroup.append(cell);
		}
		idxGroup.prepend(idxLabel);
		const alertCell = document.createElement("span"); alertCell.className = "dsh-stk-statusbarAlert"; alertCell.textContent = "\uD83D\uDD14 0"; alertCell.title = "激活盯盘提醒数";
		const pnlCell = document.createElement("span"); pnlCell.className = "dsh-stk-statusbarCell"; pnlCell.textContent = "总盈亏 --";
		const toggleBtn = document.createElement("button"); toggleBtn.className = "dsh-stk-statusbarBtn"; toggleBtn.type = "button"; toggleBtn.textContent = "行情";
		const setBtn = document.createElement("button"); setBtn.className = "dsh-stk-statusbarBtn"; setBtn.type = "button"; setBtn.textContent = "设置";
		const rightGroup = document.createElement("span"); rightGroup.className = "dsh-stk-statusbarGroup";
		for (const nodeState of ["就绪", "已连接", "在线"]) {
			const cell = document.createElement("span"); cell.className = "dsh-stk-statusbarCell"; cell.textContent = nodeState; rightGroup.append(cell);
		}
		const wsCell = document.createElement("span"); wsCell.className = "dsh-stk-statusbarCell"; wsCell.textContent = "工作区 --";
		rightGroup.append(wsCell);
		statusbar.append(leftGroup, idxGroup, alertCell, pnlCell, toggleBtn, setBtn, rightGroup);
		// ---- panel ----
		const panel = document.createElement("div"); panel.className = "dsh-stk-panel"; panel.dataset.skinChrome = "panel";
		panel.hidden = !state.settings.showPanel;
		const dragbar = document.createElement("div"); dragbar.className = "dsh-stk-dragbar";
		const panelHead = document.createElement("div"); panelHead.className = "dsh-stk-panelHead";
		const panelTitle = document.createElement("span"); panelTitle.className = "dsh-stk-panelTitle"; panelTitle.textContent = "行情面板";
		const tabs = document.createElement("div"); tabs.className = "dsh-stk-tabs";
		const tabDefs = [["watchlist", "自选"], ["positions", "持仓"], ["settings", "设置"]];
		for (const [id, label] of tabDefs) {
			const tab = document.createElement("button"); tab.type = "button"; tab.className = "dsh-stk-tab"; tab.dataset.tab = id; tab.textContent = label; tabs.append(tab);
		}
		const closeBtn = document.createElement("button"); closeBtn.type = "button"; closeBtn.className = "dsh-stk-panelClose"; closeBtn.textContent = "×"; closeBtn.title = "关闭面板";
		panelHead.append(panelTitle, tabs, closeBtn);
		const panelBody = document.createElement("div"); panelBody.className = "dsh-stk-panelBody";
		panel.append(dragbar, panelHead, panelBody);
		// 面板各 section
		const sectionWatchlist = document.createElement("div"); sectionWatchlist.className = "dsh-stk-section"; sectionWatchlist.dataset.section = "watchlist";
		const wlForm = document.createElement("form"); wlForm.className = "dsh-stk-addrow";
		const wlInput = document.createElement("input"); wlInput.className = "dsh-stk-addinput"; wlInput.placeholder = "输入代码、名称或拼音首字母搜索"; wlInput.autocomplete = "off"; wlInput.spellcheck = false;
		const wlAddBtn = document.createElement("button"); wlAddBtn.type = "submit"; wlAddBtn.className = "dsh-stk-btn dsh-stk-btnPrimary"; wlAddBtn.textContent = "添加";
		// 自动补全下拉
		const acDropdown = document.createElement("div"); acDropdown.className = "dsh-stk-autocomplete";
		wlForm.append(wlInput, wlAddBtn, acDropdown);
		const wlList = document.createElement("div"); wlList.className = "dsh-stk-wlList";
		const wlHint = document.createElement("p"); wlHint.className = "dsh-stk-hint"; wlHint.textContent = "搜索联想：输入代码、名称或拼音首字母（如 600519 / 茅台 / gzmt）";
		sectionWatchlist.append(wlForm, wlList, wlHint);
		const sectionPositions = document.createElement("div"); sectionPositions.className = "dsh-stk-section"; sectionPositions.dataset.section = "positions";
		const posToolbar = document.createElement("div"); posToolbar.className = "dsh-stk-posToolbar";
		const addPosBtn = document.createElement("button"); addPosBtn.type = "button"; addPosBtn.className = "dsh-stk-btn dsh-stk-btnPrimary"; addPosBtn.textContent = "添加持仓";
		posToolbar.append(addPosBtn);
		const posForm = document.createElement("div"); posForm.className = "dsh-stk-posform"; posForm.hidden = true; posForm.dataset.mode = "add";
		const fSym = document.createElement("div"); fSym.className = "dsh-stk-formrow";
		const lSym = document.createElement("label"); lSym.textContent = "代码"; const iSym = document.createElement("input"); iSym.placeholder = "搜索代码、名称或拼音"; iSym.autocomplete = "off"; const acDropdownPos = document.createElement("div"); acDropdownPos.className = "dsh-stk-autocomplete"; fSym.append(lSym, iSym, acDropdownPos);
		const fQty = document.createElement("div"); fQty.className = "dsh-stk-formrow";
		const lQty = document.createElement("label"); lQty.textContent = "数量"; const iQty = document.createElement("input"); iQty.type = "number"; iQty.min = "0"; iQty.step = "any"; iQty.placeholder = "股数/张数"; fQty.append(lQty, iQty);
		const fCost = document.createElement("div"); fCost.className = "dsh-stk-formrow";
		const lCost = document.createElement("label"); lCost.textContent = "成本价"; const iCost = document.createElement("input"); iCost.type = "number"; iCost.min = "0"; iCost.step = "any"; iCost.placeholder = "买入均价"; fCost.append(lCost, iCost);
		const fBtns = document.createElement("div"); fBtns.className = "dsh-stk-formrow";
		const savePosBtn = document.createElement("button"); savePosBtn.type = "button"; savePosBtn.className = "dsh-stk-btn dsh-stk-btnPrimary"; savePosBtn.textContent = "保存";
		const cancelPosBtn = document.createElement("button"); cancelPosBtn.type = "button"; cancelPosBtn.className = "dsh-stk-btn"; cancelPosBtn.textContent = "取消";
				const fAlertH = document.createElement("div"); fAlertH.className = "dsh-stk-formrow";
		const lAlertH = document.createElement("label"); lAlertH.textContent = "盯盘高价"; lAlertH.style.width = "62px"; const iAlertH = document.createElement("input"); iAlertH.type = "number"; iAlertH.min = "0"; iAlertH.step = "any"; iAlertH.placeholder = "涨到此价提醒（可留空）"; fAlertH.append(lAlertH, iAlertH);
		const fAlertL = document.createElement("div"); fAlertL.className = "dsh-stk-formrow";
		const lAlertL = document.createElement("label"); lAlertL.textContent = "盯盘低价"; lAlertL.style.width = "62px"; const iAlertL = document.createElement("input"); iAlertL.type = "number"; iAlertL.min = "0"; iAlertL.step = "any"; iAlertL.placeholder = "跌到此价提醒（可留空）"; fAlertL.append(lAlertL, iAlertL);
		fBtns.append(savePosBtn, cancelPosBtn); posForm.append(fSym, fQty, fCost, fAlertH, fAlertL, fBtns);
		const posTable = document.createElement("table"); posTable.className = "dsh-stk-posTable";
		const posThead = document.createElement("thead");
		const headTr = document.createElement("tr");
		for (const th of ["代码/名称", "数量", "成本", "现价", "市值", "盈亏", "盈亏%", "提醒", "操作"]) { const cell = document.createElement("th"); cell.textContent = th; headTr.append(cell); }
		posThead.append(headTr);
		const posTbody = document.createElement("tbody"); posTable.append(posThead, posTbody);
		const posSummary = document.createElement("div"); posSummary.className = "dsh-stk-posSummary";
		sectionPositions.append(posToolbar, posForm, posTable, posSummary);
		const sectionSettings = document.createElement("div"); sectionSettings.className = "dsh-stk-section"; sectionSettings.dataset.section = "settings";
		const setRow1 = document.createElement("div"); setRow1.className = "dsh-stk-setrow";
		const setLabel1 = document.createElement("label"); setLabel1.textContent = "行情刷新间隔";
		const refreshSelect = document.createElement("select");
		for (const ms of [15000, 30000, 60000]) { const opt = document.createElement("option"); opt.value = String(ms); opt.textContent = `${ms / 1000} 秒`; if (ms === state.settings.refreshMs) opt.selected = true; refreshSelect.append(opt); }
		setRow1.append(setLabel1, refreshSelect);
		const setRow2 = document.createElement("div"); setRow2.className = "dsh-stk-setrow";
		const tapeCheck = document.createElement("input"); tapeCheck.type = "checkbox"; tapeCheck.checked = state.settings.showTape;
		const setLabel2 = document.createElement("label"); setLabel2.textContent = "显示行情跑马灯"; setRow2.append(tapeCheck, setLabel2);
		const note = document.createElement("div"); note.className = "dsh-stk-note"; note.textContent = "行情来源：腾讯行情（A股/港股/美股/指数，当地代理解码 GBK）、Binance（加密货币 24h）、Frankfurter（外汇基准）。默认 30 秒刷新。自选与持仓保存在浏览器 localStorage。";
		const dangerRow = document.createElement("div"); dangerRow.className = "dsh-stk-danger-row";
		const clearWlBtn = document.createElement("button"); clearWlBtn.type = "button"; clearWlBtn.className = "dsh-stk-btn"; clearWlBtn.textContent = "清空自选";
		const clearPosBtn = document.createElement("button"); clearPosBtn.type = "button"; clearPosBtn.className = "dsh-stk-btn"; clearPosBtn.textContent = "清空持仓";
		dangerRow.append(clearWlBtn, clearPosBtn); sectionSettings.append(setRow1, setRow2, note, dangerRow);
		panelBody.append(sectionWatchlist, sectionPositions, sectionSettings);
		// ---- favicon / title ----
		const favicon = document.createElement("link"); favicon.rel = "icon"; favicon.href = `data:image/svg+xml;utf8,${encodeURIComponent(FAVICON_SVG)}`;
		document.title = skinTitle(); document.head.append(favicon);
		body.append(titlebar, tape, statusbar, panel);
		// ---- render helpers ----
	let tapeSignature = "";
	function renderTape() {
		const active = state.settings.showTape && state.watchlist.length > 0;
		const shownSymbols = active ? state.watchlist : DEFAULT_WATCHLIST;
		const signature = `${active ? "1" : "0"}|${shownSymbols.join(",")}`;
		if (signature !== tapeSignature) {
			// 自选列表/开关变化时才重建结构；日常刷新只原地更新数字，跑马灯动画不重置
			tapeSignature = signature;
			track.textContent = "";
			for (let copy = 0; copy < 2; copy += 1) for (const symbol of shownSymbols) {
				const item = document.createElement("span"); item.className = "dsh-stk-tapeItem"; item.dataset.symbol = symbol;
				buildQuoteLine(item, quoteOf(symbol), "dsh-stk-tapeName", "dsh-stk-tapePrice", "dsh-stk-tapeChg");
				track.append(item);
			}
			track.style.animationDuration = `${Math.max(30, shownSymbols.length * 4)}s`;
		} else {
			for (const item of track.children) updateQuoteLine(item, quoteOf(item.dataset.symbol ?? ""));
		}
		track.style.animationPlayState = state.settings.showTape ? "" : "paused";
	}
		function renderPosChip() {
		posChip.textContent = "";
		const all = state.positions.slice();
		if (all.length === 0) return;
		function getName(sym) {
			const q = state.quotes.get(sym);
			if (q && q.name && q.name !== sym) return q.name;
			const entry = SYMBOL_DICT.find((e) => e.sym === sym);
			return entry ? entry.name : sym;
		}
		function makeItem(p) {
			const quote = state.quotes.get(p.symbol);
			const qty = Number(p.qty), cost = Number(p.cost);
			const item = document.createElement("span"); item.className = "posItem"; item.dataset.symbol = p.symbol;
			const sym = document.createElement("span"); sym.className = "posSym"; sym.textContent = getName(p.symbol);
			item.append(sym);
			if (quote && Number.isFinite(quote.price) && Number.isFinite(qty) && Number.isFinite(cost)) {
				const mv = quote.price * qty, costBasis = cost * qty;
				const pnl = mv - costBasis;
				const pct = costBasis > 0 ? (pnl / costBasis) * 100 : NaN;
				const val = document.createElement("span");
				val.textContent = `${pnl >= 0 ? "+" : ""}${Number.isFinite(pct) ? pct.toFixed(1) + "%" : "--"}`;
				if (pnl > 0) item.dataset.trend = "up"; else if (pnl < 0) item.dataset.trend = "down";
				item.append(val);
			}
			return item;
		}
		const itemEls = all.map(makeItem);
		itemEls.forEach((el) => posChip.append(el));
		const stats = portfolioStats();
		let totalEl = null;
		if (Number.isFinite(stats.totalPnl) && Math.abs(stats.totalPnl) > 0.01) {
			totalEl = document.createElement("span"); totalEl.className = "posItem";
			if (stats.totalPnl > 0) totalEl.dataset.trend = "up"; else totalEl.dataset.trend = "down";
			totalEl.textContent = `总 ${stats.totalPnl >= 0 ? "+" : ""}${stats.totalPnl.toFixed(0)}`;
			posChip.append(totalEl);
		}
		// 按可用宽度自适应：空间不足时从末尾收起持仓项，显示「等 N 只」
		let moreEl = null, hidden = 0, lastIdx = itemEls.length - 1;
		const ensureMore = () => {
			if (hidden <= 0) { if (moreEl) { moreEl.remove(); moreEl = null; } return; }
			if (!moreEl) {
				moreEl = document.createElement("span"); moreEl.className = "posItem"; moreEl.style.color = "var(--stk-dim)";
				if (totalEl) posChip.insertBefore(moreEl, totalEl); else posChip.append(moreEl);
			}
			moreEl.textContent = `等 ${hidden} 只`;
		};
		const fit = () => {
			let guard = 0;
			while (lastIdx >= 0 && posChip.scrollWidth > posChip.clientWidth + 1 && guard++ < 50) {
				itemEls[lastIdx].style.display = "none";
				lastIdx -= 1; hidden += 1;
				ensureMore();
			}
			guard = 0;
			while (totalEl && posChip.scrollWidth > posChip.clientWidth + 1 && guard++ < 10) {
				totalEl.style.display = "none";
			}
		};
		fit();
	}
		function renderChips() {
			chips.textContent = "";
			const shown = state.watchlist.length > 0 ? state.watchlist.slice(0, 3).map(quoteOf) : DEFAULT_WATCHLIST.slice(0, 3).map(placeholderQuote);
			for (const quote of shown) {
				const chip = document.createElement("span"); chip.className = "dsh-stk-chip";
				renderQuoteLine(chip, quote, "dsh-stk-chipName", "dsh-stk-chipVal", "dsh-stk-chipChg"); chips.append(chip);
			}
		}
		function renderIndexCells() {
			for (let i = 0; i < idxCells.length; i += 1) {
				const cell = idxCells[i]; const symbol = INDEX_SYMBOLS[i]; const quote = state.quotes.get(symbol);
				if (quote === void 0) { cell.textContent = "-- --"; delete cell.dataset.trend; continue; }
				cell.textContent = `${quote.name} ${priceText(quote.price)}`;
				const trend = trendOf(quote); const chg = document.createElement("span");
				const chgAmt = Number.isFinite(quote.changeAbs) ? `${quote.changeAbs > 0 ? "+" : ""}${quote.changeAbs.toFixed(2)}` : "";
		chg.textContent = `${trend === "up" ? "▲" : trend === "down" ? "▼" : ""}${chgAmt !== "" ? chgAmt + " " : ""}${pctText(trend, quote.changePct)}`;
				cell.append(" ", chg); applyTrend(cell, trend);
			}
		}
		function portfolioStats() {
			let totalMv = 0, totalCost = 0;
			for (const pos of state.positions) {
				const price = state.quotes.get(pos.symbol)?.price;
				const qty = Number(pos.qty), cost = Number(pos.cost);
				if (!Number.isFinite(price) || !Number.isFinite(qty)) continue;
				totalMv += price * qty; if (Number.isFinite(cost)) totalCost += cost * qty;
			}
			const totalPnl = totalMv - totalCost, totalPnlPct = totalCost > 0 ? totalPnl / totalCost * 100 : NaN;
			return { totalMv, totalCost, totalPnl, totalPnlPct };
		}
		function renderPnlCell() {
			const stats = portfolioStats(); const trend = stats.totalPnl > 0 ? "up" : stats.totalPnl < 0 ? "down" : "flat";
			pnlCell.textContent = `总盈亏 ${signedMoneyText(stats.totalPnl)}`; applyTrend(pnlCell, trend);
		}
		function renderAlertStatus() {
			let armed = 0;
			for (const p of state.positions) {
				const hi = Number.isFinite(p.alertHigh) && p.alertHigh > 0 && p.fired !== "high";
				const lo = Number.isFinite(p.alertLow) && p.alertLow > 0 && p.fired !== "low";
				if (hi || lo) armed += 1;
			}
			alertCell.textContent = `\uD83D\uDD14 ${armed}`;
			alertCell.title = armed > 0 ? `${armed} 个持仓盯盘中，点击持仓表格\uD83D\uDD14可设置` : "无激活盯盘，点击持仓行\uD83D\uDD14设置";
			if (armed > 0) alertCell.dataset.active = "1"; else delete alertCell.dataset.active;
		}
		function renderSessions(now) {
			const phases = marketSessions(now);
			for (const [key, cell] of sessionCells) { const phase = phases[key]; cell.textContent = `${sessionLabels.find(([k]) => k === key)?.[1] ?? key} ${phaseLabel(phase)}`; cell.dataset.phase = phase; }
		}
		function renderWatchlist() {
			wlList.textContent = "";
			if (state.watchlist.length === 0) {
				const empty = document.createElement("div"); empty.className = "dsh-stk-empty";
				empty.textContent = "暂无自选。在上方输入代码/名称/拼音搜索添加。"; wlList.append(empty); return;
			}
			state.watchlist.forEach((symbol, index) => {
				const quote = quoteOf(symbol); const row = document.createElement("div"); row.className = "dsh-stk-wlRow"; row.dataset.symbol = symbol;
				const name = document.createElement("span"); name.className = "dsh-stk-wlName"; name.textContent = quote.name;
				const sym = document.createElement("span"); sym.className = "dsh-stk-wlSym"; sym.textContent = symbol;
				const price = document.createElement("span"); price.className = "dsh-stk-wlPrice"; price.textContent = priceText(quote.price);
				const chg = document.createElement("span"); chg.className = "dsh-stk-wlChg"; const trend = trendOf(quote);
				const chgAmt = Number.isFinite(quote.changeAbs) ? `${quote.changeAbs > 0 ? "+" : ""}${quote.changeAbs.toFixed(2)}` : "";
		chg.textContent = `${trend === "up" ? "▲" : trend === "down" ? "▼" : ""}${chgAmt !== "" ? chgAmt + " " : ""}${pctText(trend, quote.changePct)}`; applyTrend(chg, trend);
				const up = document.createElement("button"); up.type = "button"; up.className = "dsh-stk-rowbtn"; up.dataset.act = "up"; up.textContent = "↑"; up.title = "上移";
				const down = document.createElement("button"); down.type = "button"; down.className = "dsh-stk-rowbtn"; down.dataset.act = "down"; down.textContent = "↓"; down.title = "下移";
				const remove = document.createElement("button"); remove.type = "button"; remove.className = "dsh-stk-rowbtn danger"; remove.dataset.act = "remove"; remove.textContent = "×"; remove.title = "移除";
				row.append(name, sym, price, chg, up, down, remove); wlList.append(row);
			});
		}
		function renderPositions() {
			posTbody.textContent = "";
			if (state.positions.length === 0) {
				const tr = document.createElement("tr"); const td = document.createElement("td"); td.colSpan = 9; td.className = "dsh-stk-empty"; td.textContent = "暂无持仓。点击「添加持仓」记录。"; tr.append(td); posTbody.append(tr); posSummary.textContent = ""; return;
			}
			for (const pos of state.positions) {
				const quote = quoteOf(pos.symbol), qty = Number(pos.qty), cost = Number(pos.cost), price = quote.price;
				const mv = Number.isFinite(price) && Number.isFinite(qty) ? price * qty : NaN;
				const costValue = Number.isFinite(cost) && Number.isFinite(qty) ? cost * qty : NaN;
				const pnl = Number.isFinite(mv) && Number.isFinite(costValue) ? mv - costValue : NaN;
				const pnlPct = Number.isFinite(costValue) && costValue > 0 && Number.isFinite(pnl) ? pnl / costValue * 100 : NaN;
				const trend = pnl > 0 ? "up" : pnl < 0 ? "down" : "flat";
				const tr = document.createElement("tr");
				const tdName = document.createElement("td"); const nameSpan = document.createElement("span"); nameSpan.className = "dsh-stk-posName"; nameSpan.textContent = quote.name; const symSpan = document.createElement("span"); symSpan.className = "dsh-stk-posSym"; symSpan.textContent = ` ${pos.symbol}`; tdName.append(nameSpan, symSpan);
				const tdQty = document.createElement("td"); tdQty.textContent = Number.isFinite(qty) ? String(qty) : "--";
				const tdCost = document.createElement("td"); tdCost.textContent = Number.isFinite(cost) ? Number(cost).toFixed(3) : "--";
				const tdPrice = document.createElement("td"); tdPrice.textContent = priceText(price);
				const tdMv = document.createElement("td"); tdMv.textContent = moneyText(mv);
				const tdPnl = document.createElement("td"); tdPnl.className = "dsh-stk-trend"; tdPnl.textContent = signedMoneyText(pnl); applyTrend(tdPnl, trend);
				const tdPnlPct = document.createElement("td"); tdPnlPct.className = "dsh-stk-trend"; tdPnlPct.textContent = Number.isFinite(pnlPct) ? `${pnlPct > 0 ? "+" : ""}${pnlPct.toFixed(2)}%` : "--"; applyTrend(tdPnlPct, trend);
				const tdAlert = document.createElement("td"); tdAlert.className = "dsh-stk-alertCell";
				const hasHigh = Number.isFinite(pos.alertHigh) && pos.alertHigh > 0;
				const hasLow = Number.isFinite(pos.alertLow) && pos.alertLow > 0;
				if (hasHigh || hasLow) {
					const badge = document.createElement("span"); badge.className = "dsh-stk-alertBadge"; badge.dataset.act = "alert"; badge.title = "点击修改/重置盯盘价";
					badge.dataset.state = pos.fired ? "fired" : "armed";
					const parts = [];
					if (hasHigh) parts.push("▲" + Number(pos.alertHigh).toFixed(2));
					if (hasLow) parts.push("▼" + Number(pos.alertLow).toFixed(2));
					badge.textContent = parts.join(" ");
					if (pos.fired) badge.title = "已触发" + (pos.fired === "high" ? "高价" : "低价") + "提醒，点击重置";
					tdAlert.append(badge);
				} else {
					const setBtn = document.createElement("button"); setBtn.type = "button"; setBtn.className = "dsh-stk-btnDanger"; setBtn.dataset.act = "alert"; setBtn.textContent = "\uD83D\uDD14";
					setBtn.title = "设置盯盘价"; tdAlert.append(setBtn);
				}
				const tdOps = document.createElement("td");
				const editBtn = document.createElement("button"); editBtn.type = "button"; editBtn.className = "dsh-stk-btnDanger"; editBtn.dataset.act = "edit"; editBtn.textContent = "改";
				const delBtn = document.createElement("button"); delBtn.type = "button"; delBtn.className = "dsh-stk-btnDanger"; delBtn.dataset.act = "del"; delBtn.textContent = "删";
				tdOps.append(editBtn, delBtn); tr.append(tdName, tdQty, tdCost, tdPrice, tdMv, tdPnl, tdPnlPct, tdAlert, tdOps); tr.dataset.symbol = pos.symbol; posTbody.append(tr);
			}
			const stats = portfolioStats(); posSummary.textContent = "";
			const mvSpan = document.createElement("span"); mvSpan.textContent = `总市值 ${moneyText(stats.totalMv)}`;
			const pnlSpan = document.createElement("span"); pnlSpan.className = "dsh-stk-trend"; pnlSpan.textContent = `总盈亏 ${signedMoneyText(stats.totalPnl)}（${Number.isFinite(stats.totalPnlPct) ? `${stats.totalPnlPct.toFixed(2)}%` : "--"}）`;
			applyTrend(pnlSpan, stats.totalPnl > 0 ? "up" : stats.totalPnl < 0 ? "down" : "flat");
			const detail = document.createElement("span"); detail.className = "dsh-stk-dim"; detail.textContent = `成本 ${moneyText(stats.totalCost)}`;
			posSummary.append(mvSpan, pnlSpan, detail);
		}
		function renderPanelTabs() {
			for (const tab of tabs.querySelectorAll(".dsh-stk-tab")) tab.setAttribute("aria-selected", String(tab.dataset.tab === state.settings.tab));
			for (const section of panelBody.querySelectorAll(".dsh-stk-section")) section.hidden = section.dataset.section !== state.settings.tab;
		}
		function renderAll() { renderTape(); renderChips(); renderPosChip(); renderIndexCells(); renderPnlCell(); renderWatchlist(); renderPositions();
			// 盯盘提醒（一次预警：触发后标记 fired，保留价格，用户重置后重新武装）
			let firedAny = false;
			for (const p of state.positions) {
				const q = quoteOf(p.symbol);
				if (!Number.isFinite(q.price)) continue;
				if (p.fired !== "high" && Number.isFinite(p.alertHigh) && p.alertHigh > 0 && q.price >= p.alertHigh) {
					p.fired = "high"; firedAny = true;
					notifyAlert(q.name || p.symbol, p.symbol, "high", p.alertHigh, q.price);
				}
				if (p.fired !== "low" && Number.isFinite(p.alertLow) && p.alertLow > 0 && q.price <= p.alertLow) {
					p.fired = "low"; firedAny = true;
					notifyAlert(q.name || p.symbol, p.symbol, "low", p.alertLow, q.price);
				}
			}
			if (firedAny) { persistPositions(); renderPositions(); }
			renderAlertStatus(); renderPanelTabs(); }
		// ---- data refresh ----
		const remote = (() => { try { return ctx.get("remote"); } catch { return; } })();
	let quotesInFlight = false;
	let quotesFailureNotified = false;
	/** 统一渲染入口：轮询与 SSE 推送都从这里落地，避免两条路径表现不一致。 */
	const renderQuotes = () => { renderTape(); renderChips(); renderPosChip(); renderIndexCells(); renderPnlCell(); renderWatchlist(); renderPositions(); };
	/** 把一批行情合并进 state.quotes（SSE 只推订阅子集，合并而非覆盖，避免丢已缓存的品种）。 */
	const applyQuotePayload = (list) => {
		if (disposed || !Array.isArray(list)) return;
		const merged = new Map(state.quotes);
		for (const quote of list) if (quote && typeof quote.symbol === "string") merged.set(quote.symbol, quote);
		state.quotes = merged;
		if (list.length > 0) quotesFailureNotified = false;
		renderQuotes();
	};
	const refreshQuotes = async () => {
		if (disposed || quotesInFlight) return;
		// SSE 在线时由推送供数，不再重复打 /quotes（回退后 active=false，这里自动恢复轮询）
		if (quoteStream !== null && quoteStream.active) return;
		quotesInFlight = true;
		try {
			const wanted = wantedSymbolList();
			const quotes = await fetchQuotes(wanted);
			if (disposed) return; state.quotes = new Map(quotes.map((q) => [q.symbol, q]));
			if (quotes.length === 0 && wanted.length > 0) {
				// 全部数据源失败：只提示一次，避免轮询期间反复打扰；恢复后自动复位
				if (!quotesFailureNotified) { quotesFailureNotified = true; toast("行情数据源暂时不可用，稍后自动重试"); }
			} else quotesFailureNotified = false;
			renderQuotes();
		} catch {
		} finally {
			quotesInFlight = false;
		}
	};
	/**
	 * SSE 订阅（带看门狗）。成功则进入推送模式、暂停轮询请求；
	 * 失败/超时则永久回退轮询，并立刻补一次，界面不会停在旧价。
	 */
	quoteStream = createQuoteStream({
		EventSourceCtor: typeof EventSource === "function" ? EventSource : null,
		urlFor: (symbols) => `${STOCK_API_BASE}/stream?symbols=${encodeURIComponent(symbols.join(","))}`,
		onQuotes: (list) => { applyQuotePayload(list); },
		onFallback: () => { refreshQuotes(); },
		watchdogMs: 25000
	});
		const refreshWorkspaces = async () => {
			if (remote === void 0 || disposed) return;
			try { const list = await remote.session.list({}); if (!list.ok) return; if (disposed) return; wsCell.textContent = `工作区 ${list.value.items.length}`; } catch { wsCell.textContent = "工作区 --"; }
		};
		// ---- autocomplete ----
		let acIndex = -1, acResults = [];
		function closeDropdown() { acDropdown.classList.remove("open"); acDropdown.textContent = ""; acIndex = -1; acResults = []; }
		function renderDropdown(results) {
			acDropdown.textContent = ""; acResults = results; acIndex = -1;
			if (results.length === 0) { acDropdown.classList.remove("open"); return; }
			acDropdown.classList.add("open");
			results.forEach((entry, i) => {
				const item = document.createElement("div"); item.className = "dsh-stk-acItem"; item.dataset.index = String(i);
				const code = document.createElement("span"); code.className = "acCode"; code.textContent = entry.sym;
				const name = document.createElement("span"); name.className = "acName"; name.textContent = entry.name;
				const mkt = document.createElement("span"); mkt.className = "acMarket"; mkt.textContent = isUserSymbol(entry.sym) ? entry.mkt + " · 本地" : entry.mkt;
				item.append(code, name, mkt);
				item.onclick = () => { selectSuggestion(entry); };
				acDropdown.append(item);
			});
		}
		function selectSuggestion(entry) { addSymbol(entry.sym, entry); closeDropdown(); wlInput.value = ""; wlInput.focus(); }
	function addSymbol(symbol, entry) {
		const sym = normalizeSymbol(String(symbol));
		// 词典增量：把用户真正加过的品种沉淀下来（在线联想不可用时还能搜到）
		touchSymbol(sym, entry);
		if (!state.watchlist.includes(sym)) { state.watchlist.push(sym); persistWatchlist(); renderWatchlist(); renderTape(); renderChips(); toast(`已加入自选：${sym}`); } else { toast("已在自选中：" + sym); }
		refreshQuotes();
	}
	let suggestTimer = 0, suggestSeq = 0;
	wlInput.addEventListener("input", () => {
		const q = wlInput.value.trim();
		if (q.length < 1) { closeDropdown(); suggestSeq += 1; return; }
		// 词典搜索即时展示
		const dictResults = suggestSymbols(q);
		renderDropdown(dictResults);
		// 宿主导建议 API 搜索（300ms 防抖），补充词典未收录的品种
		// seq 计数器防止慢的旧请求返回后覆盖新输入的结果（乱序竞态）
		clearTimeout(suggestTimer);
		const seq = ++suggestSeq;
		suggestTimer = window.setTimeout(async () => {
			const apiResults = await fetchSuggestions(q);
			if (seq !== suggestSeq || document.activeElement !== wlInput || disposed) return;
			const merged = [...dictResults];
			const seen = new Set(dictResults.map((e) => e.sym));
			for (const r of apiResults) {
				if (!seen.has(r.sym)) { seen.add(r.sym); merged.push({ sym: r.sym, code: r.code, name: r.name, initials: "", mkt: r.mkt }); }
			}
			renderDropdown(merged);
		}, 300);
	});
		wlInput.addEventListener("keydown", (e) => {
			if (e.key === "ArrowDown") { e.preventDefault(); if (acResults.length === 0) return; acIndex = Math.min(acIndex + 1, acResults.length - 1); acDropdown.querySelectorAll(".dsh-stk-acItem").forEach((el, i) => el.setAttribute("aria-selected", String(i === acIndex))); }
			else if (e.key === "ArrowUp") { e.preventDefault(); if (acResults.length === 0) return; acIndex = Math.max(acIndex - 1, -1); acDropdown.querySelectorAll(".dsh-stk-acItem").forEach((el, i) => el.setAttribute("aria-selected", String(i === acIndex))); }
			else if (e.key === "Enter" && acIndex >= 0 && acIndex < acResults.length) { e.preventDefault(); selectSuggestion(acResults[acIndex]); }
			else if (e.key === "Escape") { closeDropdown(); }
		});
		wlInput.addEventListener("blur", () => setTimeout(closeDropdown, 200));
		wlForm.addEventListener("submit", (event) => {
			event.preventDefault();
			const raw = wlInput.value.trim();
			if (raw === "") return;
			const symbol = raw.toUpperCase().startsWith("SH") || raw.toUpperCase().startsWith("SZ") || raw.toUpperCase().startsWith("HK") || raw.toUpperCase().startsWith("US")
				? raw.replace(/^(sh|sz|hk|us)/i, (m) => m.toLowerCase()) : raw;
			addSymbol(symbol); wlInput.value = "";
		});
		wlList.addEventListener("click", (event) => {
			const btn = event.target.closest(".dsh-stk-rowbtn"); const row = event.target.closest(".dsh-stk-wlRow");
			if (!btn || !row) return; const symbol = row.dataset.symbol; const index = state.watchlist.indexOf(symbol);
			if (index < 0) return; const act = btn.dataset.act;
			if (act === "up" && index > 0) { const [it] = state.watchlist.splice(index, 1); state.watchlist.splice(index - 1, 0, it); persistWatchlist(); }
			else if (act === "down" && index < state.watchlist.length - 1) { const [it] = state.watchlist.splice(index, 1); state.watchlist.splice(index + 1, 0, it); persistWatchlist(); }
			else if (act === "remove") { state.watchlist.splice(index, 1); persistWatchlist(); toast(`已移除 ${symbol}`); }
			renderWatchlist(); renderTape(); renderChips();
		});
		const openPosForm = (symbol, qty, cost) => {
			closeDropdownPos();
			const pos = symbol ? state.positions.find((p) => p.symbol === symbol) : void 0;
			iSym.value = symbol ?? ""; iQty.value = qty !== void 0 ? String(qty) : ""; iCost.value = cost !== void 0 ? String(cost) : "";
			iAlertH.value = Number.isFinite(pos?.alertHigh) && pos.alertHigh > 0 ? String(pos.alertHigh) : "";
			iAlertL.value = Number.isFinite(pos?.alertLow) && pos.alertLow > 0 ? String(pos.alertLow) : "";
			posForm.hidden = false; posForm.dataset.mode = symbol ? "edit" : "add"; iSym.focus();
		};
		const closePosForm = () => { closeDropdownPos(); posForm.hidden = true; };
		// positions autocomplete
		let posAcIndex = -1, posAcResults = [];
		function closeDropdownPos() { acDropdownPos.classList.remove("open"); acDropdownPos.textContent = ""; posAcIndex = -1; posAcResults = []; }
		function renderDropdownPos(results) { acDropdownPos.textContent = ""; posAcResults = results; posAcIndex = -1; if (results.length === 0) { acDropdownPos.classList.remove("open"); return; } acDropdownPos.classList.add("open"); results.forEach((entry, i) => { const item = document.createElement("div"); item.className = "dsh-stk-acItem"; item.dataset.index = String(i); const code = document.createElement("span"); code.className = "acCode"; code.textContent = entry.sym; const name = document.createElement("span"); name.className = "acName"; name.textContent = entry.name; const mkt = document.createElement("span"); mkt.className = "acMarket"; mkt.textContent = isUserSymbol(entry.sym) ? entry.mkt + " · 本地" : entry.mkt; item.append(code, name, mkt); item.onclick = () => { iSym.value = entry.sym; touchSymbol(entry.sym, entry); closeDropdownPos(); iSym.focus(); }; acDropdownPos.append(item); }); }
		let posSuggestTimer = 0, posSuggestSeq = 0;
		iSym.addEventListener("input", () => {
			const q = iSym.value.trim();
			if (q.length < 1) { closeDropdownPos(); posSuggestSeq += 1; return; }
			const dictResults = suggestSymbols(q);
			renderDropdownPos(dictResults);
			clearTimeout(posSuggestTimer);
			const seq = ++posSuggestSeq;
			posSuggestTimer = window.setTimeout(async () => {
				const apiResults = await fetchSuggestions(q);
				if (seq !== posSuggestSeq || document.activeElement !== iSym || disposed) return;
				const merged = [...dictResults];
				const seen = new Set(dictResults.map((e) => e.sym));
				for (const r of apiResults) { if (!seen.has(r.sym)) { seen.add(r.sym); merged.push({ sym: r.sym, code: r.code, name: r.name, initials: "", mkt: r.mkt }); } }
				renderDropdownPos(merged);
			}, 300);
		});
		iSym.addEventListener("keydown", (e) => {
			if (e.key === "ArrowDown") { e.preventDefault(); if (posAcResults.length === 0) return; posAcIndex = Math.min(posAcIndex + 1, posAcResults.length - 1); acDropdownPos.querySelectorAll(".dsh-stk-acItem").forEach((el, i) => el.setAttribute("aria-selected", String(i === posAcIndex))); }
			else if (e.key === "ArrowUp") { e.preventDefault(); if (posAcResults.length === 0) return; posAcIndex = Math.max(posAcIndex - 1, -1); acDropdownPos.querySelectorAll(".dsh-stk-acItem").forEach((el, i) => el.setAttribute("aria-selected", String(i === posAcIndex))); }
			else if (e.key === "Enter" && posAcIndex >= 0 && posAcIndex < posAcResults.length) { e.preventDefault(); iSym.value = posAcResults[posAcIndex].sym; closeDropdownPos(); }
			else if (e.key === "Escape") { closeDropdownPos(); }
		});
		iSym.addEventListener("blur", () => setTimeout(closeDropdownPos, 200));
		const submitPosForm = () => {
		const symbol = normalizeSymbol(iSym.value.trim()); const qty = Number(iQty.value); const cost = Number(iCost.value);
			if (symbol === "" || classifyDirectSymbol(symbol) === null) { toast("请填写正确的代码（如 sh600519）"); return; }
			// 持仓里用到的代码同样沉淀进本地词典（手工输入的冷门代码尤其需要）
			touchSymbol(symbol);
			if (!Number.isFinite(qty) || qty <= 0) { toast("数量需为正数"); return; }
			if (!Number.isFinite(cost) || cost < 0) { toast("成本价需为非负数"); return; }
			const alertH = iAlertH.value.trim() === "" ? NaN : Number(iAlertH.value);
			const alertL = iAlertL.value.trim() === "" ? NaN : Number(iAlertL.value);
			if (Number.isFinite(alertH) && alertH <= 0) { toast("盯盘高价需大于 0"); return; }
			if (Number.isFinite(alertL) && alertL <= 0) { toast("盯盘低价需大于 0"); return; }
			if (Number.isFinite(alertH) && Number.isFinite(alertL) && alertL >= alertH) { toast("盯盘低价应低于盯盘高价"); return; }
			const mode = posForm.dataset.mode;
			if (mode === "edit") { const existing = state.positions.find((p) => p.symbol === symbol); if (existing) { existing.qty = qty; existing.cost = cost; existing.alertHigh = alertH; existing.alertLow = alertL; existing.fired = void 0; } else { state.positions.push({ symbol, qty, cost, alertHigh: alertH, alertLow: alertL }); } }
			else { const existing = state.positions.find((p) => p.symbol === symbol); if (existing) { existing.qty = qty; existing.cost = cost; existing.alertHigh = alertH; existing.alertLow = alertL; existing.fired = void 0; toast(`${symbol} 已存在，已更新`); } else { state.positions.push({ symbol, qty, cost, alertHigh: alertH, alertLow: alertL }); } }
			ensureNotifPermission(); persistPositions(); closePosForm(); renderPositions(); renderPnlCell(); renderAlertStatus(); refreshQuotes();
		};
		addPosBtn.addEventListener("click", () => openPosForm());
		savePosBtn.addEventListener("click", submitPosForm);
		cancelPosBtn.addEventListener("click", closePosForm);
		posForm.addEventListener("keydown", (event) => { if (event.key === "Enter" && event.target instanceof HTMLInputElement) { event.preventDefault(); submitPosForm(); } });
		posTable.addEventListener("click", (event) => {
			const tr = event.target.closest("tr");
			if (!tr) return; const symbol = tr.dataset.symbol;
			const btn = event.target.closest(".dsh-stk-btnDanger");
			if (btn) {
				const act = btn.dataset.act;
				if (act === "edit") { const pos = state.positions.find((p) => p.symbol === symbol); if (pos) openPosForm(pos.symbol, pos.qty, pos.cost); }
				else if (act === "del") { state.positions = state.positions.filter((p) => p.symbol !== symbol); persistPositions(); renderPositions(); renderPnlCell(); toast(`已删除持仓 ${symbol}`); }
				return;
			}
			const alertEl = event.target.closest("[data-act='alert']");
			if (alertEl) openAlertPopup(symbol);
		});
		refreshSelect.addEventListener("change", () => {
			const next = Number(refreshSelect.value);
			writeConfig("refreshMs", next);
			startTimers(); toast(`刷新间隔 ${next / 1000} 秒`);
		});
		tapeCheck.addEventListener("change", () => { writeConfig("showTape", tapeCheck.checked); renderTape(); });
		clearWlBtn.addEventListener("click", () => { armButton(clearWlBtn, "清空自选", () => { state.watchlist = []; persistWatchlist(); renderWatchlist(); renderTape(); renderChips(); toast("已清空自选"); }); });
		clearPosBtn.addEventListener("click", () => { armButton(clearPosBtn, "清空持仓", () => { state.positions = []; persistPositions(); renderPositions(); renderPnlCell(); toast("已清空持仓"); }); });
		// panel interactions
		const showPanel = (show) => { state.settings.showPanel = show; panel.hidden = !show; persistSettings(); };
		toggleBtn.addEventListener("click", () => { state.settings.tab = "watchlist"; showPanel(panel.hidden); });
		setBtn.addEventListener("click", () => { state.settings.tab = "settings"; showPanel(true); });
		// 拖动伸缩条：鼠标拖动调整面板高度，结果持久化
		let dragActive = false;
		function startDrag(initialY) {
			dragActive = true;
			dragbar.dataset.dragging = "";
			const startH = panel.offsetHeight;
			const startY = initialY;
			function onMove(e) {
				if (!dragActive) return;
				const dy = startY - e.clientY;
				const nh = Math.min(Math.max(startH + dy, 260), window.innerHeight - 150);
				panel.style.height = nh + "px";
				panel.style.maxHeight = "none";
				panel.style.width = "";
				panel.style.resize = "";
			}
			function onUp() {
				dragActive = false;
				delete dragbar.dataset.dragging;
				document.removeEventListener("mousemove", onMove);
				document.removeEventListener("mouseup", onUp);
				try { localStorage.setItem(PANEL_HEIGHT_KEY, panel.style.height); } catch {}
			}
			document.addEventListener("mousemove", onMove);
			document.addEventListener("mouseup", onUp);
		}
		dragbar.addEventListener("mousedown", (e) => { if (e.button === 0) { e.preventDefault(); startDrag(e.clientY); } });
		// 恢复持久化的面板高度
		try { const saved = localStorage.getItem(PANEL_HEIGHT_KEY); if (saved) { panel.style.height = saved; panel.style.maxHeight = "none"; } } catch {}
		closeBtn.addEventListener("click", () => showPanel(false));
		tabs.addEventListener("click", (event) => { const tab = event.target.closest(".dsh-stk-tab"); if (!tab) return; state.settings.tab = tab.dataset.tab; persistSettings(); renderPanelTabs(); });
		// ---- stock popup（点击跑马灯查看个股 K 线） ----
	let popupEl = null, popupKeydown = null, popupResize = null, popupSeq = 0;
	function closeStockPopup() {
		popupSeq += 1;
		if (popupEl !== null) { popupEl.remove(); popupEl = null; }
		if (popupKeydown !== null) { document.removeEventListener("keydown", popupKeydown); popupKeydown = null; }
		if (popupResize !== null) { window.removeEventListener("resize", popupResize); popupResize = null; }
	}
	function openStockPopup(symbol) {
		if (disposed) return;
		const sym = normalizeSymbol(String(symbol));
		if (sym === "" || classifyDirectSymbol(sym) === null) { toast("无法识别的代码：" + sym); return; }
		closeStockPopup();
		// seq 守卫：快速切换/关闭后，迟到的旧请求不覆盖新弹窗
		const seq = ++popupSeq;
		const quote = quoteOf(sym);
		const backdrop = document.createElement("div"); backdrop.className = "dsh-stk-modal";
		const card = document.createElement("div"); card.className = "dsh-stk-modalCard";
		const head = document.createElement("div"); head.className = "dsh-stk-modalHead";
		const nameEl = document.createElement("span"); nameEl.className = "dsh-stk-modalName"; nameEl.textContent = quote.name !== "" && quote.name !== sym ? quote.name : sym;
		const symEl = document.createElement("span"); symEl.className = "dsh-stk-modalSym"; symEl.textContent = sym;
		const qline = document.createElement("span"); qline.className = "dsh-stk-modalQuote";
		const priceEl = document.createElement("span"); priceEl.textContent = priceText(quote.price);
		const chgEl = document.createElement("span"); const trend = trendOf(quote); chgEl.dataset.trend = trend;
		chgEl.textContent = `${trend === "up" ? "▲" : trend === "down" ? "▼" : ""}${pctText(trend, quote.changePct)}`;
		const closeBtn = document.createElement("button"); closeBtn.type = "button"; closeBtn.className = "dsh-stk-modalClose"; closeBtn.title = "关闭 (Esc)"; closeBtn.textContent = "✕";
		qline.append(priceEl, chgEl);
		const periodBtns = document.createElement("div"); periodBtns.className = "dsh-stk-modalPeriods";
		const PERIODS = [["minute", "分时"], ["day", "日K"], ["week", "周K"], ["month", "月K"]];
		let currentPeriod = "minute";
		for (const [id, label] of PERIODS) {
			const btn = document.createElement("button"); btn.dataset.period = id; btn.textContent = label;
			if (id === currentPeriod) btn.dataset.active = "";
			btn.addEventListener("click", () => {
				if (id === currentPeriod) return;
				currentPeriod = id;
				periodBtns.querySelectorAll("button").forEach((b) => { if (b.dataset.period === id) b.dataset.active = ""; else delete b.dataset.active; });
				load();
			});
			periodBtns.append(btn);
		}
		head.append(nameEl, symEl, periodBtns, qline, closeBtn);
		const bodyBox = document.createElement("div"); bodyBox.className = "dsh-stk-modalBody";
		const canvas = document.createElement("canvas");
		const msg = document.createElement("div"); msg.className = "dsh-stk-modalMsg";
		const msgLine = document.createElement("div"); msgLine.textContent = "加载K线中…";
		msg.append(msgLine);
		bodyBox.append(canvas, msg);
		const foot = document.createElement("div"); foot.className = "dsh-stk-modalFoot";
		const resizeHandle = document.createElement("div"); resizeHandle.className = "dsh-stk-modalResize"; resizeHandle.title = "拖拽调整大小";
		card.append(head, bodyBox, foot, resizeHandle);
		// 恢复持久化大小
		const MODAL_SIZE_KEY = "dsh.stock.modalSize.v1";
		try { const saved = localStorage.getItem(MODAL_SIZE_KEY); if (saved) { const ps = JSON.parse(saved); if (typeof ps.w === "number" && typeof ps.h === "number") { card.style.width = ps.w + "px"; card.style.height = ps.h + "px"; card.dataset.size = "1"; } } } catch {}
		// 拖拽调整大小
		let resizeStart = null;
		function startResize(e) {
			if (e.button !== 0) return;
			e.preventDefault(); e.stopPropagation();
			const rect = card.getBoundingClientRect();
			resizeStart = { x: e.clientX, y: e.clientY, w: rect.width, h: rect.height };
			card.dataset.size = "1";
			function onMove(e2) {
				if (!resizeStart) return;
				const nw = Math.max(360, resizeStart.w + e2.clientX - resizeStart.x);
				const nh = Math.max(240, resizeStart.h + e2.clientY - resizeStart.y);
				card.style.width = Math.min(nw, window.innerWidth - 48) + "px";
				card.style.height = Math.min(nh, window.innerHeight - 96) + "px";
				if (window.redraw) window.redraw();
			}
			function onUp() {
				resizeStart = null;
				document.removeEventListener("mousemove", onMove);
				document.removeEventListener("mouseup", onUp);
				try { localStorage.setItem(MODAL_SIZE_KEY, JSON.stringify({ w: card.offsetWidth, h: card.offsetHeight })); } catch {}
			}
			document.addEventListener("mousemove", onMove);
			document.addEventListener("mouseup", onUp);
		}
		resizeHandle.addEventListener("mousedown", startResize);
		backdrop.append(card);
		document.body.append(backdrop);
		popupEl = backdrop;
		let barsCache = null;
		let minuteCache = null;
		let minuteHover = -1;
		// 可视窗口（缩放/平移）：start=起始索引, count=可见根数, hover=悬浮bar绝对索引
		let popupView = { start: 0, count: 0, hover: -1 };
		let popupDrag = null;
		popupKeydown = (event) => { if (event.key === "Escape") { event.stopPropagation(); closeStockPopup(); } };
		document.addEventListener("keydown", popupKeydown);
		const redraw = () => {
			if (popupEl !== backdrop || canvas.clientWidth <= 0) return;
			if (currentPeriod === "minute") { if (minuteCache !== null) drawMinuteChart(canvas, minuteCache, minuteHover); return; }
			if (barsCache !== null) { if (popupView.count === 0) popupView.count = barsCache.length; if (popupView.hover < 0) popupView.hover = barsCache.length - 1; drawKlineChart(canvas, barsCache, popupView, popupView.hover); }
		};
		popupResize = redraw;
		window.addEventListener("resize", popupResize);
		backdrop.addEventListener("click", (event) => { if (event.target === backdrop) closeStockPopup(); });
		closeBtn.addEventListener("click", closeStockPopup);
		// 滚轮缩放（锚点缩放：鼠标所在bar保持不动；分时为整日视图，不支持缩放）
		canvas.addEventListener("wheel", (event) => {
			if (currentPeriod === "minute" || barsCache === null || popupEl !== backdrop) return;
			event.preventDefault();
			const rect = canvas.getBoundingClientRect();
			const L = klineLayout(canvas, barsCache, popupView);
			const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left - L.padL) / L.plotW));
			const oldCount = popupView.count;
			let newCount = event.deltaY < 0 ? oldCount * 0.82 : oldCount * 1.2;
			newCount = Math.round(Math.max(20, Math.min(barsCache.length, newCount)));
			if (newCount === oldCount) return;
			const anchor = popupView.start + Math.max(0, Math.min(oldCount, ratio * oldCount));
			popupView.start = Math.round(Math.max(0, Math.min(barsCache.length - newCount, anchor - ratio * newCount)));
			popupView.count = newCount;
			redraw();
		}, { passive: false });
		// 拖拽平移（K线）+ 十字光标（K线 hover / 分时 hover 共用）
		canvas.addEventListener("mousedown", (event) => { if (currentPeriod === "minute" || barsCache === null) return; popupDrag = { x: event.clientX, start0: popupView.start }; canvas.style.cursor = "grabbing"; });
		window.addEventListener("mousemove", (event) => {
			if (popupEl !== backdrop) return;
			if (currentPeriod === "minute") {
				if (minuteCache === null) return;
				const rect = canvas.getBoundingClientRect();
				const L = minuteLayout(canvas);
				const plotW = L.cssW - L.padL - L.padR;
				const i = Math.floor((event.clientX - rect.left - L.padL) / plotW * (minuteCache.points.length - 1));
				const h = (i >= 0 && i < minuteCache.points.length) ? i : -1;
				if (h !== minuteHover) { minuteHover = h; redraw(); }
				return;
			}
			if (barsCache === null) return;
			if (popupDrag !== null) {
				const rect = canvas.getBoundingClientRect();
				const L = klineLayout(canvas, barsCache, popupView);
				const dIdx = Math.round((event.clientX - popupDrag.x) / L.step);
				popupView.start = Math.max(0, Math.min(barsCache.length - popupView.count, popupDrag.start0 - dIdx));
				redraw();
			} else {
				const rect = canvas.getBoundingClientRect();
				const L = klineLayout(canvas, barsCache, popupView);
				const i = Math.floor((event.clientX - rect.left - L.padL) / L.step);
				const h = (i >= 0 && i < L.count) ? L.start + i : -1;
				if (h !== popupView.hover) { popupView.hover = h; redraw(); }
			}
		});
		window.addEventListener("mouseup", () => { if (popupDrag !== null) { popupDrag = null; canvas.style.cursor = ""; } });
		canvas.addEventListener("mouseleave", () => { const dirty = popupView.hover !== -1 || minuteHover !== -1; popupView.hover = -1; minuteHover = -1; if (dirty) redraw(); });
		const showMsg = (text, retry) => {
			msg.textContent = ""; msgLine.textContent = text; msg.append(msgLine);
			if (retry) { const btn = document.createElement("button"); btn.type = "button"; btn.className = "dsh-stk-btn"; btn.textContent = "重试"; btn.addEventListener("click", () => { load(); }); msg.append(btn); }
		};
		const load = async () => {
			if (disposed) return;
			if (currentPeriod === "minute") {
				msg.style.display = ""; showMsg("加载分时中…", false);
				try {
					const md = await fetchMinute(sym);
					if (disposed || seq !== popupSeq || popupEl !== backdrop) return;
					minuteCache = md; minuteHover = -1;
					msg.style.display = "none";
					redraw();
					const n = md.points.length;
					const last = md.points[n - 1];
					const rangePct = Number.isFinite(md.prevClose) && md.prevClose > 0 ? (last.p / md.prevClose - 1) * 100 : NaN;
					const mk = (text, color) => { const s = document.createElement("span"); if (color) s.style.color = color; s.textContent = text; return s; };
					foot.textContent = "";
					foot.append(
						mk(`分时 ${n}点`),
						mk(Number.isFinite(rangePct) ? `较昨收 ${rangePct > 0 ? "+" : ""}${rangePct.toFixed(2)}%` : "较昨收 --")
					);
				} catch (error) {
					if (disposed || seq !== popupSeq || popupEl !== backdrop) return;
					const reason = error instanceof Error ? error.message : "error";
					msg.style.display = "";
					showMsg(`${sym}：分时加载失败（${reason}）`, true);
				}
				return;
			}
			msg.style.display = ""; showMsg("加载K线中…", false);
			try {
				const reqCount = currentPeriod === "day" ? 120 : 320;
		let bars = await fetchKline(sym, reqCount, currentPeriod);
		bars = aggregateToPeriod(bars, currentPeriod);
		if (bars.length === 0) throw new Error("kline-empty");
				if (disposed || seq !== popupSeq || popupEl !== backdrop) return;
				// 从实时行情拼今日 K 线柱（如果与最后一根日期不同则 append，否则更新）
				const q = quoteOf(sym);
				const todayStr = new Date().toISOString().slice(0, 10);
				const lastBar = bars.length > 0 ? bars[bars.length - 1] : null;
				// 开盘前/停牌期 quotes 可能返回 price=0/open=0，零柱会把价格轴压扁成一条线；
				// 要求两者均 > 0 才允许合并今日柱（吸收另一开发线 v1.7.2 的修复）
				if (Number.isFinite(q.open) && Number.isFinite(q.price) && q.open > 0 && q.price > 0) {
					const tb = { t: todayStr, o: q.open, h: Math.max(q.high, q.price, q.open, q.low), l: Math.min(q.low, q.price, q.open, q.high), c: q.price, v: q.volume || 0 };
					if (lastBar && lastBar.t === todayStr) {
						lastBar.h = Math.max(lastBar.h, tb.h);
						lastBar.l = Math.min(lastBar.l, tb.l);
						lastBar.c = tb.c;
						if (tb.v > 0) lastBar.v = tb.v;
					} else {
						bars.push(tb);
					}
				}
							barsCache = bars;
				msg.style.display = "none";
				popupView.start = 0; popupView.count = bars.length; popupView.hover = bars.length - 1;
				redraw();
				// footer：根数 / 区间涨跌 / MA 图例
				const first = bars[0], last = bars[bars.length - 1];
				const rangePct = first.c > 0 ? (last.c / first.c - 1) * 100 : NaN;
				const mk = (text, color) => { const s = document.createElement("span"); if (color) s.style.color = color; s.textContent = text; return s; };
				foot.textContent = "";
				foot.append(
					mk((currentPeriod === "week" ? "周K" : currentPeriod === "month" ? "月K" : "日K") + " " + bars.length + " 根"),
					mk(Number.isFinite(rangePct) ? `区间 ${rangePct > 0 ? "+" : ""}${rangePct.toFixed(2)}%` : "区间 --"),
					mk("MA5", "#c08a35"),
					mk("MA10", "#4a7ede")
				);
			} catch (error) {
				if (disposed || seq !== popupSeq || popupEl !== backdrop) return;
				const reason = error instanceof Error ? error.message : "error";
				msg.style.display = "";
				showMsg(reason === "kline-unsupported-symbol" ? `${sym}：该品种（外汇）暂无K线数据源` : `${sym}：K线加载失败（${reason}）`, true);
			}
		};
		load();
	}
	tape.addEventListener("click", (event) => {
		const target = event.target instanceof Element ? event.target : null;
		const item = target !== null ? target.closest(".dsh-stk-tapeItem") : null;
		if (item === null) return;
		openStockPopup(String(item.dataset.symbol ?? ""));
	});
	// ---- 盯盘弹窗 ----
	let alertPopupEl = null, alertPopupKeydown = null;
	function closeAlertPopup() {
		if (alertPopupEl !== null) { alertPopupEl.remove(); alertPopupEl = null; }
		if (alertPopupKeydown !== null) { document.removeEventListener("keydown", alertPopupKeydown); alertPopupKeydown = null; }
	}
	function openAlertPopup(symbol) {
		if (disposed) return;
		const pos = state.positions.find((p) => p.symbol === symbol);
		if (pos === void 0) return;
		closeAlertPopup();
		const backdrop = document.createElement("div"); backdrop.className = "dsh-stk-modal dsh-stk-alertModal";
		const card = document.createElement("div"); card.className = "dsh-stk-alertCard";
		const head = document.createElement("div"); head.className = "dsh-stk-modalHead";
		const q0 = state.quotes.get(symbol);
		const nameEl = document.createElement("span"); nameEl.className = "dsh-stk-modalName";
		nameEl.textContent = q0 && q0.name && q0.name !== symbol ? q0.name : symbol;
		const symEl = document.createElement("span"); symEl.className = "dsh-stk-modalSym"; symEl.textContent = symbol;
		const closeBtn = document.createElement("button"); closeBtn.type = "button"; closeBtn.className = "dsh-stk-modalClose"; closeBtn.title = "关闭 (Esc)"; closeBtn.textContent = "✕";
		head.append(nameEl, symEl, closeBtn);
		const bodyBox = document.createElement("div"); bodyBox.className = "dsh-stk-alertBody";
		const rowHigh = document.createElement("div"); rowHigh.className = "dsh-stk-formrow";
		const lHigh = document.createElement("label"); lHigh.textContent = "盯盘高价"; lHigh.style.width = "58px";
		const iHigh = document.createElement("input"); iHigh.type = "number"; iHigh.min = "0"; iHigh.step = "any"; iHigh.placeholder = "现价≥此价提醒";
		iHigh.value = Number.isFinite(pos.alertHigh) && pos.alertHigh > 0 ? String(pos.alertHigh) : "";
		rowHigh.append(lHigh, iHigh);
		const rowLow = document.createElement("div"); rowLow.className = "dsh-stk-formrow";
		const lLow = document.createElement("label"); lLow.textContent = "盯盘低价"; lLow.style.width = "58px";
		const iLow = document.createElement("input"); iLow.type = "number"; iLow.min = "0"; iLow.step = "any"; iLow.placeholder = "现价≤此价提醒";
		iLow.value = Number.isFinite(pos.alertLow) && pos.alertLow > 0 ? String(pos.alertLow) : "";
		rowLow.append(lLow, iLow);
		const hint = document.createElement("div"); hint.className = "dsh-stk-alertHint";
		hint.textContent = pos.fired ? `已触发${pos.fired === "high" ? "高价" : "低价"}提醒，重新保存后重新武装。` : "留空表示不设该方向提醒；触发一次后需重置。";
		const foot = document.createElement("div"); foot.className = "dsh-stk-alertFoot";
		const saveBtn = document.createElement("button"); saveBtn.type = "button"; saveBtn.className = "dsh-stk-btn dsh-stk-btnPrimary"; saveBtn.textContent = "保存";
		const clearBtn = document.createElement("button"); clearBtn.type = "button"; clearBtn.className = "dsh-stk-btn dsh-stk-btnDanger"; clearBtn.textContent = "清除提醒";
		const cancelBtn = document.createElement("button"); cancelBtn.type = "button"; cancelBtn.className = "dsh-stk-btn"; cancelBtn.textContent = "取消";
		foot.append(saveBtn, clearBtn, cancelBtn);
		bodyBox.append(rowHigh, rowLow, hint);
		card.append(head, bodyBox, foot);
		backdrop.append(card);
		document.body.append(backdrop);
		alertPopupEl = backdrop;
		const close = () => { closeAlertPopup(); };
		alertPopupKeydown = (event) => { if (event.key === "Escape") { event.stopPropagation(); closeAlertPopup(); } };
		document.addEventListener("keydown", alertPopupKeydown);
		backdrop.addEventListener("click", (event) => { if (event.target === backdrop) closeAlertPopup(); });
		closeBtn.addEventListener("click", close);
		cancelBtn.addEventListener("click", close);
		const save = () => {
			const hv = iHigh.value.trim(), lv = iLow.value.trim();
			const alertHigh = hv === "" ? NaN : Number(hv);
			const alertLow = lv === "" ? NaN : Number(lv);
			if (hv !== "" && (!Number.isFinite(alertHigh) || alertHigh <= 0)) { toast("盯盘高价需大于 0"); return; }
			if (lv !== "" && (!Number.isFinite(alertLow) || alertLow <= 0)) { toast("盯盘低价需大于 0"); return; }
			if (Number.isFinite(alertHigh) && Number.isFinite(alertLow) && alertLow >= alertHigh) { toast("盯盘低价应低于盯盘高价"); return; }
			pos.alertHigh = alertHigh;
			pos.alertLow = alertLow;
			pos.fired = void 0;
			persistPositions(); renderPositions(); renderAlertStatus();
			ensureNotifPermission();
			toast(Number.isFinite(alertHigh) || Number.isFinite(alertLow) ? "已保存盯盘提醒" : "已清除盯盘提醒");
			closeAlertPopup();
		};
		saveBtn.addEventListener("click", save);
		clearBtn.addEventListener("click", () => { iHigh.value = ""; iLow.value = ""; save(); });
	}
	// ---- boot ----
	// setTimeout 链式调度（而非 setInterval）：上一次请求完成后再排下一次，
	// 慢响应不会堆叠并发；改刷新间隔/设置卡变更时可安全重排。
	let quotesTimer = 0, sessionTimer = 0, workspacesTimer = 0;
	function startTimers() {
		if (disposed) return;
		clearTimeout(quotesTimer);
		quotesTimer = window.setTimeout(tickQuotes, state.settings.refreshMs);
	}
	async function tickQuotes() {
		if (disposed) return;
		// refreshQuotes 内部会判断 SSE 是否在线，这里只管节奏
		if (!document.hidden) await refreshQuotes();
		startTimers();
	}
	const onVisibilityChange = () => { if (!document.hidden && !disposed) refreshQuotes(); };
	const onSettingsChanged = () => {
		startTimers(); renderTape(); renderTitle();
		// 外部（系统设置页）改配置后，面板内控件同步显示
		try {
			refreshSelect.value = String(state.settings.refreshMs);
			tapeCheck.checked = state.settings.showTape === true;
		} catch {}
	};
	document.addEventListener("visibilitychange", onVisibilityChange);
	// 窗口宽度变化时重新自适应标题栏持仓显示
	let resizeRaf = 0;
	const onWindowResize = () => {
		if (disposed) return;
		cancelAnimationFrame(resizeRaf);
		resizeRaf = requestAnimationFrame(() => { if (!disposed) renderPosChip(); });
	};
	window.addEventListener("resize", onWindowResize);
	window.addEventListener("dsh-stock:settings", onSettingsChanged);
	sessionTimer = setInterval(() => renderSessions(new Date()), SESSION_REFRESH_MS);
	workspacesTimer = setInterval(() => { refreshWorkspaces(); }, WORKSPACES_REFRESH_MS);
	renderSessions(new Date());
	renderAll();
	// 先尝试 SSE 推送；EventSource 不可用或被拒时立即回落到轮询
	if (!quoteStream.start(wantedSymbolList())) refreshQuotes();
	startTimers(); refreshWorkspaces();
	ctx.effect(() => () => {
		disposed = true;
		closeStockPopup();
		closeAlertPopup();
		clearTimeout(quotesTimer); clearInterval(sessionTimer); clearInterval(workspacesTimer);
		if (quoteStream !== null) { try { quoteStream.dispose(); } catch {} }
		clearTimeout(state.toastTimer); clearTimeout(suggestTimer); clearTimeout(armTimer);
		document.removeEventListener("visibilitychange", onVisibilityChange);
		window.removeEventListener("dsh-stock:settings", onSettingsChanged);
		window.removeEventListener("resize", onWindowResize);
			if (state.configUnsub) { try { state.configUnsub(); } catch {} state.configUnsub = null; }
			delete body.dataset.dshStock; titlebar.remove(); tape.remove(); statusbar.remove(); panel.remove();
			const toastEl = document.querySelector(".dsh-stk-toast"); if (toastEl) toastEl.remove(); favicon.remove();
			if (document.title === skinTitle()) document.title = originalTitle;
			document.querySelectorAll("style[data-plugin-css=" + JSON.stringify(tagId) + "]").forEach((tag) => tag.remove());
		}, "ui-skin-stock: stock terminal chrome");
	}
	//#endregion
	exports.apply = apply;
	exports.inject = ["slots"];
	return module.exports;
	}
});

//# sourceMappingURL=client.js.map