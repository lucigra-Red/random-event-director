import { indexed, indexProgress, directorNames, plotNames, castNames } from './story-index.js';
import { STORY_PRESET } from './presets.js';
import { sceneDetail } from './major-events.js';
import { failureNotice } from './generation-errors.js';
import { CURRENT_VERSION } from './updates.js';
import { settingHelp } from './settings-layout.js';
import { plays, currentPlay } from './play-styles.js';
import { linked } from './doupo.js';

export function mountUI(director, context, doc = document) {
    const host = doc.querySelector('#extensions_settings2') || doc.querySelector('#extensions_settings');
    if (!host) return null;
    doc.querySelector('#random_event_director_panel')?.remove();
    const root = doc.createElement('details');
    root.id = 'random_event_director_panel'; root.className = 'red-panel';
    root.innerHTML = `<summary>随机事件导演 <small>V${CURRENT_VERSION}</small></summary>
      <div class="red-body">
      <p class="red-help" data-role="settings-scope"></p>
      <section class="red-settings-section red-plays">
        <h3>导演席 <small data-role="play-current" aria-live="polite"></small></h3>
        <div class="red-play-grid" role="group" aria-label="一键选择玩法">
          ${plays.map(({key,directorPreset,settings,hint}) => `<button type="button" data-play="${key}" aria-pressed="false">
            <strong>${directorPreset.name.split(' · ')[0]}</strong>
            <span>${hint}</span><small>${settings.contextMessages} 层 · ${settings.targetCount} 个候选</small>
          </button>`).join('')}
        </div>
        <p data-role="play-info"></p>
        <div class="red-setting-row"><label><input type="checkbox" data-setting="feimu"> 开启绯慕</label>
        ${settingHelp('绯慕', '<p>开启「瑟瑟模式」，为新候选加入艳遇、暧昧与亲密互动。比例指候选数量，不代表抽中概率，情境不适合时可能减少。切换玩法保留此设置。</p>')}</div>
        <div class="red-setting-field red-conditional-setting" data-role="feimu-options" hidden>
          <label class="red-column">绯慕倾向<select class="text_pole" data-setting="feimuLevel"><option value="light">点缀 · 20%</option><option value="balanced">均衡 · 40%</option><option value="rich">浓郁 · 70%</option></select></label>
        </div>
      </section>
      <div data-role="connection-host"></div>
      <section class="red-settings-section" data-role="story-settings" hidden><h3>黄昏 · 剧情模式</h3><div class="red-settings-content">
        <p class="red-help" data-role="story-index-status" role="status"></p>
        <progress class="red-index-progress" data-role="story-progress" aria-label="世界书索引进度" hidden></progress>
        <div data-role="story-index-summary" class="red-index-summary" hidden>
          <strong data-role="story-voice"></strong><span data-role="story-counts"></span>
          <label>剧情类型<select data-index-field="storyMode">${Object.entries(plotNames).map(([v,n])=>`<option value="${v}">${n}</option>`).join('')}</select></label>
          <label>角色类型<select data-index-field="characterMode">${Object.entries(castNames).map(([v,n])=>`<option value="${v}">${n}</option>`).join('')}</select></label>
          <small>调整后下次准备事件池时生效，无需重建索引。</small>
        </div>
        <div class="red-setting-row"><label><input type="checkbox" data-setting="storyManual"> 取消自动投掷</label>
        ${settingHelp('剧情模式自动投掷', '<p>默认在本段剧情完成后自动准备下一段。勾选后等待你再次投掷；手动结束后也会停下。</p>')}</div>
        <div class="red-actions"><button type="button" class="menu_button" data-action="story-index">重建剧情索引</button><button type="button" class="menu_button" data-action="story-end">结束当前剧情</button></div>
        <button type="button" class="menu_button red-cancel-preparation" data-action="cancel-index" hidden>取消读取世界书</button>
        ${settingHelp('剧情世界书', '<p>只读角色卡内嵌的世界书，包含停用条目。首次手动分批发送给副 AI，按书的大小可能产生多次调用。中断后可继续，重建成功才替换已有索引。</p><p>按正文日期、当前卷章和近期经历选择资料。无预设剧情时也能使用。可手动修改识别结果，切换类型会清空旧候选，保留进行中的剧情。</p>')}
      </div></section>
      <section class="red-settings-section"><h3>事件追踪与收尾</h3><div class="red-settings-content">
        <label class="red-column">事件追踪栏<select class="text_pole" data-setting="trackerDisplay"><option value="auto">7 秒后收起</option><option value="always">始终显示</option><option value="hidden">完全隐藏</option></select></label>
        <label class="red-column">事件结束方式<select class="text_pole" data-setting="endingMode"><option value="fixed">定回合收尾</option><option value="smart">智能判断收尾</option></select></label>
        ${settingHelp('事件收尾', '<p>两种模式都可以提前结束。瞬时事件只用一轮，普通持续事件预计 2～3 回合，重大事件 4～8 回合。定回合模式在最后一轮收尾。智能模式由主 AI 在首行判断，可提前结束，达到预计回合后会提醒收尾。没有完成标记时仍会继续推进。</p><p>设置在下个事件或阶段生效。普通推进的起始方向在首次有效回复后进入后续阶段。</p>')}
        <div class="red-settings-grid">${[['stageTurns','每个后续'],['storyTurns','黄昏剧情'],['doupoTurns','斗破剧情']].map(([key,label]) => `<label class="red-column">${label}（回合）<input class="text_pole" type="number" min="1" max="20" data-setting="${key}"></label>`).join('')}</div>
      </div></section>
      <section class="red-settings-section"><h3>触发与推进</h3><div class="red-settings-content">
        <label class="red-primary-toggle"><input type="checkbox" data-setting="enabled"> <span data-role="enabled-label">开启本聊天的随机事件导演</span></label>
        <div class="red-setting-row"><label><input type="checkbox" data-setting="progressionMode"> 事件推进模式</label>
        ${settingHelp('事件推进模式', '<p>先抽取并确认一个起始事件。主聊天成功回复后，生成相关池并自动抽取后续；每个后续按设置收尾，再生成池并抽取下一个。默认推进 5 个后续事件，也可主动结束。</p><p>复用所选导演预设；失败、重生成和暂停不推进计数，此模式暂停概率和固定回合自动抽取。</p>')}</div>
        <div class="red-setting-field red-conditional-setting" data-role="progression-settings" hidden><label class="red-column">后续事件轮数<input class="text_pole" type="number" min="1" max="20" data-setting="progressionCycles"></label></div>
        <div class="red-setting-row"><label><input type="checkbox" data-setting="fixedRoundEnabled"> 固定回合随机</label>
        ${settingHelp('固定回合随机', '<p>按设定回合数触发，关闭后恢复概率触发。完整回复后计数，重生成和后台请求不重复计数。</p>')}</div>
        <div class="red-setting-field red-conditional-setting" data-role="fixed-rounds" hidden><label class="red-column">固定回合数<input class="text_pole" type="number" min="1" max="100" data-setting="fixedRoundInterval"></label><p class="red-help" data-role="fixed-progress"></p></div>
        <label class="red-column">随机事件概率（%）<input class="text_pole" type="number" min="0" max="100" data-setting="triggerProbability"></label>
      </div></section>
      <section class="red-settings-section"><h3>上下文与参考</h3><div class="red-settings-content">
        <label class="red-column">近期消息数量<input class="text_pole" type="number" min="1" max="40" data-setting="contextMessages"></label>
        <div class="red-setting-row"><label><input type="checkbox" data-setting="includeHiddenMessages"> 读取隐藏楼层</label>
        ${settingHelp('读取隐藏楼层', '<p>后续事件生成和小窗讨论也会读取隐藏楼层，按近期消息数量读取完整楼层。不改变主聊天的隐藏状态。</p>')}</div>
        <div class="red-setting-row"><label><input type="checkbox" data-setting="useMainPromptContext"> 提示词参考</label>
        ${settingHelp('提示词参考', '<p>准备事件池和方向候选前，通过酒馆预览读取已组装的世界书、记忆和剧情提示词，交给副 AI 生成事件。无需发送聊天，不会生成主 AI 回复或读取输入框草稿。</p><p>支持聊天补全和文本补全。只读取文本，不按字数截断。仅在正式发送时生效的扩展内容可能不会出现在预览中。读取失败后暂停，可手动重试。</p>')}</div>
        <p class="red-help red-inline-status" data-role="main-prompt-status"></p>
      </div></section>
      <section class="red-settings-section"><h3>显示与注入</h3><div class="red-settings-content">
        <label><input type="checkbox" data-setting="hideDice"> 隐藏悬浮骰子</label>
        <label><input type="checkbox" data-setting="showArrivals"> 事件登场动画</label>
        <label class="red-column">事件注入方式<select class="text_pole" data-setting="injectionMode">
        <option value="user">现有方式 · 随用户消息</option>
        <option value="system">兼容方式 · 独立系统消息</option>
        <option value="force">强制注入 · 每个生成请求</option>
        </select></label>
        ${settingHelp('事件注入方式', '<p>兼容方式使用独立系统消息。强制方式把本轮待用事件加入每个可识别的生成请求，包括后台、重试和未知类型请求；完整正文成功后结束本轮。生成过程中暂不能切换。</p>')}
      </div></section>
      <details class="red-advanced"><summary>高级设置<small>事件池 · 回合 · 超时</small></summary><div class="red-settings-grid">
        <div class="red-setting-row red-setting-wide"><label><input type="checkbox" data-setting="smartExtract"> 智能提取正文</label>
        ${settingHelp('智能提取正文', '<p>首次生成候选最多读取 4 层，同时识别最近一两条 AI 回复的格式。成功后按设定层数提取正文，尽量过滤状态栏、推演和双语原文。0 楼与用户输入保留原文，不参与识别。</p><p>识别失败保留原文，下次生成再试。不会单独调用 AI。开启提示词参考时优先使用酒馆组装的完整文本。</p>')}</div>
        <div class="red-setting-row red-setting-wide"><label><input type="checkbox" data-setting="strictPool"> 严格事件池校验</label>
        <small>默认自动修复格式，保留至少 60% 有效候选。勾选后要求完整 JSON 和全部有效候选。</small></div>
        <div class="red-setting-field"><label class="red-column">事件池目标数量<input class="text_pole" type="number" min="1" max="20" data-setting="targetCount"></label></div>
        <div class="red-setting-field"><label class="red-column">事件池更新上限（回合）<input class="text_pole" type="number" min="3" max="5" data-setting="expiryTurns"></label>
        ${settingHelp('事件池更新上限', '<p>每批事件池在 3 回合至设置上限之间随机选定更新回合。持续事件期间延后刷新，重大事件结束后换池。</p><p>到期前用完不自动补充，掷骰也不会提前补池；可手动更新事件池。到期时未用完的候选也会更新，已抽取的事件保留。</p>')}</div>
        <div class="red-setting-field"><label><input type="checkbox" data-setting="unlimitedGenerationTime"> 副 AI 生成不限时</label>
        <label class="red-column" data-role="timeout-field" hidden>最多等待（秒）<input id="red-ai-timeout" class="text_pole" type="number" min="5" max="600" data-setting="timeoutSeconds"></label>
        ${settingHelp('副 AI 生成时间', '<p>默认勾选“不限时”，等待生成完成，可手动停止。取消勾选后按填写的秒数限制，范围为 5～600 秒。</p><p>适用于事件生成、小窗讨论和世界书首次读取；API 服务自身的超时限制仍有效。</p>')}</div>
        <div class="red-setting-row red-setting-wide"><label><input type="checkbox" data-setting="outgoingInjection"> 增强事件注入</label>
        ${settingHelp('增强事件注入', '<p>用于前两种注入方式：发送前补回缺失的本轮事件、整理重复副本，保留其他插件的内容。遇到特殊预设不兼容时可关闭。</p><p>强制方式始终补写事件，不受此开关影响。</p>')}</div>
        <div class="red-setting-row red-setting-wide"><label><input type="checkbox" data-setting="allowCrises"> 允许重大危机事件</label></div>
      </div></details>

      <div data-role="header-host"></div>
      <div data-role="preset-host"></div>
      <details><summary>补充世界观（可选）</summary><textarea class="text_pole" rows="4" data-setting="worldNotes" placeholder="副 AI 自动读取角色描述、人格、场景和近期对话。关键世界书设定可在此补充。"></textarea></details>
      <p data-role="count"></p><p data-role="pending"></p><p data-role="recent"></p>
      <div class="red-actions"><button class="menu_button" type="button" data-action="roll">立即掷骰</button>
      <button class="menu_button" type="button" data-action="generate">更新事件池</button>
      <button class="menu_button" type="button" data-action="cancel-preparation" hidden>取消生成</button></div>
      <details data-role="pool"><summary>查看事件池（可能剧透）</summary><div data-role="events"></div></details>
      <p data-role="status" aria-live="polite"></p>
      </div>`;
    host.append(root);
    const connectionUI = mountConnectionUI(root.querySelector('[data-role="connection-host"]'), director, doc);
    const headerUI = mountHeaderUI(root.querySelector('[data-role="header-host"]'), director, context, doc);
    const presetUI = mountPresetUI(root.querySelector('[data-role="preset-host"]'), director, context, doc);
    let notice = '', lastOwner = null, workspace;
    const field = name => root.querySelector(`[data-role="${name}"]`);
    function refresh() {
        let s, chat;
        try { chat = director.state(); s = director.settingsState(); } catch (e) { field('status').textContent = e.message; return; }
        field('settings-scope').textContent = chat ? '正在编辑当前聊天的设置。' : '未打开聊天：可以配置 API 和预设；下方选项保存为新聊天默认值，不改变已有聊天。';
        field('enabled-label').textContent = chat ? '开启本聊天的随机事件导演' : '新聊天默认开启随机事件导演';
        root.classList.toggle('red-dusk', Boolean(s?.storyMode));
        field('story-settings').hidden = !s?.storyMode;
        const inDoupo = linked(context(),chat);
        const index = chat?.storyIndex, ready = indexed(index), draft = chat?.storyDraft;
        const progress = field('story-progress');
        progress.hidden = inDoupo || !draft;
        if (draft) { progress.max = draft.entries.length; progress.value = draft.rows.length; }
        field('story-index-status').textContent = indexProgress(chat,director.fill) || (ready
            ? '索引已保存 · ' + (chat.storyReferenceLabel || '等待定位') + (chat.storyEpisode ? ' · 已展开 ' + chat.storyEpisode.turns + ' 回合' : '')
            : '首次使用需手动读取卡内世界书。');
        field('story-index-summary').hidden = inDoupo || !ready;
        if (ready && !inDoupo) {
            const rows = index.materials;
            field('story-voice').textContent = '当前导演 · ' + (chat.directorPreset.id === STORY_PRESET.id ? directorNames[index.storyMode] : chat.directorPreset.name);
            field('story-counts').textContent = '有效资料 ' + rows.length + '　剧情 ' + rows.filter(x=>x.c===4).length + '　人物 ' + rows.filter(x=>x.c===1).length;
            for (const select of root.querySelectorAll('[data-index-field]')) {
                select.value = index[select.dataset.indexField];
                select.disabled = Boolean(director.busy || director.fill || director.discussion?.chatTask || director.discussion?.guideTask);
            }
        }
        root.querySelector('[data-action="story-index"]').textContent = draft ? '继续读取' : ready ? '重建剧情索引' : '读取世界书';
        const selected = currentPlay(s);
        field('play-current').textContent = inDoupo ? '斗破联动' : plays.find(p => p.key === selected)?.directorPreset.name || '自定义玩法';
        field('play-info').textContent = inDoupo ? '斗破联动期间使用专属玩法。' : (chat ? '切换将结束当前事件并清空候选。' : '所选玩法将用于新聊天。') + '四种玩法均启用智能收尾与正文提取。';
        for (const button of root.querySelectorAll('[data-play]')) {
            button.disabled = !s || inDoupo || director.busy || Boolean(director.fill || director.discussion?.guideTask);
            button.setAttribute('aria-pressed', String(!inDoupo && button.dataset.play === selected));
        }
        root.querySelector('[data-action="story-index"]').hidden = inDoupo;
        if (inDoupo) field('story-index-status').textContent = '斗破联动 · 使用专属原著索引。有相关节点时，准备新池会先调用副 AI 核对必要前置。';
        field('progression-settings').hidden = !s?.progressionMode;
        if (s?.owner !== lastOwner) { notice = ''; lastOwner = s?.owner; }
        if (!s?.pendingEvent && notice === '随机事件已准备，将在下一次正常生成时生效。') notice = '';
        connectionUI.refresh();
        for (const el of root.querySelectorAll('[data-setting]')) {
            const name = el.dataset.setting;
            el.disabled = !s || (name === 'triggerProbability' && (s.fixedRoundEnabled || s.progressionMode))
                || (name === 'timeoutSeconds' && s.unlimitedGenerationTime)
                || (['fixedRoundEnabled', 'fixedRoundInterval'].includes(name) && s.progressionMode)
                || (['injectionMode', 'useMainPromptContext', 'progressionMode', 'smartExtract'].includes(name) && director.busy);
            if (el.type === 'checkbox') el.checked = Boolean(s?.[name]);
            else if (doc.activeElement !== el) el.value = s?.[name] ?? '';
        }
        field('feimu-options').hidden = !s?.feimu;
        field('timeout-field').hidden = s?.unlimitedGenerationTime !== false;
        field('fixed-rounds').hidden = !s?.fixedRoundEnabled;
        field('main-prompt-status').hidden = !s?.useMainPromptContext;
        field('main-prompt-status').textContent = director.mainPromptSnapshot()
            ? '最近一次已取得当前提示词；下次生成候选时会重新读取。'
            : '准备事件候选时自动读取当前提示词，无需先发送聊天。';
        field('fixed-progress').textContent = chat ? `当前进度 ${chat.fixedRoundProgress} / ${s.fixedRoundInterval} 回合`
            : '新聊天从第一个回合开始计数。';
        field('count').textContent = chat ? `当前可用事件池：${chat.eventPool.length} / ${chat.targetCount}${director.fill ? ' · 副 AI 生成中…' : ''}` : '打开聊天后才能生成事件。';
        field('pending').textContent = chat?.pendingEvent ? (chat.progressionMode && !chat.pendingEvent.confirmed
            ? '事件已抽取，请到随机事件页或骰子小窗确认后使用。' : '随机事件已准备，将在对应的下一次正常生成时生效。') : '当前没有待用事件。';
        field('recent').textContent = `最近触发：${chat?.recentEvent?.title || '暂无'}`;
        const paused = chat?.refillStopped && !director.fill && !director.discussion?.guideTask;
        field('status').textContent = paused ? failureNotice(chat.generationFailure) || chat.error || notice || (chat.storyDraft ? '可继续读取世界书。' : '事件生成已暂停，请在骰子小窗重试。') : chat?.error || notice || '';
        for (const button of root.querySelectorAll('[data-action]')) button.disabled = !chat?.enabled || director.busy || Boolean(director.fill);
        const cancel = root.querySelector('[data-action="cancel-preparation"]');
        cancel.hidden = !director.fill && !director.discussion?.guideTask;
        cancel.disabled = cancel.hidden;
        const cancelIndex = root.querySelector('[data-action="cancel-index"]');
        cancelIndex.hidden = director.fill?.kind !== 'story-index';
        cancelIndex.disabled = cancelIndex.hidden;
        for (const name of ['progressionMode', 'fixedRoundEnabled', 'fixedRoundInterval', 'triggerProbability']) {
            const control = root.querySelector(`[data-setting="${name}"]`); if (control && s?.storyMode) control.disabled = true;
        }
        root.querySelector('[data-action="story-index"]').disabled = !chat || director.busy || Boolean(director.fill || chat.storyEpisode || director.discussion?.chatTask);
        root.querySelector('[data-action="story-end"]').disabled ||= !chat?.storyEpisode;
        if (chat?.majorEvent) {
            root.querySelector('[data-action="generate"]').disabled = true;
            root.querySelector('[data-action="roll"]').disabled = true;
            field('pending').textContent = chat.majorEvent.event.title + ' · 预计 ' + chat.majorEvent.duration + ' 回合，期间暂停抽取和刷新';
        }
        if (field('pool').open) showEvents(chat);
        headerUI.refresh();
        presetUI.refresh();
        workspace?.refresh();
    }
    function showEvents(s) {
        const list = field('events'); list.replaceChildren();
        for (const event of [...(s?.pendingEvent ? [s.pendingEvent.event] : []), ...(s?.eventPool || [])]) {
            const item = doc.createElement('article'), title = doc.createElement('strong'), meta = doc.createElement('small'), content = doc.createElement('p');
            title.textContent = event.title;
            meta.textContent = `类型：${event.type} · 权重：${event.weight} · ${event.status === 'pending' ? '待用' : '可用'}`;
            content.textContent = [event.summary, sceneDetail(event)].filter(Boolean).join('\n'); item.append(title, meta, content); list.append(item);
        }
        if (!list.childElementCount) list.textContent = '暂无事件。';
    }
    function needsPreset() {
        if (director.requireSetup && !director.requireSetup()) {
            director.continueSetup?.();
            return true;
        }
        if (director.settingsState()?.headerPreset?.nativePresetName) return false;
        const control = root.querySelector('[data-header="selected"]');
        control.closest('details').open = true;
        control.scrollIntoView({ block: 'center' });
        control.focus({ preventScroll: true });
        return true;
    }
    const onChange = event => {
        const el = event.target, name = el.dataset.setting;
        if (el.dataset.indexField) {
            if (director.story.configure(el.dataset.indexField, el.value)) notice = '已调整，下次准备剧情时生效。';
            refresh(); return;
        }
        if (!name) return;
        if (name === 'enabled' && el.checked && needsPreset()) { el.checked = false; return; }
        notice = '';
        try { director.update({ [name]: el.type === 'checkbox' ? el.checked : el.value }); refresh(); }
        catch (e) { director.fail(e); }
    };
    const onClick = async event => {
        const play = event.target.closest('[data-play]')?.dataset.play;
        if (play) {
            try {
                director.applyPlay(play); refresh();
                if (play === 'dusk' && director.state()) director.requestStoryReading?.();
            } catch (error) { field('play-info').textContent = error.message; }
            return;
        }
        const action = event.target.closest('[data-action]')?.dataset.action;
        if (!action) return;
        if (action === 'cancel-preparation' || action === 'cancel-index') {
            const reading = director.fill?.kind === 'story-index';
            if (director.cancelPreparation()) notice = reading ? '已取消读取，保留已完成的进度。' : '已取消生成，可重新准备。';
            refresh(); return;
        }
        if (['story-index', 'roll', 'generate'].includes(action) && needsPreset()) return;
        const owner = director.state()?.owner;
        try {
            notice = '';
            const task = director.perform(action === 'story-end' ? 'end-major' : action);
            refresh();
            const done = await task;
            if (director.state()?.owner !== owner) { refresh(); return; }
            const state = director.state();
            if (action === 'story-index' && !done) { refresh(); return; }
            notice = done ? (action === 'story-index' ? '剧情索引已完整保存。' : action === 'story-end' ? '当前剧情已结束，等待再次投掷。' : action === 'roll' ? '随机事件已准备，将在下一次正常生成时生效。' : '事件池已更新。')
                : state?.poolGenerated && !state.eventPool.length && !state.discussion.guide && !state.refillStopped
                    ? '事件池已用完，请等待更新回合，或手动更新事件池。' : '本次未准备新事件；正常聊天可继续。';
        } catch (e) { director.fail(e); }
        refresh();
    };
    const onInput = event => {
        const el = event.target;
        if (el.dataset.setting === 'fixedRoundInterval' && el.value !== '' && el.validity.valid) onChange(event);
    };
    root.addEventListener('change', onChange); root.addEventListener('input', onInput); root.addEventListener('click', onClick);
    field('pool').addEventListener('toggle', refresh);
    workspace = mountWorkspace(director, context, root, host, doc);
    refresh();
    return { refresh, dispose() { workspace.dispose(); connectionUI.dispose(); headerUI.dispose(); presetUI.dispose(); root.removeEventListener('change', onChange); root.removeEventListener('input', onInput); root.removeEventListener('click', onClick); root.remove(); } };
}
import { mountPresetUI } from './preset-ui.js';
import { mountConnectionUI } from './connection-ui.js';
import { mountHeaderUI } from './header-ui.js';
import { mountWorkspace } from './workspace-ui.js';
