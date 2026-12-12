import { setupTour } from './setup-tour.js';
import { missingConnectionField } from './connections.js';
import { mountDiagnosticsUI } from './diagnostics-ui.js';
import { makeDraggable, placeWidget, visibleViewport } from './window-placement.js';
import { PERSONAS, PERSONA_PREFERENCES_KEY, discussionPersona, normalizePersona } from './personas.js';
import { mountUpdateUI } from './update-ui.js';
import { CURRENT_VERSION } from './updates.js';
import { foldSettingsHelp } from './settings-layout.js';
import { linked } from './doupo.js';

const WORKSPACE_KEY = 'random_event_director_workspace_ui_v1';
const WINDOW_SIZES = new Set(['small', 'medium', 'large']);
const STORY_PROGRESS_DURATION = 7000;
const STORY_CUE_DURATION = 2500;
// A faceted D10 silhouette, not a six-sided pip die. Decorative faces do not represent an event probability roll.
const D10 = `<svg class="red-d10" viewBox="0 0 100 108" aria-hidden="true" focusable="false"><path class="red-die-shadow" d="M50 7 89 38 79 76 50 100 21 76 11 38Z"/><path class="red-die-face red-die-face-top" d="M50 7 11 38 50 29 89 38Z"/><path class="red-die-face red-die-face-left" d="M11 38 21 76 37 63 50 29Z"/><path class="red-die-face red-die-face-center" d="M50 29 37 63 50 89 63 63Z"/><path class="red-die-face red-die-face-right" d="M89 38 79 76 63 63 50 29Z"/><path class="red-die-face red-die-face-bottom" d="M21 76 50 100 79 76 63 63 50 89 37 63Z"/><path class="red-die-edges" d="M50 7 89 38 79 76 50 100 21 76 11 38Z M11 38 50 29 89 38 M50 7V29 M50 29 37 63 21 76 M50 29 63 63 79 76 M37 63 50 89 63 63 M50 89V100"/><text class="red-die-number" x="50" y="64" text-anchor="middle">10</text><path class="red-die-glint" d="M46 17h8 M50 13v8"/></svg>`;

