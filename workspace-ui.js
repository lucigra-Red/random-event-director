import { indexed, indexProgress } from './story-index.js';
import { sceneDetail } from './major-events.js';
import { settingsPages } from './settings-pages.js';
import { failureNotice } from './generation-errors.js';
import { setupTour } from './setup-tour.js';
import { missingConnectionField } from './connections.js';
import { reports } from './ai-output.js';
import { mountOutputView } from './output-view.js';
import { mountDiagnosticsUI } from './diagnostics-ui.js';
import { makeDraggable, placeWidget, visibleViewport } from './window-placement.js';
import { PERSONAS, PERSONA_PREFERENCES_KEY, discussionPersona, normalizePersona } from './personas.js';
import { mountUpdateUI } from './update-ui.js';
import { CURRENT_VERSION } from './updates.js';
import { foldSettingsHelp } from './settings-layout.js';
import { linked } from './doupo.js';
import { createDice } from './projection-dice.js';
import { playArrival } from './event-arrival.js';
const WORKSPACE_KEY = 'random_event_director_workspace_ui_v1';
const WINDOW_SIZES = new Set(['small', 'medium', 'large']);
const STORY_PROGRESS_DURATION = 7000;

export function mountWorkspace(director, context, settings, settingsHost, doc = document) {
    doc.querySelector('#red_director_window')?.remove(); doc.querySelector('#red_director_entry')?.remove();
    doc.querySelector('#red_director_dice_dock')?.remove();
    doc.querySelector('#red_director_story_cue')?.remove();
    doc.querySelector('#red_director_event_window')?.remove();
    const window = doc.createElement('section');
    window.id = 'red_director_window'; window.className = 'red-window'; window.hidden = true;
    window.setAttribute('role', 'dialog'); window.setAttribute('aria-label', '导演系统-初月');
    window.innerHTML = `<header class="red-window-head"><div class="red-window-title"><span class="red-moon" aria-hidden="true">☾</span><div><strong>初月</strong><small>先聊想法，再决定下一幕</small></div></div>
      <div class="red-window-tools"><div class="red-size-switch" role="group" aria-label="窗口大小"><button type="button" data-size="large" aria-label="大窗口" aria-pressed="false">大</button><button type="button" data-size="medium" aria-label="中窗口" aria-pressed="true">中</button><button type="button" data-size="small" aria-label="小窗口" aria-pressed="false">小</button></div><button type="button" data-window="maximize" aria-label="放大窗口" title="放大 / 还原">⛶</button><button type="button" data-window="close" aria-label="关闭导演窗口" title="关闭">×</button></div></header>
      <nav class="red-tabs" aria-label="导演系统页面"><button type="button" data-view="chat" aria-pressed="true">剧情讨论</button><button type="button" data-view="events" aria-pressed="false">随机事件</button><button type="button" data-view="pool" aria-pressed="false">事件池</button><button type="button" data-view="settings" aria-pressed="false">设置</button><button type="button" data-view="logs" aria-pressed="false">诊断日志</button></nav><div class="red-owner" data-window-role="owner"></div>
      <div class="red-chat-view" data-page="chat"><div class="red-persona-chatbar"><small data-window-role="persona-hint"></small><label>聊天人设 <select data-window-role="persona" aria-label="小窗聊天人设"></select></label></div><div class="red-guide-status" data-window-role="guide-status"></div>
        <div class="red-transcript" data-window-role="messages" role="log" aria-label="导演讨论记录" aria-live="polite"></div>
        <div class="red-proposal" data-window-role="proposal" hidden><div class="red-summary-card"><header class="red-brief-header"><strong>本次剧情构想</strong><button type="button" data-window="edit-brief" aria-label="编辑剧情构想">✎</button></header><p data-window-role="summary" class="red-brief-text"></p><button type="button" data-window="expand-brief" hidden>展开全文</button><div data-window-role="brief-editor" hidden><textarea rows="6" aria-label="剧情构想"></textarea><div class="red-window-actions"><button type="button" data-window="save-brief">保存</button><button type="button" data-window="cancel-brief">取消编辑</button></div></div></div><div class="red-window-actions"><button type="button" data-window="accept">确认应用</button><button type="button" data-window="reject">不应用</button></div></div>
        <div class="red-discussion-notice"><p class="red-window-notice" data-window-role="notice" role="status"></p><button type="button" data-window="retry-chat" aria-label="重试回复" title="重试回复" hidden><span aria-hidden="true">↻</span></button></div>
        <div class="red-composer"><textarea rows="2" maxlength="4000" aria-label="导演讨论输入" placeholder="说说你想要的方向…\nEnter 发送，Shift+Enter 换行"></textarea><button type="button" data-window="send" aria-label="发送导演讨论">发送</button><button type="button" data-window="stop" hidden>停止</button></div>
        <footer class="red-chat-footer"><button type="button" data-window="clear">清空讨论记录</button><small>仅当前聊天 · 确认后只影响一次事件</small></footer>
      </div><div class="red-events-view" data-page="events" hidden>
        <div class="red-quick-row">
          <label class="red-event-toggle"><input type="checkbox" data-window-role="enable-events">开启随机事件</label>
          <button type="button" class="red-pool-link" data-view="pool">事件池 <span data-window-role="event-count"></span> ›</button>
        </div>
        <article class="red-event-card">
          <div class="red-lunar" aria-hidden="true"><span>☽ ◗ ● ◖ ☾</span><svg viewBox="0 0 92 45" width="82" height="40" fill="none" stroke="currentColor" stroke-width="1.15"><path d="M2 31H90M19 35H73M29 39H63M40 43H52M29 31a17 17 0 0 1 34 0" /><path d="M67 31L75 31 M66.28444235207044 25.564800052847065L69.18221983093764 24.788342917539502 M64.18653347947321 20.5L66.78460969082653 19 M60.8492424049175 16.150757595082503L66.50609665440987 10.493903345590123 M56.5 12.813466520526788L58 10.215390309173472 M51.43519994715294 10.715557647929565L52.2116570824605 7.81778016906236 M46 10L46 2 M40.56480005284707 10.715557647929565L39.7883429175395 7.81778016906236 M35.50000000000001 12.813466520526788L34.00000000000001 10.215390309173472 M31.150757595082503 16.150757595082503L25.493903345590123 10.49390334559012 M27.813466520526788 20.5L25.215390309173472 19 M25.715557647929568 25.56480005284706L22.817780169062363 24.788342917539495 M25 30.999999999999996L17 30.999999999999996"/><path fill="currentColor" stroke="none" d="M32 30a14 14 0 0 1 28 0Z"/></svg></div>
          <div class="red-event-card-label" data-window-role="event-label"></div>
          <h3 data-window-role="event-title"></h3>
          <p data-window-role="event-hint"></p>
          <details data-window-role="event-reveal" hidden><summary>查看事件内容</summary><p data-window-role="event-content"></p></details>
          <button type="button" data-window="confirm-event" hidden>确认并推进</button>
        </article>
        <aside class="red-major-status" data-major-card hidden><small>事件进度</small><strong data-major-role="title"></strong><span data-major-role="turns"></span><button type="button" data-window="end-major">结束当前事件</button></aside>
        <p class="red-event-notice" data-window-role="event-notice" role="status"></p>
        <div class="red-event-actions">
          <button type="button" data-window="reroll">点击投掷</button>
          <div class="red-quick-row">
            <button type="button" class="red-dice-button" data-window="roll" aria-label="打开骰子小窗"><canvas width="528" height="500" aria-hidden="true"></canvas><span data-window-role="dice-label"></span></button>
            <button type="button" data-view="settings"><small data-window-role="event-trigger-label"></small> <span data-window-role="event-probability"></span></button>
            <button type="button" data-window="prepare-pool">更新事件池</button>
          </div>
        </div>
        <details class="red-event-info"><summary>最近触发 · <span data-window-role="event-recent"></span></summary><small class="red-event-footnote"></small></details>
      </div><div class="red-pool-view" data-page="pool" hidden><div class="red-page-heading"><span class="red-eyebrow">当前聊天 · 可能剧透</span><h2>完整事件池</h2><p data-window-role="pool-count"></p><div class="red-window-actions"><button type="button" data-window="regenerate-pool">更新事件池</button></div></div><p class="red-help">更新成功后替换候选，保留已抽取事件。</p><p class="red-event-notice" data-window-role="pool-notice" role="status"></p><div data-window-role="pool-list"></div><button type="button" data-view="events">返回随机事件</button></div><div class="red-settings-view" data-page="settings" hidden><div class="red-page-heading"><span class="red-eyebrow">让初月更懂你的故事</span><h2>导演设置</h2><button type="button" class="menu_button" data-tour-start>新手引导</button></div><p class="red-settings-intro">配置副 AI、预设与随机事件。API 连接和预设库可共用，当前聊天的选择独立保存。</p></div><div class="red-diagnostics-view" data-page="logs" hidden></div>`;
    const diceDock = doc.createElement('div'); diceDock.id = 'red_director_dice_dock';
    diceDock.innerHTML = `<aside id="red_director_dock_status" class="red-major-status" data-major-card hidden aria-labelledby="red_director_dock_status_label">
        <button type="button" class="red-track-head" aria-expanded="false"><small id="red_director_dock_status_label"></small><span data-major-role="turns"></span><strong data-major-role="title"></strong></button>
        <p class="red-story-card-hook" hidden></p><button type="button" data-major-action="end" hidden>结束当前事件</button>
        <div class="red-story-countdown" hidden aria-hidden="true"><span></span></div>
        </aside>
        <button type="button" class="red-story-progress-toggle" hidden aria-controls="red_director_dock_status" aria-expanded="false" aria-label="查看剧情进度"><span aria-hidden="true">☾</span><b></b></button>
        <button type="button" class="red-floating-die" aria-label="打开骰子小窗"><canvas width="160" height="160" aria-hidden="true"></canvas></button><span class="red-dice-feedback" role="status" aria-live="polite"></span>`;
    const storyCue = doc.createElement('button'); storyCue.id = 'red_director_story_cue'; storyCue.hidden = true;
    storyCue.type = 'button';
    storyCue.innerHTML = '<canvas width="640" height="368" aria-hidden="true"></canvas>';
    const eventWindow = doc.createElement('section'); eventWindow.id = 'red_director_event_window'; eventWindow.hidden = true;
    eventWindow.setAttribute('role', 'dialog'); eventWindow.setAttribute('aria-label', '本轮随机事件');
    eventWindow.innerHTML = `<header class="red-mini-head"><div class="red-mini-titlebar"><span>☾ <span data-mini="label">本轮随机事件</span></span><button type="button" data-mini-action="director">打开导演系统 <span aria-hidden="true">↗</span></button><button type="button" data-mini-action="close" aria-label="关闭事件小窗">×</button></div><div class="red-mini-toolbar"><label class="red-mini-toggle"><input type="checkbox" data-mini="enabled"> 开启随机事件</label><button type="button" class="red-mini-mode-stack" data-mini="dice-mode" data-mini-action="switch-mode" data-mode="pool" aria-label="切换投掷方式，当前常规投掷"><span class="red-mini-mode-card" data-mode-card="pool" aria-hidden="true"><strong>常规投掷</strong><small>从当前事件池中抽取</small></span><span class="red-mini-mode-card" data-mode-card="instant" aria-hidden="true"><strong>即时投掷</strong><small>围绕眼前情境，即时生成并抽取</small></span></button></div></header><div class="red-mini-body"><div class="red-mini-event"><h3 data-mini="title"></h3><p data-mini="hint"></p><details data-mini="reveal" hidden><summary>查看事件内容（可能剧透）</summary><p data-mini="content"></p></details><p data-mini="notice" role="status" aria-live="polite"></p><div class="red-mini-failure-actions" data-mini="failure-actions" hidden><button type="button" data-mini-action="retry">重试生成</button><button type="button" data-mini-action="logs">查看日志</button></div></div></div><footer><button type="button" data-mini-action="roll">点击投掷</button></footer>`;
    const failureDetails = doc.createElement('details');
    failureDetails.hidden = true;
    failureDetails.innerHTML = '<summary>查看详细错误信息</summary><p></p>';
    const failureActions = eventWindow.querySelector('[data-mini="failure-actions"]');
    const logsButton = failureActions.querySelector('[data-mini-action="logs"]');
    failureActions.after(failureDetails);
    const confirmMini = doc.createElement('button'); confirmMini.type = 'button'; confirmMini.dataset.miniAction = 'confirm-event';
    confirmMini.textContent = '确认并推进'; confirmMini.hidden = true;
    eventWindow.querySelector('.red-mini-event').append(confirmMini);
    const storySwitch = doc.createElement('button'); storySwitch.type = 'button'; storySwitch.className = 'red-story-mode-switch';
    storySwitch.dataset.miniAction = 'story-mode'; storySwitch.textContent = '剧情模式';
    eventWindow.querySelector('.red-mini-toolbar').append(storySwitch);
    const storyHeadSwitch = storySwitch.cloneNode(true); storyHeadSwitch.removeAttribute('data-mini-action');
    window.querySelector('.red-window-tools').prepend(storyHeadSwitch);
    const storyIntro = doc.createElement('dialog'); storyIntro.id = 'red_story_intro';
    storyIntro.setAttribute('aria-labelledby', 'red_story_intro_title');
    storyIntro.innerHTML = `<h3 id="red_story_intro_title">黄昏，从读懂世界开始</h3><p>首次使用或升级索引，需要手动读取角色卡内嵌的世界书。初月会将资料分批交给副 AI，自动选择适合这张卡的导演。没有预设剧情也可以使用。</p><p>大世界书可能需要多次调用并产生费用。中断后可以继续读取。</p><progress hidden class="red-index-progress" aria-label="世界书索引进度"></progress><p data-story-intro-status role="status" aria-live="polite"></p><div><button type="button" data-story-intro="later">稍后再读</button><button type="button" data-story-intro="read">读取世界书</button></div>`;
    doc.body.append(storyIntro);
    const introRead = storyIntro.querySelector('[data-story-intro="read"]');
    const introStatus = storyIntro.querySelector('[data-story-intro-status]');
    function refreshReading(state) {
        const bar = storyIntro.querySelector('progress'), job = state?.storyDraft;
        bar.hidden = !job;
        if (job) { bar.max = job.entries.length; bar.value = job.rows.length; }
        if (director.fill?.kind === 'story-index') introStatus.textContent = indexProgress(state,director.fill);
        introRead.textContent = job ? '继续读取' : '读取世界书';
    }
    function showStoryIntro() {
        const state = director.state();
        if (disposed || !director.settingsState()?.storyMode || linked(context(),state) || indexed(state?.storyIndex)) return;
        introStatus.textContent = indexProgress(state,director.fill) || (state ? '读取完成后再投掷剧情。' : '请先打开角色聊天。');
        refreshReading(state);
        introRead.disabled = !state || director.busy || Boolean(director.fill);
        if (!storyIntro.open) { if (storyIntro.showModal) storyIntro.showModal(); else storyIntro.setAttribute('open', ''); }
    }
    const closeStoryIntro = () => { if (storyIntro.close) storyIntro.close(); else storyIntro.removeAttribute('open'); };
    storyIntro.querySelector('[data-story-intro="later"]').addEventListener('click', closeStoryIntro);
    introRead.addEventListener('click', async () => {
        const owner = director.state()?.owner; introRead.disabled = true; introStatus.textContent = '正在阅读世界书并整理剧情索引…';
        try {
            const done = await director.story.prepare({ replace: true, manual: true, rebuild: true, indexOnly: true });
            if (disposed || director.state()?.owner !== owner) return;
            if (done) { eventNotice = '世界书剧情索引已保存，点击投掷即可开始剧情。'; closeStoryIntro(); }
            else introStatus.textContent = failureNotice(director.state()?.generationFailure) || director.state()?.error || indexProgress(director.state(),director.fill) || '暂时无法读取，请结束正在运行的任务后重试。';
        } catch (error) { introStatus.textContent = error.message; }
        finally { if (!disposed) { introRead.disabled = director.busy || Boolean(director.fill); refresh(); } }
    });
    director.requestStoryReading = showStoryIntro;
    const toggleStory = () => {
        if (linked(context(), director.state())) return;
        try { director.update({ storyMode: !director.settingsState()?.storyMode }); eventNotice = ''; }
        catch (error) { eventNotice = error.message; }
        refresh();
        if (director.settingsState()?.storyMode) showStoryIntro(); else closeStoryIntro();
    };
    storyHeadSwitch.addEventListener('click', toggleStory);
    const miniToggle = eventWindow.querySelector('.red-mini-toggle');
    miniToggle.addEventListener('pointerdown', event => event.stopPropagation());
    doc.body.append(window, diceDock, eventWindow, storyCue);
    const floatingDie = diceDock.querySelector('.red-floating-die'), diceFeedback = diceDock.querySelector('.red-dice-feedback');
    const dockStatusCard = diceDock.querySelector('[data-major-card]');
    const storyProgressButton = diceDock.querySelector('.red-story-progress-toggle');
    const tracker = doc.createElement('div'); tracker.id = 'red_event_tracker'; tracker.hidden = true;
    tracker.append(dockStatusCard, storyProgressButton); doc.body.append(tracker);
    const trackHead = tracker.querySelector('.red-track-head'), trackEnd = tracker.querySelector('[data-major-action]');
    let showDetails = false;
    const storyHook = dockStatusCard.querySelector('.red-story-card-hook');
    const storyCountdown = dockStatusCard.querySelector('.red-story-countdown');
    const storyCountdownFill = storyCountdown.querySelector('span');
    for (const die of [floatingDie, window.querySelector('[data-window="roll"]')]) die.setAttribute('aria-label', '打开骰子事件小窗');
    const entry = doc.createElement('div'); entry.id = 'red_director_entry'; entry.className = 'inline-drawer red-extension-entry';
    entry.innerHTML = `<div class="inline-drawer-toggle inline-drawer-header"><b>导演系统-初月 <small>V${CURRENT_VERSION}</small></b><div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div></div><div class="inline-drawer-content" style="display: none;"><p>和初月讨论剧情，或设置随机事件。</p><div class="red-entry-actions"><button class="menu_button menu_button_icon" type="button" data-launch="chat">打开导演系统</button><button class="menu_button menu_button_icon" type="button" data-launch="events">随机事件</button><button class="menu_button menu_button_icon" type="button" data-launch="settings">导演设置</button><button class="menu_button menu_button_icon" type="button" data-launch="logs">诊断日志</button></div></div>`;
    settingsHost.append(entry); window.querySelector('[data-page="settings"]').append(settings); settings.open = true;
    const get = name => window.querySelector(`[data-window-role="${name}"]`);
    const personaSettings = doc.createElement('div'); personaSettings.className = 'red-persona-settings';
    personaSettings.innerHTML = '<label>新聊天默认人设<select data-window-role="default-persona" aria-label="新聊天默认人设"></select></label><p class="red-help">只影响小窗聊天口吻。当前聊天在剧情讨论页右上角选择；修改默认值只用于尚未设置人设的新聊天。</p>';
    window.querySelector('[data-page="settings"]').insertBefore(personaSettings, settings);
    const updateUI = mountUpdateUI(window, entry, context, doc);
    const directory = settingsPages(window, settings, director);
    const appearanceKey = 'random_event_director_appearance';
    const replacement = doc.createElement('dialog');
    replacement.className = 'red-replace-event';
    replacement.setAttribute('aria-labelledby', 'red-replace-heading');
    replacement.innerHTML = `<form method="dialog">
        <h3 id="red-replace-heading">重新选择命运？</h3>
        <p></p>
        <div><button value="keep" autofocus>继续当前事件</button><button value="replace">重新投掷</button></div>
    </form>`;
    doc.body.append(replacement);
    director.confirmReplacement = (title, applyingBrief) => new Promise(resolve => {
        replacement.querySelector('p').textContent = applyingBrief
            ? `「${title}」正在进行。是否结束当前${director.state()?.progression ? '命轨路线' : '事件'}，按本次剧情构想更新事件池并抽取新事件？`
            : '「' + title + '」正在进行。是否取消当前事件，重新生成事件池并投掷新事件？';
        replacement.querySelector('[value="replace"]').textContent = applyingBrief ? '替换并抽取' : '重新投掷';
        replacement.returnValue = 'keep';
        replacement.addEventListener('close', () => resolve(replacement.returnValue === 'replace'), { once: true });
        replacement.showModal();
    });
    const surfaces = [window, eventWindow, diceDock, storyCue, tracker, replacement, storyIntro];
    function applyAppearance(state) {
        const appearance = context().extensionSettings?.[appearanceKey] === 'simple' ? 'simple' : 'classic';
        const theme = state?.storyMode ? 'dusk' : state?.visualPlay || 'calm';
        for (const surface of surfaces) {
            if (surface.dataset.playTheme !== theme) {
                if (surface.dataset.playTheme && !surface.hidden && !reducedMotion.matches && appearance === 'classic'
                    && (surface === window || surface === eventWindow)) {
                    const layer = doc.createElement('div');
                    layer.className = 'red-scenery-fade';
                    layer.style.background = doc.defaultView.getComputedStyle(surface).background;
                    surface.prepend(layer);
                    const fade = layer.animate([{opacity:1},{opacity:0}], { duration:500, easing:'ease-out' });
                    fade.onfinish = fade.oncancel = () => layer.remove();
                }
                surface.dataset.playTheme = theme;
            }
            if (surface.dataset.appearance !== appearance) surface.dataset.appearance = appearance;
        }
        for (const button of settings.querySelectorAll('button[data-appearance]')) {
            button.setAttribute('aria-pressed', String(button.dataset.appearance === appearance));
        }
    }
    // The switch itself is the hit target. Keep the wrapping label for its accessible name.
    function switchClick(event) {
        const label = event.target.closest('label');
        if (label && event.target !== label.control && label.control?.type === 'checkbox') event.preventDefault();
    }
    for (const surface of [window, eventWindow]) surface.addEventListener('click', switchClick);
    settings.after(window.querySelector('.red-update-settings'));
    foldSettingsHelp(window.querySelector('[data-page="settings"]'));
    for (const select of [get('persona'), get('default-persona')]) for (const persona of PERSONAS) {
        const option = doc.createElement('option'); option.value = persona.id; option.textContent = persona.name; select.append(option);
    }
    const button = name => window.querySelector(`[data-window="${name}"]`);
    const input = window.querySelector('textarea[aria-label="导演讨论输入"]');
    const viewer = mountOutputView(window, eventWindow, director, context, () => {
        eventWindow.hidden = true; window.hidden = false;
        view('settings'); directory.show('api');
        const manual = settings.querySelector('[data-header="manual"]');
        manual.closest('details').open = true; manual.click(); manual.scrollIntoView({block:'center'});
    });
    const inspect = doc.createElement('button');
    inspect.type = 'button'; inspect.textContent = '查看原始回复';
    failureActions.after(inspect); inspect.hidden = true;
    const diagnosticsUI = mountDiagnosticsUI(window.querySelector('[data-page="logs"]'), director.diagnostics, doc, viewer);
    let page = 'chat', owner = null, notice = '', eventNotice = '', pendingId = null, transcriptKey = '', poolKey = '', lastFocus = null;
    let disposed = false, eventTask = null, shownFailureId = null;
    let storyProgressTurn = null, storyProgressTimer = null, storyProgressFade = null;
    let trackerStatus = '';
    let storyCountdownMotion = null, storyCueEpisode = null, cancelCue = null;
    let cueEvent = null;
    const mini = name => eventWindow.querySelector(`[data-mini="${name}"]`);
    const cancelButtons = [get('event-notice'), get('pool-notice'), mini('notice'), introStatus].map(anchor => {
        const cancel = doc.createElement('button');
        cancel.type = 'button'; cancel.hidden = true; cancel.className = 'red-cancel-preparation';
        cancel.textContent = '取消生成';
        cancel.addEventListener('click', () => {
            if (!director.cancelPreparation()) return;
            eventTask = null;
            eventNotice = '已取消生成，可重新准备。';
            if (storyIntro.open) { introStatus.textContent = eventNotice; introRead.disabled = false; }
            refresh();
        });
        anchor.after(cancel);
        return cancel;
    });
    const compactViewport = doc.defaultView.matchMedia('(max-width: 600px), (pointer: coarse)');
    const systemMotion = doc.defaultView.matchMedia('(prefers-reduced-motion: reduce)');
    const reducedMotion = { get matches() { return systemMotion.matches || window.dataset.appearance === 'simple'; } };
    const offer = doc.createElement('aside');
    offer.className = 'red-start-offer';
    offer.hidden = true;
    offer.innerHTML = '<strong>☾ 是否开启随机事件？</strong><div><button type="button">暂不开启</button><button type="button" data-accept>开启</button></div>';
    diceDock.append(offer);
    let offerTimer, offerOwner, idleTimer, lastRoll;
    function dismissOffer(animate = false) {
        clearTimeout(offerTimer);
        offerOwner = null;
        if (animate && !offer.hidden && !reducedMotion.matches && offer.animate) {
            const fade = offer.animate([{ opacity:1 }, { opacity:0, transform:'translateY(6px) scale(.96)' }], { duration:190 });
            fade.onfinish = () => { if (!offerOwner) offer.hidden = true; };
        } else offer.hidden = true;
    }
    function positionOffer() {
        if (offer.hidden) return;
        const bounds = diceDock.getBoundingClientRect(), vp = visibleViewport(doc.defaultView);
        offer.style.maxWidth = Math.max(0, vp.width - 16) + 'px';
        const half = offer.offsetWidth / 2;
        const x = Math.max(vp.left + 8 + half, Math.min(bounds.left + bounds.width / 2, vp.left + vp.width - half - 8));
        offer.style.left = (x - bounds.left - half) + 'px';
        offer.classList.toggle('below', bounds.top - vp.top < offer.offsetHeight + 12);
    }
    function updateOffer(state) {
        if (offerOwner && (state?.owner !== offerOwner || state.enabled || diceDock.hidden || !window.hidden || !eventWindow.hidden)) dismissOffer();
        if (!state?.offerEvents || state.enabled || diceDock.hidden || !window.hidden || !eventWindow.hidden) return;
        state.offerEvents = false;
        offerOwner = state.owner;
        offer.hidden = false;
        positionOffer();
        offerTimer = setTimeout(dismissOffer, 12000);
        director.save(context(), state);
    }
    offer.onclick = event => {
        if (!event.target.closest('button')) return;
        if (event.target.hasAttribute('data-accept') && offerOwner === director.state()?.owner) setEvents(true);
        else dismissOffer(true);
    };
    function wakeDice() {
        clearTimeout(idleTimer);
        diceDock.classList.add('is-awake');
        idleTimer = setTimeout(() => diceDock.classList.remove('is-awake'), 3000);
    }
    for (const type of ['pointerdown','pointerup','pointerleave','pointercancel']) floatingDie.addEventListener(type, wakeDice);
    const miniCanvas = floatingDie.querySelector('canvas');
    const dice = createDice(miniCanvas, button('roll').querySelector('canvas'), reducedMotion);
    function restoreDice() {
        if (disposed || diceDock.hidden || miniCanvas.isConnected || !window.isConnected) return;
        // Reuse the original elements to preserve drag position and click handlers.
        if (!diceDock.isConnected) doc.body.append(diceDock);
        if (!floatingDie.isConnected) diceDock.insertBefore(floatingDie, diceFeedback.parentNode === diceDock ? diceFeedback : null);
        if (!miniCanvas.isConnected) floatingDie.append(miniCanvas);
        placeWidget(diceDock);
        dice.redraw();
    }
    function resumeDice(event) {
        if (disposed || doc.hidden || (event.type === 'pageshow' && !event.persisted)) return;
        if (event.type === 'pageshow') reflow();
        if (!miniCanvas.isConnected) restoreDice();
        else dice.redraw();
        refresh();
    }
    storyCue.addEventListener('click', () => {
        const displayed = cueEvent;
        hideStoryCue();
        showEvent();
        if (displayed && !pendingId) {
            mini('label').textContent = '最近触发';
            mini('title').textContent = displayed.title;
            mini('hint').textContent = '';
            mini('content').textContent = sceneDetail(displayed);
            mini('reveal').hidden = false;
        }
        mini('reveal').open = !mini('reveal').hidden;
        positionEvent(false);
    });
    for (const reveal of [get('event-reveal'), mini('reveal')]) {
        const summary = reveal.querySelector('summary');
        const sync = () => { summary.textContent = reveal.open ? '收起事件内容' : '查看事件内容'; };
        sync();
        reveal.addEventListener('toggle', sync);
        summary.addEventListener('click', async ev => {
            if (reducedMotion.matches || !reveal.animate) return;
            ev.preventDefault();
            const card = reveal.parentElement;
            if (card.getAnimations().length) return;
            const id = pendingId, chat = owner;
            await card.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 155, easing: 'ease-in' }).finished.catch(() => {});
            if (disposed || id !== pendingId || chat !== owner || reveal.hidden) return;
            reveal.open = !reveal.open;
            sync();
            card.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 310, easing: 'ease-out' });
            if (!eventWindow.hidden) positionEvent(false);
        });
    }
    function constrainEventWindow() { return compactViewport.matches; }
    function resetStoryProgress() {
        if (storyProgressTimer !== null) doc.defaultView.clearTimeout(storyProgressTimer);
        storyProgressTimer = null;
        storyCountdownMotion?.cancel();
        storyCountdownMotion = null;
        if (storyProgressFade) {
            storyProgressFade.onfinish = null;
            storyProgressFade.cancel();
            storyProgressFade = null;
        }
    }
    function showStoryProgress() {
        resetStoryProgress();
        storyCountdownMotion = storyCountdownFill.animate?.([
            { transform: 'scaleX(1)' },
            { transform: 'scaleX(0)' },
        ], { duration: STORY_PROGRESS_DURATION, easing: reducedMotion.matches ? 'steps(7, end)' : 'linear' });
        storyProgressTimer = doc.defaultView.setTimeout(hideStoryProgress, STORY_PROGRESS_DURATION);
    }
    function hideStoryProgress() {
        resetStoryProgress();
        if (dockStatusCard.contains(doc.activeElement)) storyProgressButton.focus({ preventScroll: true });
        if (reducedMotion.matches || typeof dockStatusCard.animate !== 'function') {
            refresh();
            return;
        }
        storyProgressFade = dockStatusCard.animate([
            { opacity: 1, transform: 'translateX(0)' },
            { opacity: 0, transform: 'translateX(14px)' },
        ], { duration: 220, easing: 'ease-in-out', fill: 'forwards' });
        storyProgressFade.onfinish = () => {
            resetStoryProgress();
            refresh();
        };
    }
    function toggleStoryProgress() {
        if (storyProgressButton.hidden) return;
        if (storyProgressTimer !== null) {
            hideStoryProgress();
            return;
        }
        showStoryProgress();
        refresh();
    }
    function hideStoryCue() {
        cancelCue?.();
        cancelCue = null;
        cueEvent = null;
    }
    let trackerAnchor;
    function rememberTracker(rect) {
        const viewport = visibleViewport(doc.defaultView);
        const right = rect.left + rect.width / 2 > viewport.left + viewport.width / 2;
        trackerAnchor = { right, x: right ? rect.right : rect.left, y: rect.top };
    }
    function positionTracker() {
        if (tracker.hidden || !trackerAnchor) return;
        const { right, x, y } = trackerAnchor;
        placeWidget(tracker, { left: right ? x - tracker.getBoundingClientRect().width : x, top: y });
    }
    function reflow() {
        positionTracker();
        for (const widget of [window, diceDock]) placeWidget(widget);
        positionOffer();
        placeWidget(eventWindow, undefined, { constrain: constrainEventWindow() });
    }
    function setSize(size, persist = false) {
        if (!WINDOW_SIZES.has(size)) return;
        window.dataset.size = size; window.classList.remove('red-maximized');
        for (const property of ['width', 'height', 'left', 'top', 'right', 'bottom']) window.style.removeProperty(property);
        for (const item of window.querySelectorAll('[data-size]')) item.setAttribute('aria-pressed', String(item.dataset.size === size));
        button('maximize').setAttribute('aria-label', '放大窗口');
        if (!window.hidden) placeWidget(window);
        if (persist) {
            const ctx = context();
            if (ctx.extensionSettings) { ctx.extensionSettings[WORKSPACE_KEY] = { size }; ctx.saveSettingsDebounced?.(); }
        }
    }
    setSize(context().extensionSettings?.[WORKSPACE_KEY]?.size || 'medium');
    const tour = setupTour(settings, director, context, window.querySelector('[data-tour-start]'), name => view(name, true));
    function view(name, guided = false) {
        if (!guided) tour.stop();
        page = name;
        if (page === 'settings') directory.show();
        for (const panel of window.querySelectorAll('[data-page]')) panel.hidden = panel.dataset.page !== page;
        for (const tab of window.querySelectorAll('.red-tabs [data-view]')) tab.setAttribute('aria-pressed', String(tab.dataset.view === page));
        if (page === 'logs') diagnosticsUI.refresh();
    }
    const missingPreset = () => !tour.ready();
    const missingSetup = () => missingConnectionField(director.connection?.read()) || missingPreset();
    function open(name = 'chat') {
        const missing = missingConnectionField(director.connection?.read());
        const autoGuide = name !== 'logs' && tour.firstUse();
        if ((missing || autoGuide || missingPreset()) && name !== 'logs') name = 'settings';
        if (name === 'chat' && !director.state()) name = 'settings';
        lastFocus = doc.activeElement; window.hidden = false; view(name); refresh(); placeWidget(window);
        if (name === 'settings' && !autoGuide && (missing || missingPreset())) directory.show('api');
        if (missing && name === 'settings') {
            const panel = settings.querySelector('.red-connection'); panel.open = true;
            const target = missing === 'save' ? panel.querySelector('[data-connection-action="save"]') : panel.querySelector('[data-connection="' + missing + '"]');
            target.scrollIntoView({block:'nearest'}); target.focus({preventScroll:true});
        }
        if (autoGuide) tour.start();
        else if (!missing && missingPreset() && name === 'settings') {
            const selector = settings.querySelector('[data-header="selected"]');
            selector.closest('details').open = true;
            selector.scrollIntoView({ block: 'center' });
            selector.focus({ preventScroll: true });
        }
        updateUI.opened();
        if (name === 'chat' && !doc.defaultView.matchMedia('(pointer: coarse)').matches) input.focus();
    }
    function showEvent() {
        const wasHidden = eventWindow.hidden; eventWindow.hidden = false; refresh();
        positionEvent(wasHidden);
    }
    function positionEvent(wasHidden) {
        const rect = diceDock.getBoundingClientRect(), width = eventWindow.getBoundingClientRect().width, viewport = visibleViewport(doc.defaultView);
        const beside = rect.left - width - 8 >= viewport.left + 8;
        placeWidget(eventWindow, wasHidden ? { left: beside ? rect.left - width - 8 : viewport.left + 8,
            top: beside ? rect.top : viewport.top + 8 } : undefined);
    }
    let candidatePage = 0;
    let briefKey, editingBrief = false, expandedBrief = false;
    function renderPool(state) {
        const pending = state?.pendingEvent?.event;
        const active = pending || state?.storyEpisode?.event || state?.majorEvent?.event
            || (state?.progression?.started && !state.progression.awaitingNext ? state.progression.event : null);
        const candidates = state?.eventPool || [];
        const guideId = state?.discussion?.guide?.id;
        const guidedPool = !!guideId && (state.storyMode ? state.storyPoolGuideId : state.stagePoolGuideId) === guideId;
        const key = JSON.stringify([state?.owner, state?.storyMode, !!pending, active, candidates, guidedPool]);
        if (key === poolKey) return;
        poolKey = key; candidatePage = 0;
        const list = get('pool-list'), all = candidates;
        get('pool-count').textContent = (state?.storyMode ? '剧情候选' : '剩余候选') + ' · ' + all.length;
        const el = (tag, value, cls) => {
            const node = doc.createElement(tag);
            if (value != null) node.textContent = value;
            if (cls) node.className = cls;
            return node;
        };
        const show = () => {
            list.replaceChildren();
            if (active) {
                const hero = el('div', null, 'red-selected');
                const detail = el('details');
                detail.append(el('summary', '查看事件内容'), el('p', sceneDetail(active)));
                hero.append(el('small', pending ? '本轮已抽取' : '当前事件'), el('h2', active.title),
                    el('small', pending ? (state.progressionMode && !state.pendingEvent.confirmed ? '等待确认' : '下次回复时生效') : '持续推进中'), detail);
                list.append(hero);
            }
            if (!all.length) {
                list.append(el('p', state ? '暂无候选事件' : '请先打开一个聊天。','red-help')); return;
            }
            const rows = el('div', null, 'red-pool-rows');
            const first = candidatePage * 4;
            for (const [i, event] of all.slice(first, first + 4).entries()) {
                const detail = el('details'), summary = el('summary');
                summary.append(el('i', String(first + i + 1).padStart(2,'0')), el('span', event.title));
                if (guidedPool) summary.append(el('small', '本次方向'));
                detail.append(summary, el('p', sceneDetail(event))); rows.append(detail);
            }
            list.append(rows);
            const pages = Math.ceil(all.length / 4);
            if (pages < 2) return;
            const pager = el('div', null, 'red-pager');
            for (const step of [-1, 1]) {
                const b = el('button', step < 0 ? '‹' : '›');
                b.type = 'button'; b.setAttribute('aria-label', step < 0 ? '上一页' : '下一页');
                b.onclick = () => { candidatePage = (candidatePage + pages + step) % pages; show(); };
                pager.append(b);
                if (step < 0) pager.append(el('small', (candidatePage + 1) + ' / ' + pages));
            }
            list.append(pager);
        };
        show();
    }
    function refresh() {
        director.syncDoupoMode();
        const state = director.state(), disc = state?.discussion, currentOwner = state?.owner || null;
        const sameChat = owner === currentOwner;
        if (!sameChat && replacement.open) replacement.close('keep');
        const storyActive = Boolean(director.settingsState()?.storyMode);
        applyAppearance(state || director.settingsState());
        directory.refresh(state || director.settingsState());
        const inDoupo = linked(context(),state);
        const storyLabel = inDoupo ? '斗破剧情' : '黄昏剧情';
        if (storyIntro.open && (inDoupo || !sameChat || !storyActive)) closeStoryIntro();
        if (storyIntro.open) refreshReading(state);
        for (const surface of [window, eventWindow, diceDock]) surface.classList.toggle('red-dusk', storyActive);
        for (const control of [storySwitch, storyHeadSwitch]) {
            control.textContent = inDoupo ? '斗破模式 ☀' : storyActive ? '剧情模式 ☀' : '随机模式 ☾';
            control.title = inDoupo ? '当前角色卡已自动进入斗破模式。'
                : storyActive ? '切回随机模式（废弃当前池和剧情）' : '切换黄昏剧情模式（废弃当前池和事件）';
            control.setAttribute('aria-pressed', String(storyActive)); control.disabled = director.busy;
            control.setAttribute('aria-disabled', String(inDoupo || director.busy));
        }
        if (owner !== currentOwner) { owner = currentOwner; shownFailureId = null; input.value = ''; notice = ''; eventNotice = ''; transcriptKey = ''; pendingId = null; get('event-reveal').open = false; eventWindow.hidden = true; mini('reveal').open = false; }
        const ctx = context(); get('owner').textContent = state ? `${ctx.name2 || '当前角色'} · 当前聊天` : '未打开聊天 · 正在配置新聊天默认值';
        const persona = discussionPersona(disc?.persona);
        get('persona').value = persona.id; get('persona').disabled = !state || Boolean(director.discussion?.chatTask);
        get('persona-hint').textContent = persona.description;
        get('default-persona').value = normalizePersona(ctx.extensionSettings?.[PERSONA_PREFERENCES_KEY]?.defaultPersona);
        get('default-persona').disabled = !ctx.extensionSettings;
        input.placeholder = `说说你想要的方向，也可以让${persona.name}提建议…\nEnter 发送，Shift+Enter 换行`;
        const key = JSON.stringify([disc?.messages, disc?.persona, Boolean(director.discussion?.chatTask)]);
        if (key !== transcriptKey) {
            transcriptKey = key; const log = get('messages'); log.replaceChildren();
            if (!disc?.messages.length) {
                const intro = doc.createElement('div'); intro.className = 'red-chat-intro';
                intro.innerHTML = `<span class="red-intro-moon" aria-hidden="true">${persona.mark}</span><strong>和${persona.name}一起想想故事的下一步</strong><p>描述你想要的氛围、变化或禁忌。没有想法时，${persona.name}也可以提出建议。</p><button type="button" data-starter="接下来可以发生什么？给我几个自然的方向。">接下来可以发生什么？</button><button type="button" data-starter="帮我梳理当前剧情，再建议一个适合的小变化。">帮我理一理当前剧情</button>`; log.append(intro);
            }
            for (const message of disc?.messages || []) {
                const bubble = doc.createElement('article'); bubble.className = `red-bubble red-${message.role}`;
                const author = doc.createElement('small'), text = doc.createElement('p'), avatar = doc.createElement('span'), body = doc.createElement('div');
                const speaker = message.persona ? discussionPersona(message.persona) : null;
                avatar.className = 'red-chat-avatar'; avatar.setAttribute('aria-hidden', 'true'); avatar.textContent = message.role === 'user' ? '你' : speaker?.mark || '☾'; body.className = 'red-bubble-body';
                author.textContent = message.role === 'user' ? '你' : speaker?.name || '初月'; text.textContent = message.content;
                body.append(author, text); bubble.append(avatar, body); log.append(bubble);
            }
            if (director.discussion?.chatTask) { const thinking = doc.createElement('p'); thinking.className = 'red-thinking'; thinking.textContent = `${persona.name}正在思考…`; log.append(thinking); }
            log.scrollTop = log.scrollHeight;
        }
        const guideStatus = get('guide-status'); guideStatus.replaceChildren();
        if (disc?.guide) {
            const text = doc.createElement('span');
            const guidePreparing = director.fill?.guideId === disc.guide.id;
            const drawn = state.pendingEvent?.guideId === disc.guide.id;
            const guideReady = drawn || (state.stagePoolGuideId === disc.guide.id || state.storyPoolGuideId === disc.guide.id) && state.eventPool.length;
            const deferred = !storyActive && !guideReady && state.progression?.started && !state.progression.awaitingNext;
            text.textContent = guidePreparing ? '正在更新事件池…'
                : drawn ? `已抽取「${state.pendingEvent.event.title}」· ${state.pendingEvent.confirmed ? '等待主聊天回复' : '请确认并推进'}`
                : deferred ? '已确认 · 下一阶段生成时使用'
                : guideReady ? '事件池已更新 · 等待投掷' : '剧情构想已保存 · 尚未抽取事件';
            const cancel = doc.createElement('button'); cancel.type = 'button'; cancel.dataset.window = 'cancel-guide'; cancel.textContent = '取消方向'; cancel.disabled = director.busy;
            guideStatus.append(text, cancel);
            const summary = doc.createElement('p'); summary.textContent = disc.guide.summary; guideStatus.append(summary);
            if (!guideReady && !guidePreparing && !deferred) { const retry = doc.createElement('button'); retry.type = 'button'; retry.dataset.window = 'retry-guide'; retry.textContent = '重新准备'; guideStatus.append(retry); }
            if (state.pendingEvent?.cycleKey && state.pendingEvent.guideId !== disc.guide.id) { const hint = doc.createElement('small'); hint.textContent = '当前已准备的回合保留原安排；本方向用于下一次新事件。'; guideStatus.append(hint); }
            if (!state.enabled) { const hint = doc.createElement('small'); hint.textContent = '请在设置中开启本聊天的随机事件导演。'; guideStatus.append(hint); }
        } else guideStatus.textContent = disc?.lastUsed ? '上次方向已使用并清空 · 新事件按普通设置生成' : (disc?.proposal ? '总结尚未应用' : '自由讨论 · 当前没有待用方向');
        get('proposal').hidden = !disc?.proposal || !!director.discussion?.chatTask;
        const proposalKey = JSON.stringify([currentOwner, disc?.proposal?.id]);
        if (briefKey !== proposalKey) {
            briefKey = proposalKey; editingBrief = false; expandedBrief = false;
        }
        const briefEditor = get('brief-editor');
        const summary = get('summary');
        get('proposal').classList.toggle('red-brief-open', editingBrief || expandedBrief);
        summary.textContent = disc?.proposal?.summary || '';
        summary.hidden = editingBrief;
        summary.classList.toggle('red-brief-collapsed', !expandedBrief);
        briefEditor.hidden = !editingBrief;
        button('edit-brief').hidden = editingBrief;
        button('expand-brief').hidden = editingBrief || summary.textContent.length < 240;
        button('expand-brief').textContent = expandedBrief ? '收起' : '展开全文';
        button('accept').disabled = editingBrief || director.busy;
        const running = Boolean(director.discussion?.chatTask);
        button('send').disabled = !state || running; button('send').hidden = running; button('stop').hidden = !running;
        button('retry-chat').hidden = !director.discussion?.canRetry(disc);
        button('clear').disabled = !state || running; input.disabled = !state;
        get('notice').textContent = notice || disc?.error || '';
        const pending = state?.pendingEvent?.event;
        const current = state?.storyEpisode?.event || pending || state?.progression?.event || state?.majorEvent?.event;
        if (pendingId !== (current?.id || null)) { pendingId = current?.id || null; get('event-reveal').open = false; mini('reveal').open = false; eventNotice = ''; }
        get('enable-events').checked = Boolean(state?.enabled); get('enable-events').disabled = !state;
        mini('enabled').checked = Boolean(state?.enabled); mini('enabled').disabled = !state;
        const diceMode = state?.diceMode || 'pool';
        mini('dice-mode').dataset.mode = diceMode;
        mini('dice-mode').hidden = storyActive;
        mini('dice-mode').setAttribute('aria-label', `切换投掷方式，当前${diceMode === 'instant' ? '即时投掷' : '常规投掷'}`);
        mini('dice-mode').disabled = !state || director.busy || Boolean(director.fill || state.majorEvent || state.progression);
        get('event-count').textContent = state ? `${state.eventPool.length} / ${disc?.guide ? 3 : state.targetCount}` : '—';
        get('event-trigger-label').textContent = state?.diceMode === 'instant' ? '即时情境' : state?.progressionMode ? '事件推进' : state?.fixedRoundEnabled ? '固定回合触发' : '触发概率';
        get('event-probability').textContent = state ? (state.diceMode === 'instant' ? '手动 · 一次' : state.progressionMode ? `共 ${state.progressionCycles} 个后续` : state.fixedRoundEnabled ? `每 ${state.fixedRoundInterval} 回合` : `${state.triggerProbability}%`) : '—';
        if (eventTask && (eventTask.owner !== currentOwner || eventTask.signal?.aborted && !director.fill)) {
            eventTask = null; eventNotice = '';
        }
        const actionRunning = Boolean(eventTask);
        const preparing = Boolean(director.fill);
        for (const cancel of cancelButtons) cancel.hidden = !preparing;
        window.querySelector('.red-pool-view .red-help').textContent = director.runningEvent(state)
            ? '更新前会请你确认。确认后结束当前事件，从新事件池重新投掷。'
            : '更新成功后，如果已有待用事件，会从新池抽取一个替换它。';
        const failure = state?.refillStopped ? state.generationFailure : null;
        const failed = Boolean(failure && !preparing && !actionRunning);
        const needsConfirmation = Boolean(pending && state.diceMode !== 'instant' && state.progressionMode && !state.pendingEvent.confirmed);
        get('event-label').textContent = needsConfirmation ? '等待确认' : pending ? '本轮事件' : current ? '事件进行中'
            : preparing || actionRunning ? '初月正在准备事件' : '下一次意外，尚未揭晓';
        get('event-title').textContent = current?.title || (state ? '让故事多一点可能' : '请先打开一个聊天');
        get('event-hint').textContent = needsConfirmation ? '确认后开始推进，也可以重新投掷。'
            : pending ? '下一次回复时生效' : current ? (current.summary || '继续主聊天以推进事件') : '亲手掷骰，看看下一幕。';
        get('event-reveal').hidden = !current; get('event-content').textContent = sceneDetail(current);
        for (const confirm of [button('confirm-event'), confirmMini]) {
            confirm.hidden = !needsConfirmation; confirm.disabled = !state?.enabled || director.busy || preparing || actionRunning;
        }
        get('event-recent').textContent = state?.recentEvent?.title || '暂无';
        window.querySelector('.red-event-footnote').textContent = state?.diceMode === 'instant'
            ? '即时情境只生成当前活动相关的候选，随机抽取一次后丢弃临时池。每次投掷额外调用副 AI；不自动抽取，不启动持续推进。' : state?.progressionMode
            ? '骰子打开操作小窗。确认起始事件后，后续事件会依次展开；可随时暂停或结束。'
            : '骰子打开操作小窗；勾选开启后，点击框内投掷按钮抽取事件。继续主聊天时生效，不会自动发送消息。';
        const stoppedNotice = state?.refillStopped && !preparing && !actionRunning ? '事件生成已暂停。' : '';
        const failureText = failed ? failureNotice(failure) : '';
        get('event-notice').textContent = failureText || state?.error || eventNotice || stoppedNotice || (!state?.enabled && state ? '已暂停；在骰子小窗或上方勾选“开启随机事件”后继续。' : '');
        get('pool-notice').textContent = failureText || state?.error || eventNotice || stoppedNotice || '';
        // The die always remains draggable and can reopen the current event, even while a request is busy.
        button('roll').disabled = false; floatingDie.disabled = false;
        button('prepare-pool').disabled = !state?.enabled || director.busy || preparing || actionRunning;
        button('reroll').disabled = !state || director.busy || (preparing && !(state.majorEvent && !state.majorEvent.started)) || actionRunning;
        button('regenerate-pool').disabled = !state?.enabled || director.busy || preparing || actionRunning;
        const poolSize = state?.eventPool?.length || (disc?.guide ? 3 : state?.targetCount);
        if (current?.id && sameChat && lastRoll !== current.id) wakeDice();
        lastRoll = current?.id;
        dice.update(currentOwner, storyActive, poolSize, current);
        const result = current?.rollNumber ? 'D' + current.rollFaces + ' · ' + current.rollNumber : '';
        get('dice-label').textContent = result || '投掷设置';
        const diceTitle = (result ? result + '，' : '') + '打开骰子小窗';
        for (const die of [button('roll'), floatingDie]) {
            die.title = diceTitle;
            die.setAttribute('aria-label', diceTitle);
        }
        floatingDie.setAttribute('aria-busy', String(actionRunning || preparing)); button('roll').setAttribute('aria-busy', String(actionRunning || preparing));
        const wasHidden = diceDock.hidden;
        diceDock.hidden = Boolean(director.settingsState()?.hideDice);
        if (!diceDock.hidden && wasHidden) {
            if (miniCanvas.isConnected) dice.redraw();
            else restoreDice();
        }
        updateOffer(state);
        const major = state?.progression || state?.majorEvent;
        const episode = storyActive ? state?.storyEpisode : null;
        const track = episode || major;
        const item = track?.event || (!needsConfirmation && pending);
        const ordinary = state?.majorEvent?.ordinary;
        const kind = episode ? (inDoupo ? 'doupo' : 'story') : state?.progression ? 'chain' : major && !ordinary ? 'major' : 'normal';
        const label = episode ? storyLabel : state?.progression ? '事件推进' : track ? '事件进度' : '随机事件';
        const stage = state?.progression;
        const fraction = stage?.awaitingNext ? '待续' : stage?.stageIndex === 0 && !item?.danger ? '起始' : track
            ? (track.ending === 'smart' && track.turns >= track.duration ? track.turns + ' 回合' : track.turns + '/' + track.duration)
            : '待生效';
        const stageText = stage?.stageIndex ? ' · ' + stage.stageIndex + '/' + stage.cycles : '';
        const visible = !!(item && state.enabled && state.trackerDisplay !== 'hidden');
        const flash = visible && !track && item.severity === 'flash';
        const auto = visible && !flash && state.trackerDisplay === 'auto';
        const identity = item ? JSON.stringify([currentOwner, item.id]) : null;
        const progressId = visible ? JSON.stringify([identity, track?.turns, stage?.awaitingNext, auto]) : null;
        const allowCue = state?.enabled && state.showArrivals !== false;
        if (!sameChat || !allowCue || (identity ? identity !== storyCueEpisode : cueEvent?.id !== state?.recentEvent?.id)) hideStoryCue();
        if (identity !== storyCueEpisode) {
            storyCueEpisode = identity;
            if (identity && sameChat && allowCue && !track?.turns && !stage?.awaitingNext) {
                storyCue.dataset.kind = kind;
                cueEvent = item;
                cancelCue = playArrival(storyCue, item, storyActive, reducedMotion.matches, () => {
                    hideStoryCue();
                    if (!disposed) refresh();
                });
            }
        }
        const turn = !flash && storyCue.hidden ? progressId : null;
        if (storyProgressTurn !== turn) {
            storyProgressTurn = turn;
            showDetails = false;
            if (turn && auto) showStoryProgress();
            else resetStoryProgress();
        }
        const expanded = visible && !flash && (!auto || showDetails || storyProgressTimer !== null || storyProgressFade !== null);
        const wasTrackerHidden = tracker.hidden;
        tracker.hidden = flash || !visible || !storyCue.hidden;
        tracker.dataset.kind = kind;
        tracker.classList.toggle('is-detail', showDetails);
        tracker.classList.toggle('is-compact', !expanded);
        dockStatusCard.hidden = !expanded;
        storyProgressButton.hidden = flash || !visible || expanded;
        if (!tracker.hidden) {
            const restored = !tracker.isConnected || dockStatusCard.parentNode !== tracker ||
                storyProgressButton.parentNode !== tracker;
            if (restored) {
                tracker.append(dockStatusCard, storyProgressButton);
                if (!tracker.isConnected) doc.body.append(tracker);
            }
            if (restored || wasTrackerHidden) {
                positionTracker();
                if (restored) director.trace('事件追踪栏', 'info', '已恢复追踪栏。', { turns: track?.turns }, currentOwner, '');
            }
        }
        const status = !item ? '' : tracker.hidden
            ? !state.enabled ? '已暂停' : state.trackerDisplay === 'hidden' ? '设置为完全隐藏'
                : flash ? '瞬时事件' : '等待登场演出结束'
            : expanded ? '展开' : '收起';
        const statusKey = status && JSON.stringify([identity, status, state.trackerDisplay]);
        if (statusKey !== trackerStatus) {
            trackerStatus = statusKey;
            if (status && status !== '瞬时事件') director.trace('事件追踪栏', 'info',
                label + ' · ' + status + ' · 显示设置 ' + state.trackerDisplay,
                { turns: track?.turns, trackerAttached: tracker.isConnected }, currentOwner, '');
        }
        storyProgressButton.setAttribute('aria-label', '展开' + label + '，' + fraction);
        storyProgressButton.querySelector('b').textContent = fraction;
        storyCountdown.hidden = !auto || showDetails;
        storyHook.hidden = !showDetails;
        storyHook.textContent = item?.summary || item?.content || '';
        dockStatusCard.querySelector('small').textContent = label + stageText;
        dockStatusCard.querySelector('strong').textContent = item?.title || '';
        dockStatusCard.querySelector('[data-major-role="turns"]').textContent = fraction;
        trackHead.setAttribute('aria-expanded', String(showDetails));
        trackEnd.hidden = !track || !showDetails;
        trackEnd.disabled = director.busy || actionRunning;
        trackEnd.textContent = episode ? '结束当前剧情' : stage ? '结束事件推进' : '结束当前事件';
        const panel = window.querySelector('[data-major-card]');
        panel.hidden = !track;
        panel.querySelector('small').textContent = label + stageText;
        panel.querySelector('strong').textContent = item?.title || '';
        panel.querySelector('[data-major-role="turns"]').textContent = (state?.enabled ? '' : '已暂停 · ') +
            (stage?.awaitingNext ? '等待准备下一阶段' : stage?.stageIndex === 0 && !item?.danger ? '起始事件待生效' : track ?
                '已推进 ' + track.turns + ' 回合 · ' + (track.ending === 'smart' ? '智能收尾' : '共 ' + track.duration + ' 回合') : '');
        panel.querySelector('button').disabled = !track || director.busy || actionRunning;
        panel.querySelector('button').textContent = trackEnd.textContent;
        diceFeedback.textContent = failed ? '生成失败' : preparing || actionRunning ? '准备中…' : needsConfirmation ? '等待确认' : '';
        mini('label').textContent = failed ? '生成失败 · 已暂停' : get('event-label').textContent;
        mini('title').textContent = failed ? failure.title || '事件未生成成功' : (preparing || actionRunning ? '正在准备事件…' : (current?.title || (state ? '本轮暂无事件' : '请先打开一个聊天')));
        mini('hint').textContent = failed ? failure.hint || failure.message : !state?.enabled ? '已暂停。勾选上方开关后才会继续随机事件；主聊天可以正常使用。' : (preparing || actionRunning ? (director.fill?.kind === 'instant' ? '正在读取当前情境，生成临时候选并抽取一次…' : '准备完成后会在这里显示抽取结果。') : (current ? get('event-hint').textContent : (director.busy ? '主 AI 正在生成，请稍后再投掷。' : state?.diceMode === 'instant' ? '每次投掷重新读取当前情境，临时生成并抽取一次。战斗只围绕战斗，约会只围绕约会；不会保存池子。' : '点击下方按钮抽取，继续主聊天时生效。')));
        mini('reveal').hidden = !current || failed || preparing || actionRunning; mini('content').textContent = sceneDetail(current);
        mini('notice').textContent = failed ? failure.advice || '' : (preparing || actionRunning ? '' : (state?.error || eventNotice || stoppedNotice));
        failureActions.hidden = !failure;
        inspect.hidden = !failed || !reports.has(failure);
        inspect.onclick = inspect.hidden ? null : () => viewer.open(reports.get(failure));
        failureDetails.hidden = !failed || !failure.hint;
        if (failureDetails.hidden || shownFailureId !== failure.id) failureDetails.open = false;
        failureDetails.querySelector('p').textContent = failureDetails.hidden ? '' : failure.message;
        const logHost = failureDetails.hidden || failure.formatStreak >= 3 ? failureActions : failureDetails;
        if (logsButton.parentElement !== logHost) logHost.append(logsButton);
        eventWindow.querySelector('footer').hidden = Boolean(failure);
        const retry = eventWindow.querySelector('[data-mini-action="retry"]');
        retry.disabled = !state?.enabled || director.busy || preparing || actionRunning;
        const rollMini = eventWindow.querySelector('[data-mini-action="roll"]');
        rollMini.textContent = '点击投掷';
        if (state?.majorEvent && !state.majorEvent.started && !disc?.guide) {
            button('prepare-pool').disabled = button('regenerate-pool').disabled = true;
        }
        rollMini.disabled = !state?.enabled || (pending ? button('reroll').disabled
            : director.busy || preparing || actionRunning || Boolean(failure));
        retry.textContent = preparing || actionRunning ? '正在重试…' : failure?.action || '重新生成';
        if (storyActive) {
            const title = episode?.event.title || (state?.storyHalted ? '剧情已停止' : '等待下一段剧情');
            const hint = episode ? `依据 ${episode.reference || episode.date || state.storyReferenceLabel || state.storyDate || '当前剧情'} · 已展开 ${episode.turns} 回合。继续主聊天，按设定方式收尾；不满意可重新投掷。`
                : inDoupo && !state.enabled ? '斗破联动已开启。勾选「开启随机事件」后即可投掷。'
                    : inDoupo ? '已启用斗破联动，投掷时会按本局进度准备剧情。'
                        : indexed(state?.storyIndex) ? '剧情索引已保存。点击投掷即可准备下一段剧情。'
                            : '请先手动读取世界书，建立剧情索引后再投掷。';
            get('event-trigger-label').textContent = '世界书剧情';
            get('event-probability').textContent = inDoupo ? '斗破专属索引' : indexed(state?.storyIndex) ? state.storyReferenceLabel || '索引已就绪' : '等待读取剧情索引';
            get('event-label').textContent = `${storyLabel} · ${episode ? '持续推进' : '尚未开始'}`;
            get('event-title').textContent = title;
            get('event-hint').textContent = episode ? episode.event.summary || episode.reference || episode.date || '继续主聊天以推进剧情' : hint;
            get('event-reveal').hidden = !episode; get('event-content').textContent = episode?.event.content || '';
            window.querySelector('.red-event-footnote').textContent = inDoupo
                ? '按本局进度从斗破专属索引准备剧情。可随时暂停、重投或结束。'
                : '优先读取临近剧情，日期无法定位时参考当前提示词和近期正文。可随时暂停、重投或结束。';
            if (!failed && !preparing && !actionRunning) { mini('label').textContent = get('event-label').textContent; mini('title').textContent = title; mini('hint').textContent = hint; }
            if (preparing) mini('hint').textContent = inDoupo ? '正在核对本局进度，准备斗破剧情…'
                : director.fill?.kind === 'story-index' ? indexProgress(state,director.fill) : '正在读取日期或当前提示词中的剧情，准备大纲…';
            mini('reveal').hidden = !episode || failed; mini('content').textContent = episode?.event.content || '';
            button('reroll').disabled = !state?.enabled || director.busy || preparing || actionRunning;
            rollMini.disabled = !state?.enabled || director.busy || preparing || actionRunning || Boolean(failure);
        }
        if (track && !episode && !failed && !preparing && !actionRunning) mini('hint').textContent = label + stageText + ' · ' + fraction + '　' + mini('hint').textContent;
        button('reroll').disabled = failed ? retry.disabled : rollMini.disabled;
        button('reroll').textContent = failed ? retry.textContent : pending || director.runningEvent(state) ? '重新投掷' : '点击投掷';
        if (state?.enabled && (director.fill?.waitingPrompt)) {
            const title = '正在等待酒馆组装提示词…';
            const hint = '记忆插件或其他扩展可能正在处理请求，请稍候。';
            mini('title').textContent = title;
            mini('hint').textContent = hint;
            get('event-notice').textContent = get('pool-notice').textContent = title + hint;
        }

        if (!failure) shownFailureId = null;
        const showFailure = failed && shownFailureId !== failure.id;
        if (showFailure) { shownFailureId = failure.id; eventWindow.hidden = false; }
        renderPool(state); tour.refresh(); viewer.refresh(); reflow();
        if (showFailure) positionEvent(true);
        if (page === 'logs') diagnosticsUI.refresh();
    }
    async function eventAction(action, fromPanel = false) {
        if (missingPreset() && !['end-major','open-dice'].includes(action)) { eventWindow.hidden = true; open('settings'); return; }
        if (action === 'open-dice') { showEvent(); return; }
        if (!fromPanel && (action === 'roll' || action === 'retry')) showEvent();
        const state = director.state(), currentOwner = state?.owner;
        if (action === 'confirm-event') {
            if (director.confirmEvent()) eventNotice = '已确认，继续主聊天；成功生效后准备相关后续。';
            refresh(); return;
        }
        const cancellingMajor = action === 'end-major' || (action === 'reroll' && state?.majorEvent && !state.majorEvent.started);
        if (!state || (!state.enabled && !cancellingMajor) || eventTask || director.busy || (!cancellingMajor && (director.fill)) || (action === 'roll' && (state.pendingEvent || (state.refillStopped && state.generationFailure)))) return;
        const token = { action, owner: currentOwner }; eventTask = token;
        try {
            const replacing = action !== 'end-major' && director.runningEvent(state);
            eventNotice = replacing ? '' : action === 'roll' ? '正在投掷并准备事件…' : '正在更新事件池…';
            const task = director.perform(action);
            token.signal = (director.fill)?.controller.signal;
            refresh();
            const done = await task;
            if (disposed || eventTask !== token || director.state()?.owner !== currentOwner) return;
            if (done === null) return;
            refresh();
            const current = director.state();
            if (!done && current?.pendingEvent && !current.refillStopped && !current.error) {
                eventNotice = '暂无可替换的候选，已保留当前事件。'; return;
            }
            eventNotice = replacing && done ? (current.pendingEvent?.confirmed === false ? '已投掷新事件，确认后开始推进。' : '新事件将在下一次回复时生效。')
                : action === 'end-major' && done ? (current?.storyMode ? '当前剧情已结束，等待你再次投掷。' : '当前事件线已结束，恢复普通事件池。') : done ? (['prepare-pool', 'regenerate-pool'].includes(action)
                    ? (current?.pendingEvent ? '事件池已更新，已抽取新事件。' : '事件池已更新。') : '')
                    : current?.poolGenerated && !current.eventPool.length && !current.discussion.guide && !current.refillStopped
                        ? '本轮没有剩余候选，可以手动更新事件池。' : '本次未启用新事件，请检查连接或稍后重试。';
        } catch (e) { if (!disposed && eventTask === token && director.state()?.owner === currentOwner) eventNotice = e.message; }
        finally { if (eventTask === token) eventTask = null; if (!disposed) refresh(); }
    }
    async function send(text = input.value) {
        if (missingPreset()) { open('settings'); return; }
        if (!String(text).trim() || director.discussion?.chatTask) return;
        const previous = input.value; notice = ''; input.value = '';
        try { await director.discussion.send(text); } catch (e) { input.value = previous; notice = e.message; }
        refresh();
    }
    function click(event) {
        const target = event.target.closest('button'); if (!target) return;
        if (target.matches('button[data-appearance]')) {
            const ctx = context();
            ctx.extensionSettings[appearanceKey] = target.dataset.appearance;
            ctx.saveSettingsDebounced?.();
            refresh(); return;
        }
        if (target.dataset.size) { try { setSize(target.dataset.size, true); } catch (e) { notice = e.message; refresh(); } return; }
        if (target.dataset.view) {
            if (target.dataset.view !== 'logs' && !tour.ready()) { tour.start(); return; }
            view(target.dataset.view);
            if (target.dataset.view === 'settings' && target.closest('.red-quick-row')) directory.show('trigger');
            return;
        }
        if (target.dataset.starter) { void send(target.dataset.starter); return; }
        const action = target.dataset.window; if (!action) return;
        notice = '';
        try {
            const proposal = director.state()?.discussion.proposal;
            if (action === 'close') { tour.stop(); window.hidden = true; lastFocus?.focus?.(); }
            else if (action === 'maximize') {
                window.classList.toggle('red-maximized'); const maximized = window.classList.contains('red-maximized');
                for (const property of ['width', 'height']) window.style.removeProperty(property);
                target.setAttribute('aria-label', maximized ? '还原窗口' : '放大窗口');
                for (const item of window.querySelectorAll('[data-size]')) item.setAttribute('aria-pressed', String(!maximized && item.dataset.size === window.dataset.size));
            }
            else if (action === 'send') { void send(); return; }
            else if (action === 'retry-chat') {
                if (missingPreset()) { open('settings'); return; }
                void director.discussion.send('', { retry: true }).catch(e => { notice = e.message; refresh(); });
            }
            else if (action === 'stop') director.discussion.stop();
            else if (action === 'accept' && !editingBrief) Promise.resolve(director.discussion.accept(proposal?.id))
                .catch(error => { notice = error.message; refresh(); });
            else if (action === 'edit-brief' && proposal) {
                editingBrief = true;
                const editor = get('brief-editor').querySelector('textarea');
                editor.value = proposal.summary;
                refresh();
                editor.focus();
            } else if (action === 'expand-brief') expandedBrief = !expandedBrief;
            else if (action === 'cancel-brief') editingBrief = false;
            else if (action === 'save-brief' && editingBrief && proposal) {
                const value = get('brief-editor').querySelector('textarea').value.trim();
                if (!value) { notice = '请填写剧情构想。'; refresh(); return; }
                const ctx = context();
                const state = director.state(ctx);
                proposal.summary = value;
                editingBrief = false;
                notice = '';
                director.save(ctx, state);
            }
            else if (action === 'reject') director.discussion.reject(proposal?.id);
            else if (action === 'cancel-guide') director.discussion.cancelGuide();
            else if (action === 'retry-guide') void director.discussion.prepareGuide();
            else if (action === 'clear') director.discussion.clearHistory();
            else if (action === 'roll') { showEvent(); return; }
            else if (action === 'reroll') {
                if (missingSetup()) { open('settings'); return; }
                if (director.state()?.refillStopped && director.state()?.generationFailure) { void eventAction('retry', true); return; }
                void eventAction(director.state()?.pendingEvent || director.state()?.storyEpisode ? 'reroll' : 'roll', true);
                return;
            }
            else if (['prepare-pool', 'regenerate-pool', 'end-major', 'confirm-event'].includes(action)) { void eventAction(action); return; }
        } catch (e) { notice = e.message; }
        refresh();
    }
    const keydown = event => {
        if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) { event.preventDefault(); void send(); }
    };
    const launch = event => { const target = event.target.closest('[data-launch]'); if (target) open(target.dataset.launch); };
    const throwDice = () => {
        if (eventWindow.hidden && (tour.firstUse() || missingPreset())) open('settings');
        else if (eventWindow.hidden) showEvent();
        else eventWindow.hidden = true;
    };
    function setEvents(enabled) {
        dismissOffer(true);
        if (enabled && missingSetup()) {
            eventWindow.hidden = true; open('settings'); return;
        }
        try {
            eventNotice = enabled ? '' : '随机事件已暂停';
            director.update({ enabled });
        } catch (error) { notice = eventNotice = error.message; }
        refresh();
    }
    const change = event => {
        try {
            if (event.target === get('enable-events')) return setEvents(event.target.checked);
            else if (event.target === get('persona')) { director.discussion.setPersona(event.target.value); notice = ''; }
            else if (event.target === get('default-persona')) {
                const ctx = context();
                if (ctx.extensionSettings) {
                    ctx.extensionSettings[PERSONA_PREFERENCES_KEY] = { defaultPersona: normalizePersona(event.target.value) };
                    ctx.saveSettingsDebounced?.();
                }
            } else return;
        } catch (e) { notice = e.message; }
        refresh();
    };
    const head = window.querySelector('header');
    const stopMainDrag = makeDraggable(window, head, { canDrag: () => !window.classList.contains('red-maximized') });
    const stopDiceDrag = makeDraggable(diceDock, floatingDie, { ignoreButtons: false, onMove: positionOffer });
    const stopStoryProgressDrag = makeDraggable(tracker, storyProgressButton, { ignoreButtons: false, onMove: rememberTracker });
    const stopTrackDrag = makeDraggable(tracker, trackHead, { ignoreButtons: false, onMove: rememberTracker });
    trackHead.addEventListener('click', () => {
        showDetails = !showDetails;
        if (showDetails) resetStoryProgress();
        else if (director.state()?.trackerDisplay === 'auto') showStoryProgress();
        refresh();
    });
    const stopEventDrag = makeDraggable(eventWindow, eventWindow.querySelector('header'), { constrain: constrainEventWindow });
    const miniClick = event => {
        const action = event.target.closest('[data-mini-action]')?.dataset.miniAction;
        if (action === 'close') eventWindow.hidden = true;
        else if (action === 'story-mode') toggleStory();
        else if (action === 'switch-mode') {
            try { director.update({ diceMode: director.state()?.diceMode === 'instant' ? 'pool' : 'instant' }); eventNotice = ''; }
            catch (e) { eventNotice = e.message; }
            refresh();
        }
        else if (['roll','retry'].includes(action) && missingSetup()) { eventWindow.hidden = true; open('settings'); }
        else if (action === 'roll') void eventAction(director.state()?.pendingEvent || director.state()?.storyEpisode ? 'reroll' : 'roll');
        else if (action === 'retry') void eventAction('retry');
        else if (action === 'confirm-event') void eventAction('confirm-event');
        else if (action === 'logs') { eventWindow.hidden = true; open('logs'); }
        else if (action === 'director') { eventWindow.hidden = true; open('events'); }
    };
    const miniChange = event => {
        if (event.target === mini('enabled')) setEvents(event.target.checked);
    };
    window.addEventListener('click', click); window.addEventListener('change', change); input.addEventListener('keydown', keydown); entry.addEventListener('click', launch);
    floatingDie.addEventListener('click', throwDice);
    storyProgressButton.addEventListener('click', toggleStoryProgress);
    const majorEnd = () => { void eventAction('end-major'); };
    trackEnd.addEventListener('click', majorEnd);
    eventWindow.addEventListener('click', miniClick);
    eventWindow.addEventListener('change', miniChange);
    doc.defaultView.addEventListener('resize', reflow);
    doc.defaultView.addEventListener('pageshow', resumeDice);
    doc.addEventListener('visibilitychange', resumeDice);
    compactViewport.addEventListener('change', refresh);
    doc.defaultView.visualViewport?.addEventListener('resize', reflow);
    doc.defaultView.visualViewport?.addEventListener('scroll', reflow);
    const menuButton = doc.createElement('button'); menuButton.id = 'red_director_menu'; menuButton.type = 'button'; menuButton.className = 'list-group-item flex-container flexGap5';
    menuButton.innerHTML = '<i class="fa-solid fa-moon extensionsMenuExtensionButton" aria-hidden="true"></i><span>导演系统-初月</span>';
    const fromMenu = () => open('chat'); menuButton.addEventListener('click', fromMenu);
    function mountMenu() { const menu = doc.querySelector('#extensionsMenu'); if (menu && !menuButton.isConnected) menu.append(menuButton); }
    mountMenu();
    const Observer = doc.defaultView?.MutationObserver;
    const observer = Observer ? new Observer(records => {
        if (!menuButton.isConnected) mountMenu();
        if (!miniCanvas.isConnected) restoreDice();
        else if (records.some(record => record.target === miniCanvas)) dice.redraw();
    }) : null;
    observer?.observe(doc.body, { childList: true, subtree: true });
    // Assigning canvas width or height clears the bitmap, even for the same value.
    observer?.observe(miniCanvas, { attributes: true, attributeFilter: ['width', 'height'] });
    refresh();
    return { refresh, open, dispose() {
        disposed = true; dice.dispose(); dismissOffer(); clearTimeout(idleTimer);
        if (replacement.open) replacement.close('keep');
        replacement.remove(); delete director.confirmReplacement;
        doc.defaultView.removeEventListener('pageshow', resumeDice);
        doc.removeEventListener('visibilitychange', resumeDice);
        resetStoryProgress();
        hideStoryCue(); storyCue.remove();
        stopMainDrag(); stopDiceDrag(); stopStoryProgressDrag(); stopTrackDrag(); tracker.remove(); stopEventDrag();
        doc.defaultView.removeEventListener('resize', reflow);
        compactViewport.removeEventListener('change', refresh);
        doc.defaultView.visualViewport?.removeEventListener('resize', reflow);
        doc.defaultView.visualViewport?.removeEventListener('scroll', reflow);
        trackEnd.removeEventListener('click', majorEnd);
        eventWindow.removeEventListener('click', miniClick); eventWindow.remove();
        eventWindow.removeEventListener('change', miniChange);
        floatingDie.removeEventListener('click', throwDice); diceDock.remove();
        storyProgressButton.removeEventListener('click', toggleStoryProgress);
        if (director.requestStoryReading === showStoryIntro) director.requestStoryReading = null;
        tour.dispose(); storyIntro.remove();
        viewer.dispose(); diagnosticsUI.dispose();
        updateUI.dispose();
        observer?.disconnect(); menuButton.removeEventListener('click', fromMenu); menuButton.remove(); entry.removeEventListener('click', launch); entry.remove();
        window.removeEventListener('click', click); window.removeEventListener('change', change); input.removeEventListener('keydown', keydown);
        window.remove();
    } };
}