export function mountWorkspace(director, context, settings, settingsHost, doc = document) {
    doc.querySelector('#red_director_window')?.remove(); doc.querySelector('#red_director_entry')?.remove();
    doc.querySelector('#red_director_dice_dock')?.remove();
    doc.querySelector('#red_director_story_cue')?.remove();
    doc.querySelector('#red_director_event_window')?.remove();
    const window = doc.createElement('section');
    window.id = 'red_director_window'; window.className = 'red-window'; window.hidden = true;
    window.setAttribute('role', 'dialog'); window.setAttribute('aria-label', '导演系统-初月');
    window.innerHTML = `<header class="red-window-head"><div class="red-window-title"><span class="red-moon" aria-hidden="true">☾</span><div><strong>导演系统-初月</strong><small>先聊想法，再决定下一幕</small></div></div>
      <div class="red-window-tools"><div class="red-size-switch" role="group" aria-label="窗口大小"><button type="button" data-size="large" aria-label="大窗口" aria-pressed="false">大</button><button type="button" data-size="medium" aria-label="中窗口" aria-pressed="true">中</button><button type="button" data-size="small" aria-label="小窗口" aria-pressed="false">小</button></div><button type="button" data-window="maximize" aria-label="放大窗口" title="放大 / 还原">⛶</button><button type="button" data-window="close" aria-label="关闭导演窗口" title="关闭">×</button></div></header>
      <nav class="red-tabs" aria-label="导演系统页面"><button type="button" data-view="chat" aria-pressed="true">剧情讨论</button><button type="button" data-view="events" aria-pressed="false">随机事件</button><button type="button" data-view="pool" aria-pressed="false">事件池</button><button type="button" data-view="settings" aria-pressed="false">设置</button><button type="button" data-view="logs" aria-pressed="false">诊断日志</button></nav><div class="red-owner" data-window-role="owner"></div>
      <div class="red-chat-view" data-page="chat"><div class="red-persona-chatbar"><small data-window-role="persona-hint"></small><label>聊天人设 <select data-window-role="persona" aria-label="小窗聊天人设"></select></label></div><div class="red-guide-status" data-window-role="guide-status"></div>
        <div class="red-transcript" data-window-role="messages" role="log" aria-label="导演讨论记录" aria-live="polite"></div>
        <div class="red-proposal" data-window-role="proposal" hidden><div class="red-summary-card"><strong><span aria-hidden="true">✧</span> 本次方向总结</strong><p data-window-role="summary"></p></div><div class="red-window-actions"><button type="button" data-window="accept">应用到下一次事件</button><button type="button" data-window="reject">不应用</button></div><small>也可以直接继续讨论，上一份未确认总结会自动作废。</small></div>
        <p class="red-window-notice" data-window-role="notice" role="status"></p>
        <div class="red-composer"><textarea rows="2" maxlength="4000" aria-label="导演讨论输入" placeholder="说说你想要的方向…\nEnter 发送，Shift+Enter 换行"></textarea><button type="button" data-window="send" aria-label="发送导演讨论">发送</button><button type="button" data-window="stop" hidden>停止</button></div>
        <footer class="red-chat-footer"><button type="button" data-window="clear">清空讨论记录</button><small>仅当前聊天 · 确认后只影响一次事件</small></footer>
      </div><div class="red-events-view" data-page="events" hidden>
        <div class="red-page-heading"><span class="red-eyebrow">故事的下一幕</span><h2>随机事件</h2><p>一点意外，让故事自然往前走。</p></div>
        <label class="red-event-toggle"><input type="checkbox" data-window-role="enable-events">开启本聊天的随机事件</label>
        <aside class="red-major-status" data-major-card hidden><small>重大事件</small><strong data-major-role="title"></strong><span data-major-role="turns"></span><button type="button" data-window="end-major">结束重大事件</button></aside>
        <div class="red-event-stats"><div><small>可用事件</small><strong data-window-role="event-count"></strong></div><div><small data-window-role="event-trigger-label">触发概率</small><strong data-window-role="event-probability"></strong></div></div>
        <div class="red-event-actions"><button type="button" class="red-dice-button" data-window="roll" aria-label="投掷十面骰，启用一个事件">${D10}<span data-window-role="dice-label">投掷并启用事件</span></button><div class="red-event-pool-actions"><button type="button" data-window="prepare-pool">准备 / 更新事件池</button><button type="button" data-window="reroll" title="废弃待用事件，从剩余候选中重新随机抽取">重新投掷</button></div></div>
        <button type="button" class="red-pool-link" data-view="pool">完整事件池 →</button>
        <article class="red-event-card"><div class="red-event-card-label"><span aria-hidden="true">☾</span><span data-window-role="event-label"></span></div><h3 data-window-role="event-title"></h3><p data-window-role="event-hint"></p><details data-window-role="event-reveal" hidden><summary>查看事件内容（可能剧透）</summary><p data-window-role="event-content"></p></details><button type="button" data-window="confirm-event" hidden>确认并推进</button></article>
        <p class="red-event-notice" data-window-role="event-notice" role="status"></p><small class="red-event-footnote">点击骰子自动开启当前聊天并抽取一个事件；继续主聊天时生效，不会自动发送消息。</small>
        <div class="red-event-recent"><small>最近触发</small><span data-window-role="event-recent"></span></div><button type="button" class="red-text-button" data-view="settings">调整概率、上下文与预设 →</button>
      </div><div class="red-pool-view" data-page="pool" hidden><div class="red-page-heading"><span class="red-eyebrow">当前聊天 · 可能剧透</span><h2>完整事件池</h2><p data-window-role="pool-count"></p></div><div class="red-window-actions"><button type="button" data-window="regenerate-pool">重新生成</button></div><p class="red-help">重新生成会废弃普通候选池并重新生成，已抽取事件保留。</p><p class="red-event-notice" data-window-role="pool-notice" role="status"></p><div data-window-role="pool-list"></div><button type="button" data-view="events">返回随机事件</button></div><div class="red-settings-view" data-page="settings" hidden><div class="red-page-heading"><span class="red-eyebrow">让初月更懂你的故事</span><h2>导演设置</h2><button type="button" class="menu_button" data-tour-start>新手引导</button></div><p class="red-settings-intro">配置副 AI、预设与随机事件。API 连接和预设库可共用，当前聊天的选择独立保存。</p></div><div class="red-diagnostics-view" data-page="logs" hidden></div>`;
    const diceDock = doc.createElement('div'); diceDock.id = 'red_director_dice_dock';
    diceDock.innerHTML = `<aside id="red_director_dock_status" class="red-major-status" data-major-card hidden aria-labelledby="red_director_dock_status_label">
        <button type="button" class="red-track-head" aria-expanded="false"><small id="red_director_dock_status_label"></small><span data-major-role="turns"></span><strong data-major-role="title"></strong></button>
        <p class="red-story-card-hook" hidden></p><button type="button" data-major-action="end" hidden>结束当前事件</button>
        <div class="red-story-countdown" hidden aria-hidden="true"><span></span></div>
        </aside>
        <button type="button" class="red-story-progress-toggle" hidden aria-controls="red_director_dock_status" aria-expanded="false" aria-label="查看剧情进度"><span aria-hidden="true">☾</span><b></b></button>
        <button type="button" class="red-floating-die" aria-label="投掷十面骰，启用一个事件">${D10}</button><span class="red-dice-feedback" role="status" aria-live="polite"></span>`;
    const storyCue = doc.createElement('div'); storyCue.id = 'red_director_story_cue'; storyCue.hidden = true;
    storyCue.setAttribute('role', 'status'); storyCue.textContent = '新剧情触发';
    const eventWindow = doc.createElement('section'); eventWindow.id = 'red_director_event_window'; eventWindow.hidden = true;
    eventWindow.setAttribute('role', 'dialog'); eventWindow.setAttribute('aria-label', '本轮随机事件');
    eventWindow.innerHTML = `<header class="red-mini-head"><div class="red-mini-titlebar"><span>☾ <span data-mini="label">本轮随机事件</span></span><button type="button" data-mini-action="director">打开导演系统 <span aria-hidden="true">↗</span></button><button type="button" data-mini-action="close" aria-label="关闭事件小窗">×</button></div><div class="red-mini-toolbar"><label class="red-mini-toggle"><input type="checkbox" data-mini="enabled"> 开启随机事件</label><button type="button" class="red-mini-mode-stack" data-mini="dice-mode" data-mini-action="switch-mode" data-mode="pool" aria-label="切换投掷方式，当前常规投掷"><span class="red-mini-mode-card" data-mode-card="pool" aria-hidden="true"><strong>常规投掷</strong><small>从当前事件池中抽取</small></span><span class="red-mini-mode-card" data-mode-card="instant" aria-hidden="true"><strong>即时投掷</strong><small>围绕眼前情境，即时生成并抽取</small></span></button></div></header><div class="red-mini-body"><div class="red-mini-event"><h3 data-mini="title"></h3><p data-mini="hint"></p><details data-mini="reveal" hidden><summary>查看事件内容（可能剧透）</summary><p data-mini="content"></p></details><p data-mini="notice" role="status" aria-live="polite"></p><div class="red-mini-failure-actions" data-mini="failure-actions" hidden><button type="button" data-mini-action="retry">重试生成</button><button type="button" data-mini-action="logs">查看日志</button></div></div></div><footer><button type="button" data-mini-action="roll">点击投掷</button></footer>`;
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
    storyIntro.innerHTML = `<h3 id="red_story_intro_title">黄昏，从读懂世界开始</h3><p>首次使用或升级旧索引，需要将关联世界书交给副 AI 阅读，标注剧情日期。之后有正文时间就读取临近剧情，没有时间就参考当前提示词中实际注入的剧情；通用设定继续保留。</p><p data-story-intro-status role="status" aria-live="polite"></p><div><button type="button" data-story-intro="later">稍后再读</button><button type="button" data-story-intro="read">读取世界书</button></div>`;
    doc.body.append(storyIntro);
    const introRead = storyIntro.querySelector('[data-story-intro="read"]');
    const introStatus = storyIntro.querySelector('[data-story-intro-status]');
    function showStoryIntro() {
        const state = director.state();
        if (disposed || !director.settingsState()?.storyMode || linked(context(),state) || state?.storyIndex?.version === 2) return;
        introStatus.textContent = state ? '点击读取后才会调用副 AI；读取完成后再投掷剧情。' : '请先打开一个角色聊天，再读取关联世界书。';
        introRead.disabled = !state || director.busy || Boolean(director.fill);
        if (!storyIntro.open) { if (storyIntro.showModal) storyIntro.showModal(); else storyIntro.setAttribute('open', ''); }
    }
    const closeStoryIntro = () => { if (storyIntro.close) storyIntro.close(); else storyIntro.removeAttribute('open'); };
    storyIntro.querySelector('[data-story-intro="later"]').addEventListener('click', closeStoryIntro);
    introRead.addEventListener('click', async () => {
        const owner = director.state()?.owner; introRead.disabled = true; introStatus.textContent = '正在阅读世界书并标注剧情时间…';
        try {
            const done = await director.story.prepare({ replace: true, manual: true, rebuild: true, indexOnly: true });
            if (disposed || director.state()?.owner !== owner) return;
            if (done) { eventNotice = '世界书时间索引已保存，点击投掷即可开始剧情。'; closeStoryIntro(); }
            else introStatus.textContent = director.state()?.error || '暂时无法读取，请结束正在运行的任务后重试。';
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
    settings.after(window.querySelector('.red-update-settings'));
    foldSettingsHelp(window.querySelector('[data-page="settings"]'));
    for (const select of [get('persona'), get('default-persona')]) for (const persona of PERSONAS) {
        const option = doc.createElement('option'); option.value = persona.id; option.textContent = persona.name; select.append(option);
    }
    const button = name => window.querySelector(`[data-window="${name}"]`);
    const input = window.querySelector('textarea[aria-label="导演讨论输入"]');
    const diagnosticsUI = mountDiagnosticsUI(window.querySelector('[data-page="logs"]'), director.diagnostics, doc);
    let page = 'chat', owner = null, notice = '', eventNotice = '', pendingId = null, transcriptKey = '', poolKey = '', lastFocus = null;
    let disposed = false, eventTask = null, diceAnimating = false, diceTimer = null, animationUntil = 0, shownFailureId = null;
    let storyProgressTurn = null, storyProgressTimer = null, storyProgressFade = null;
    let storyCountdownMotion = null, storyCueEpisode = null, storyCueTimer = null, storyCueMotion = null;
    const mini = name => eventWindow.querySelector(`[data-mini="${name}"]`);
    const compactViewport = doc.defaultView.matchMedia('(max-width: 600px), (pointer: coarse)');
    const reducedMotion = doc.defaultView.matchMedia('(prefers-reduced-motion: reduce)');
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
        if (storyCueTimer !== null) doc.defaultView.clearTimeout(storyCueTimer);
        storyCueTimer = null;
        storyCueMotion?.cancel();
        storyCueMotion = null;
        storyCue.hidden = true;
    }
    function showStoryCue() {
        storyCue.hidden = false;
        if (!reducedMotion.matches) {
            storyCueMotion = storyCue.animate?.([
                { opacity: 0, clipPath: 'inset(0 48%)', easing: 'ease-out' },
                { opacity: 1, clipPath: 'inset(0)', offset: .16 },
                { opacity: 1, clipPath: 'inset(0)', offset: .76, easing: 'ease-in' },
                { opacity: 0, clipPath: 'inset(0)' },
            ], { duration: STORY_CUE_DURATION, easing: 'linear', fill: 'both' });
        }
        storyCueTimer = doc.defaultView.setTimeout(() => {
            hideStoryCue();
            if (!disposed) refresh();
        }, STORY_CUE_DURATION);
    }
    function reflow() {
        if (tracker.style.left) placeWidget(tracker);
        for (const widget of [window, diceDock]) placeWidget(widget);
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
        for (const panel of window.querySelectorAll('[data-page]')) panel.hidden = panel.dataset.page !== page;
        for (const tab of window.querySelectorAll('.red-tabs [data-view]')) tab.setAttribute('aria-pressed', String(tab.dataset.view === page));
        if (page === 'logs') diagnosticsUI.refresh();
    }
    function open(name = 'chat') {
        const missing = missingConnectionField(director.connection?.read());
        const autoGuide = name !== 'logs' && tour.firstUse();
        if ((missing || autoGuide) && name !== 'logs') name = 'settings';
        if (name === 'chat' && !director.state()) name = 'settings';
        lastFocus = doc.activeElement; window.hidden = false; view(name); refresh(); placeWidget(window);
        if (missing && name === 'settings') {
            const panel = settings.querySelector('.red-connection'); panel.open = true;
            const target = missing === 'save' ? panel.querySelector('[data-connection-action="save"]') : panel.querySelector('[data-connection="' + missing + '"]');
            target.scrollIntoView({block:'nearest'}); target.focus({preventScroll:true});
        }
        if (autoGuide) tour.start();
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
    function renderPool(state) {
        const pending = state?.pendingEvent?.event;
        const candidates = state?.eventPool || [], guided = (state?.discussion?.guide?.pool || []).filter(item => item.id !== pending?.id);
        get('pool-count').textContent = `已抽取 ${pending ? 1 : 0} · ${state?.majorEvent ? '重大事件相关候选' : '普通候选'} ${candidates.length} · 本次方向候选 ${guided.length}`;
        const key = JSON.stringify([state?.owner, pending, candidates, guided, state?.majorEvent?.id]);
        if (key === poolKey) return;
        poolKey = key; const list = get('pool-list'); list.replaceChildren();
        for (const [label, events] of [['已抽取 · 等待本轮生效', pending ? [pending] : []], [state?.majorEvent ? '重大事件相关事件池' : '普通事件池', candidates], ['本次讨论方向 · 仅生效一次', guided]]) {
            if (!events.length) continue;
            const heading = doc.createElement('h3'); heading.textContent = label; list.append(heading);
            for (const event of events) {
                const detail = doc.createElement('details'), title = doc.createElement('summary'), content = doc.createElement('p');
                title.textContent = `${event.severity === 'major' ? '重大 · ' : ''}${event.title}`; content.textContent = event.content; detail.append(title, content); list.append(detail);
            }
        }
        if (!list.childNodes.length) { const empty = doc.createElement('p'); empty.textContent = state ? '事件池还没有内容。到随机事件页准备事件，或直接点击骰子。' : '请先打开一个聊天。'; list.append(empty); }
    }
    function refresh() {
        director.syncDoupoMode();
        const state = director.state(), disc = state?.discussion, currentOwner = state?.owner || null;
        const sameChat = owner === currentOwner;
        const storyActive = Boolean(director.settingsState()?.storyMode);
        const inDoupo = linked(context(),state);
        const storyLabel = inDoupo ? '斗破剧情' : '黄昏剧情';
        if (inDoupo && storyIntro.open) closeStoryIntro();
        for (const surface of [window, eventWindow, diceDock]) surface.classList.toggle('red-dusk', storyActive);
        window.querySelector('[data-page="events"] .red-page-heading h2').textContent = storyActive ? storyLabel : '随机事件';
        window.querySelector('[data-page="events"] .red-page-heading p').textContent = storyActive ? '读懂世界，让一段故事慢慢展开。' : '一点意外，让故事自然往前走。';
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
            text.textContent = director.discussion?.guideTask ? '正在准备本次方向…' : (disc.guide.pool.length ? '等待下一次事件 · 仅生效一次' : '本次方向尚未准备好');
            const cancel = doc.createElement('button'); cancel.type = 'button'; cancel.dataset.window = 'cancel-guide'; cancel.textContent = '取消方向'; cancel.disabled = director.busy;
            guideStatus.append(text, cancel);
            const summary = doc.createElement('p'); summary.textContent = disc.guide.summary; guideStatus.append(summary);
            if (!disc.guide.pool.length && !director.discussion?.guideTask) { const retry = doc.createElement('button'); retry.type = 'button'; retry.dataset.window = 'retry-guide'; retry.textContent = '重新准备'; guideStatus.append(retry); }
            if (state.pendingEvent?.cycleKey && state.pendingEvent.guideId !== disc.guide.id) { const hint = doc.createElement('small'); hint.textContent = '当前已准备的回合保留原安排；本方向用于下一次新事件。'; guideStatus.append(hint); }
            if (!state.enabled) { const hint = doc.createElement('small'); hint.textContent = '请在设置中开启本聊天的随机事件导演。'; guideStatus.append(hint); }
        } else guideStatus.textContent = disc?.lastUsed ? '上次方向已使用并清空 · 新事件按普通设置生成' : (disc?.proposal ? '总结尚未应用' : '自由讨论 · 当前没有待用方向');
        get('proposal').hidden = !disc?.proposal; get('summary').textContent = disc?.proposal?.summary || '';
        button('accept').disabled = director.busy;
        const running = Boolean(director.discussion?.chatTask);
        button('send').disabled = !state || running; button('send').hidden = running; button('stop').hidden = !running;
        button('clear').disabled = !state || running; input.disabled = !state;
        get('notice').textContent = notice || disc?.error || '';
        const pending = state?.pendingEvent?.event;
        if (pendingId !== (pending?.id || null)) { pendingId = pending?.id || null; get('event-reveal').open = false; mini('reveal').open = false; eventNotice = ''; }
        get('enable-events').checked = Boolean(state?.enabled); get('enable-events').disabled = !state;
        mini('enabled').checked = Boolean(state?.enabled); mini('enabled').disabled = !state;
        const diceMode = state?.diceMode || 'pool';
        mini('dice-mode').dataset.mode = diceMode;
        mini('dice-mode').hidden = storyActive;
        mini('dice-mode').setAttribute('aria-label', `切换投掷方式，当前${diceMode === 'instant' ? '即时投掷' : '常规投掷'}`);
        mini('dice-mode').disabled = !state || director.busy || Boolean(director.fill || director.discussion?.guideTask || state.majorEvent || state.progression);
        get('event-count').textContent = state ? `${state.eventPool.length} / ${state.targetCount}` : '—';
        get('event-trigger-label').textContent = state?.diceMode === 'instant' ? '即时情境' : state?.progressionMode ? '事件推进' : state?.fixedRoundEnabled ? '固定回合触发' : '触发概率';
        get('event-probability').textContent = state ? (state.diceMode === 'instant' ? '手动 · 一次' : state.progressionMode ? '每事件 3 回合' : state.fixedRoundEnabled ? `每 ${state.fixedRoundInterval} 回合` : `${state.triggerProbability}%`) : '—';
        const actionRunning = Boolean(eventTask), rolling = diceAnimating || (eventTask?.owner === currentOwner && eventTask?.action === 'roll');
        const preparing = Boolean(director.fill || director.discussion?.guideTask);
        const failure = state?.refillStopped ? state.generationFailure : null;
        const failed = Boolean(failure && !preparing && !actionRunning);
        const needsConfirmation = Boolean(pending && state.diceMode !== 'instant' && state.progressionMode && !state.pendingEvent.confirmed);
        get('event-label').textContent = pending ? (pending.instant ? '即时情境 · 等待本轮生成' : needsConfirmation ? '已抽取 · 等待确认' : state.progressionMode ? '已确认 · 等待本轮生成' : '已抽取 · 等待本轮生成') : (preparing || actionRunning ? '初月正在准备事件' : '下一次意外，尚未揭晓');
        get('event-title').textContent = pending?.title || (state ? '让故事多一点可能' : '请先打开一个聊天');
        get('event-hint').textContent = pending ? (pending.instant ? '即时情境事件已准备。下一次主聊天使用一次；临时候选池已丢弃，普通池保留。' : state.progressionMode
            ? (needsConfirmation ? '可以查看内容、重新投掷，或确认并推进。未确认不会使用这个事件，也不会改变事件池方向。'
                : state.progression?.stageIndex > 0 ? '后续已自动抽取，继续主聊天即可；当前事件收尾后自动抽取下一个。'
                    : '继续主聊天；成功生效后自动生成相关池并开始后续事件。') : state.majorEvent && pending.id === state.majorEvent.id
            ? `重大事件已准备，从首次成功回复开始计时，预计 ${state.majorEvent.duration} 回合。`
            : '事件已准备，将在对应的正常生成中生效；成功回复后结束本次注入。') : '保持自然的随机触发，或亲手掷骰，迎接一个小变化。';
        get('event-reveal').hidden = !pending; get('event-content').textContent = pending?.content || '';
        for (const confirm of [button('confirm-event'), confirmMini]) {
            confirm.hidden = !needsConfirmation; confirm.disabled = !state?.enabled || director.busy || preparing || actionRunning;
        }
        get('event-recent').textContent = state?.recentEvent?.title || '暂无';
        window.querySelector('.red-event-footnote').textContent = state?.diceMode === 'instant'
            ? '即时情境只生成当前活动相关的候选，随机抽取一次后丢弃临时池。每次投掷额外调用副 AI；不自动抽取，不启动持续推进。' : state?.progressionMode
            ? '骰子打开操作小窗。确认起始事件后，后续事件会依次展开；可随时暂停或结束。'
            : '骰子打开操作小窗；勾选开启后，点击框内投掷按钮抽取事件。继续主聊天时生效，不会自动发送消息。';
        const stoppedNotice = state?.refillStopped && !preparing && !actionRunning ? '事件生成已暂停。' : '';
        const failureNotice = failed ? [failure.message, failure.advice].filter(Boolean).join(' ') : '';
        get('event-notice').textContent = failureNotice || state?.error || eventNotice || stoppedNotice || (!state?.enabled && state ? '已暂停；在骰子小窗或上方勾选“开启随机事件”后继续。' : '');
        get('pool-notice').textContent = failureNotice || state?.error || eventNotice || stoppedNotice || '';
        // The die always remains draggable and can reopen the current event, even while a request is busy.
        button('roll').disabled = false; floatingDie.disabled = false;
        button('prepare-pool').disabled = !state?.enabled || director.busy || preparing || actionRunning;
        button('reroll').disabled = !state || director.busy || (preparing && !(state.majorEvent && !state.majorEvent.started && !director.discussion?.guideTask)) || actionRunning;
        button('regenerate-pool').disabled = !state?.enabled || director.busy || preparing || actionRunning;
        get('dice-label').textContent = '打开骰子小窗';
        button('roll').classList.toggle('red-is-rolling', rolling); floatingDie.classList.toggle('red-is-rolling', rolling);
        floatingDie.classList.toggle('red-die-ready', Boolean(pending));
        const diceTitle = '打开骰子小窗，查看事件或选择投掷；不会自动投掷';
        floatingDie.title = diceTitle; button('roll').title = diceTitle;
        floatingDie.setAttribute('aria-busy', String(actionRunning || preparing)); button('roll').setAttribute('aria-busy', String(actionRunning || preparing));
        diceDock.hidden = Boolean(director.settingsState()?.hideDice);
        const major = state?.progression || state?.majorEvent;
        const episode = storyActive ? state?.storyEpisode : null;
        const track = episode || major;
        const item = track?.event || (!needsConfirmation && pending);
        const kind = episode ? (inDoupo ? 'doupo' : 'story') : state?.progression ? 'chain' : major ? 'major' : 'normal';
        const label = episode ? storyLabel : state?.progression ? '事件推进' : major ? '重大事件' : '随机事件';
        const stage = state?.progression;
        const fraction = stage?.awaitingNext ? '待续' : stage?.stageIndex === 0 ? '起始' : track
            ? (track.ending === 'smart' && track.turns >= track.duration ? track.turns + ' 回合' : track.turns + '/' + track.duration)
            : '待生效';
        const stageText = stage?.stageIndex ? ' · ' + stage.stageIndex + '/' + stage.cycles : '';
        const visible = !!(item && state.enabled && state.trackerDisplay !== 'hidden');
        const auto = visible && state.trackerDisplay === 'auto';
        const identity = item ? JSON.stringify([currentOwner, kind, track?.id, stage?.stageIndex, item.id]) : null;
        const progressId = visible ? JSON.stringify([identity, track?.turns, stage?.awaitingNext, auto]) : null;
        if (storyCueEpisode !== identity || !visible) {
            storyCueEpisode = identity;
            hideStoryCue();
            if (visible && sameChat && !track?.turns && !stage?.awaitingNext) {
                storyCue.dataset.kind = kind;
                storyCue.textContent = '新事件发现';
                const subtitle = doc.createElement('strong');
                subtitle.textContent = item.title;
                storyCue.append(subtitle);
                showStoryCue();
            }
        }
        const turn = storyCue.hidden ? progressId : null;
        if (storyProgressTurn !== turn) {
            storyProgressTurn = turn;
            showDetails = false;
            if (turn && auto) showStoryProgress();
            else resetStoryProgress();
        }
        const expanded = visible && (!auto || showDetails || storyProgressTimer !== null || storyProgressFade !== null);
        tracker.hidden = !visible || !storyCue.hidden;
        tracker.dataset.kind = kind;
        tracker.classList.toggle('is-detail', showDetails);
        dockStatusCard.hidden = !expanded;
        storyProgressButton.hidden = !visible || expanded;
        storyProgressButton.setAttribute('aria-label', '展开' + label + '，' + fraction);
        storyProgressButton.querySelector('b').textContent = fraction;
        storyCountdown.hidden = !auto || showDetails;
        storyHook.hidden = !showDetails;
        storyHook.textContent = item?.content || '';
        dockStatusCard.querySelector('small').textContent = label + stageText;
        dockStatusCard.querySelector('strong').textContent = item?.title || '';
        dockStatusCard.querySelector('[data-major-role="turns"]').textContent = fraction;
        trackHead.setAttribute('aria-expanded', String(showDetails));
        trackEnd.hidden = !track || !showDetails;
        trackEnd.disabled = director.busy || actionRunning;
        trackEnd.textContent = episode ? '结束当前剧情' : stage ? '结束事件推进' : '结束重大事件';
        const panel = window.querySelector('[data-major-card]');
        panel.hidden = !track;
        panel.querySelector('small').textContent = label + stageText;
        panel.querySelector('strong').textContent = item?.title || '';
        panel.querySelector('[data-major-role="turns"]').textContent = (state?.enabled ? '' : '已暂停 · ') +
            (stage?.awaitingNext ? '等待准备下一阶段' : stage?.stageIndex === 0 ? '起始事件待生效' : track ?
                '已推进 ' + track.turns + ' 回合 · ' + (track.ending === 'smart' ? '智能收尾' : '共 ' + track.duration + ' 回合') : '');
        panel.querySelector('button').disabled = !track || director.busy || actionRunning;
        panel.querySelector('button').textContent = trackEnd.textContent;
        diceFeedback.textContent = failed ? '生成失败' : (preparing || actionRunning ? '准备中…' : (pending ? (needsConfirmation ? '等待确认' : '本轮已启用') : eventNotice));
        mini('label').textContent = failed ? '生成失败 · 已暂停' : get('event-label').textContent;
        mini('title').textContent = failed ? '事件未生成成功' : (preparing || actionRunning ? '正在准备事件…' : (pending?.title || (state ? '本轮暂无事件' : '请先打开一个聊天')));
        mini('hint').textContent = failed ? `原因：${failure.message}` : !state?.enabled ? '已暂停。勾选上方开关后才会继续随机事件；主聊天可以正常使用。' : (preparing || actionRunning ? (director.fill?.kind === 'instant' ? '正在读取当前情境，生成临时候选并抽取一次…' : '准备完成后会在这里显示抽取结果。') : (pending ? get('event-hint').textContent : (director.busy ? '主 AI 正在生成，请稍后再投掷。' : state?.diceMode === 'instant' ? '每次投掷重新读取当前情境，临时生成并抽取一次。战斗只围绕战斗，约会只围绕约会；不会保存池子。' : '点击下方按钮抽取，继续主聊天时生效。')));
        mini('reveal').hidden = !pending || failed || preparing || actionRunning; mini('content').textContent = pending?.content || '';
        mini('notice').textContent = failed ? `已暂停自动生成。${failure.advice || ''}` : (preparing || actionRunning ? '' : (state?.error || eventNotice || stoppedNotice));
        mini('failure-actions').hidden = !failure;
        const retry = eventWindow.querySelector('[data-mini-action="retry"]');
        retry.disabled = !state?.enabled || director.busy || preparing || actionRunning;
        const rollMini = eventWindow.querySelector('[data-mini-action="roll"]');
        rollMini.textContent = '点击投掷';
        rollMini.disabled = !state?.enabled || (pending ? button('reroll').disabled
            : director.busy || preparing || actionRunning || Boolean(failure));
        retry.textContent = preparing || actionRunning ? '正在重试…' : '重试生成';
        if (storyActive) {
            const title = episode?.event.title || (state?.storyHalted ? '剧情已停止' : '等待下一段剧情');
            const hint = episode ? `依据 ${episode.reference || episode.date || state.storyReferenceLabel || state.storyDate || '当前剧情'} · 已展开 ${episode.turns} 回合。继续主聊天，按设定方式收尾；不满意可重新投掷。`
                : inDoupo && !state.enabled ? '斗破联动已开启。勾选「开启随机事件」后即可投掷。'
                    : state?.storyHalted || state?.storyManual ? '点击下方投掷，开始一段新的剧情。'
                        : inDoupo ? '已启用斗破联动，投掷时会按本局进度准备剧情。'
                            : '首次手动读取世界书后，准备相关资料并抽取剧情；主聊天仍由你发送。';
            get('event-trigger-label').textContent = '世界书剧情';
            get('event-probability').textContent = inDoupo ? '斗破专属索引' : state?.storyIndex?.version === 2 ? state.storyDate || state.storyReferenceLabel || '无日期时参考提示词' : '等待读取时间索引';
            get('event-label').textContent = `${storyLabel} · ${episode ? '持续推进' : '尚未开始'}`;
            get('event-title').textContent = title; get('event-hint').textContent = hint;
            get('event-reveal').hidden = !episode; get('event-content').textContent = episode?.event.content || '';
            window.querySelector('.red-event-footnote').textContent = inDoupo
                ? '按本局进度从斗破专属索引准备剧情。可随时暂停、重投或结束。'
                : '有日期按时间读取临近剧情，无日期参考当前注入的剧情；完整回复明确标记完成后进入下一段。可随时暂停、重投或结束。';
            if (!failed && !preparing && !actionRunning) { mini('label').textContent = get('event-label').textContent; mini('title').textContent = title; mini('hint').textContent = hint; }
            if (preparing) mini('hint').textContent = inDoupo ? '正在核对本局进度，准备斗破剧情…'
                : director.fill?.kind === 'story-index' ? '正在读取全部条目并标注剧情时间…' : '正在读取日期或当前提示词中的剧情，准备大纲…';
            mini('reveal').hidden = !episode; mini('content').textContent = episode?.event.content || '';
            button('reroll').disabled = !state?.enabled || director.busy || preparing || actionRunning;
            rollMini.disabled = !state?.enabled || director.busy || preparing || actionRunning || Boolean(failure);

        }
        if (state?.enabled && (director.fill?.waitingPrompt || director.discussion?.guideTask?.waitingPrompt)) {
            const title = '正在等待酒馆组装提示词…';
            const hint = '记忆插件或其他扩展可能正在处理请求，请稍候。';
            mini('title').textContent = title;
            mini('hint').textContent = hint;
            get('event-notice').textContent = get('pool-notice').textContent = title + hint;
        }

        if (!failure) shownFailureId = null;
        const showFailure = failed && shownFailureId !== failure.id;
        if (showFailure) { shownFailureId = failure.id; eventWindow.hidden = false; }
        renderPool(state); reflow();
        if (showFailure) positionEvent(true);
        if (page === 'logs') diagnosticsUI.refresh();
    }
    async function eventAction(action) {
        if (action === 'open-dice') { showEvent(); return; }
        if (action === 'roll' || action === 'retry') showEvent();
        const state = director.state(), currentOwner = state?.owner;
        if (action === 'confirm-event') {
            if (director.confirmEvent()) eventNotice = '已确认，继续主聊天；成功生效后准备相关后续。';
            refresh(); return;
        }
        const cancellingMajor = action === 'end-major' || (action === 'reroll' && state?.majorEvent && !state.majorEvent.started);
        if (!state || (!state.enabled && !cancellingMajor) || eventTask || director.busy || (!cancellingMajor && (director.fill || director.discussion?.guideTask)) || (action === 'roll' && (state.pendingEvent || (state.refillStopped && state.generationFailure)))) return;
        const token = { action, owner: currentOwner }; eventTask = token;
        if (action === 'roll' || action === 'reroll') {
            diceAnimating = true; animationUntil = Date.now() + 650;
            if (diceTimer) doc.defaultView.clearTimeout(diceTimer);
            diceTimer = doc.defaultView.setTimeout(() => { diceTimer = null; diceAnimating = false; if (!disposed) refresh(); }, 650);
        }
        try {
            eventNotice = action === 'roll' ? '正在投掷并准备事件…' : '正在更新事件池…';
            const task = action === 'end-major' ? (state.storyMode ? director.story.end() : state.progression ? director.endProgression() : director.endMajor()) : action === 'retry' ? director.retryGeneration()
                : action === 'reroll' ? director.reroll()
                    : action === 'regenerate-pool' ? director.regeneratePool()
                        : action === 'roll' ? director.rollNow() : director.refill(true); refresh();
            const done = await task;
            if (disposed || director.state()?.owner !== currentOwner) return;
            refresh();
                const current = director.state();
                eventNotice = action === 'end-major' && done ? (current?.storyMode ? '当前剧情已结束，等待你再次投掷。' : '当前事件线已结束，恢复普通事件池。') : done ? (!['prepare-pool', 'regenerate-pool'].includes(action)
                    ? (current?.progressionMode && !current.pendingEvent?.confirmed ? '事件已抽取，可以确认使用或重新投掷。' : '本轮事件已启用，继续主聊天即可。') : '事件池已更新，等待故事的下一幕。')
                    : current?.poolGenerated && !current.eventPool.length && !current.discussion.guide && !current.refillStopped
                        ? '事件池已用完，请等待更新回合，或手动更新事件池。' : '本次未启用新事件，请检查连接或稍后重试。';
        } catch (e) { if (!disposed && director.state()?.owner === currentOwner) eventNotice = e.message; }
        finally { if (eventTask === token) eventTask = null; if (Date.now() >= animationUntil) diceAnimating = false; if (!disposed) refresh(); }
    }
    async function send(text = input.value) {
        if (!String(text).trim() || director.discussion?.chatTask) return;
        const previous = input.value; notice = ''; input.value = '';
        try { await director.discussion.send(text); } catch (e) { input.value = previous; notice = e.message; }
        refresh();
    }
    function click(event) {
        const target = event.target.closest('button'); if (!target) return;
        if (target.dataset.size) { try { setSize(target.dataset.size, true); } catch (e) { notice = e.message; refresh(); } return; }
        if (target.dataset.view) { view(target.dataset.view); return; }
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
            else if (action === 'stop') director.discussion.stop();
            else if (action === 'accept') director.discussion.accept(proposal?.id);
            else if (action === 'reject') director.discussion.reject(proposal?.id);
            else if (action === 'cancel-guide') director.discussion.cancelGuide();
            else if (action === 'retry-guide') void director.discussion.prepareGuide();
            else if (action === 'clear') director.discussion.clearHistory();
            else if (action === 'roll') { showEvent(); return; }
            else if (['reroll', 'prepare-pool', 'regenerate-pool', 'end-major', 'confirm-event'].includes(action)) { void eventAction(action); return; }
        } catch (e) { notice = e.message; }
        refresh();
    }
    const keydown = event => {
        if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) { event.preventDefault(); void send(); }
    };
    const launch = event => { const target = event.target.closest('[data-launch]'); if (target) open(target.dataset.launch); };
    const throwDice = () => {
        if (eventWindow.hidden && tour.firstUse()) open('settings');
        else if (eventWindow.hidden) showEvent();
        else eventWindow.hidden = true;
    };
    const change = event => {
        try {
            if (event.target === get('enable-events')) director.update({ enabled: event.target.checked });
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
    const stopDiceDrag = makeDraggable(diceDock, floatingDie, { ignoreButtons: false });
    const stopStoryProgressDrag = makeDraggable(tracker, storyProgressButton, { ignoreButtons: false });
    const stopTrackDrag = makeDraggable(tracker, trackHead, { ignoreButtons: false });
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
        else if (['roll','retry'].includes(action) && missingConnectionField(director.connection?.read())) { eventWindow.hidden = true; open('settings'); }
        else if (action === 'roll') void eventAction(director.state()?.pendingEvent || director.state()?.storyEpisode ? 'reroll' : 'roll');
        else if (action === 'retry') void eventAction('retry');
        else if (action === 'confirm-event') void eventAction('confirm-event');
        else if (action === 'logs') { eventWindow.hidden = true; open('logs'); }
        else if (action === 'director') { eventWindow.hidden = true; open('events'); }
    };
    const miniChange = event => {
        if (event.target !== mini('enabled')) return;
        if (event.target.checked && missingConnectionField(director.connection?.read())) {
            event.target.checked = false; eventWindow.hidden = true; open('settings'); return;
        }
        try {
            director.update({ enabled: event.target.checked }); eventNotice = event.target.checked ? '' : '随机事件已暂停';
        }
        catch (e) { eventNotice = e.message; }
        refresh();
    };
    window.addEventListener('click', click); window.addEventListener('change', change); input.addEventListener('keydown', keydown); entry.addEventListener('click', launch);
    floatingDie.addEventListener('click', throwDice);
    storyProgressButton.addEventListener('click', toggleStoryProgress);
    const majorEnd = () => { void eventAction('end-major'); };
    trackEnd.addEventListener('click', majorEnd);
    eventWindow.addEventListener('click', miniClick);
    eventWindow.addEventListener('change', miniChange);
    doc.defaultView.addEventListener('resize', reflow);
    compactViewport.addEventListener('change', refresh);
    doc.defaultView.visualViewport?.addEventListener('resize', reflow);
    doc.defaultView.visualViewport?.addEventListener('scroll', reflow);
    const menuButton = doc.createElement('button'); menuButton.id = 'red_director_menu'; menuButton.type = 'button'; menuButton.className = 'list-group-item flex-container flexGap5';
    menuButton.innerHTML = '<i class="fa-solid fa-moon extensionsMenuExtensionButton" aria-hidden="true"></i><span>导演系统-初月</span>';
    const fromMenu = () => open('chat'); menuButton.addEventListener('click', fromMenu);
    function mountMenu() { const menu = doc.querySelector('#extensionsMenu'); if (menu && !menuButton.isConnected) menu.append(menuButton); }
    mountMenu();
    const Observer = doc.defaultView?.MutationObserver; const observer = Observer ? new Observer(mountMenu) : null;
    observer?.observe(doc.body, { childList: true, subtree: true });
    refresh();
    return { refresh, open, dispose() {
        disposed = true; if (diceTimer) doc.defaultView.clearTimeout(diceTimer);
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
        diagnosticsUI.dispose();
        updateUI.dispose();
        observer?.disconnect(); menuButton.removeEventListener('click', fromMenu); menuButton.remove(); entry.removeEventListener('click', launch); entry.remove();
        window.removeEventListener('click', click); window.removeEventListener('change', change); input.removeEventListener('keydown', keydown);
        window.remove();
    } };
}
