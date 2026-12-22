import { styles, currentStyle } from './writing-style.js';
import { indexed, indexProgress, creativeDirection, creativeNames, plotNames, castNames } from './story-index.js';
import { STORY_PRESET } from './presets.js';
import { sceneDetail } from './major-events.js';
import { failureNotice } from './generation-errors.js';
import { CURRENT_VERSION } from './updates.js';
import { settingHelp } from './settings-layout.js';
import { plays, currentPlay, playAdvice } from './play-styles.js';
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
          ${plays.map(({key,directorPreset}) => `<button type="button" data-play="${key}" aria-pressed="false">
            <strong>${directorPreset.name.split(' · ')[0]}</strong>
          </button>`).join('')}
        </div>
        <p data-role="play-info"></p>
        <div class="red-writing-style">
          <label>叙事文风<select class="text_pole" data-setting="writingStyle">
            ${Object.entries(styles).map(([key, style]) => `<option value="${key}">${style.name}</option>`).join('')}
          </select></label>
          <p data-role="writing-help"></p>
        </div>
        <div class="red-setting-row"><label><input type="checkbox" data-setting="feimu"> 开启绯慕</label>
        ${settingHelp('绯慕', '<p>开启「瑟瑟模式」，为新候选加入艳遇、暧昧与亲密互动。点缀约 20%，均衡约 40%，浓郁约 70%。比例指候选数量，不代表抽中概率，情境不适合时可能减少。切换玩法保留此设置。</p>')}</div>
        <div class="red-level-panel" data-role="feimu-options">
          <div><p>增加艳遇、暧昧与亲密互动</p>
          <div class="red-segments" role="group" aria-label="绯慕倾向">
            <button type="button" data-level="light">点缀</button><button type="button" data-level="balanced">均衡</button><button type="button" data-level="rich">浓郁</button>
          </div></div>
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
      <details class="red-settings-section"><summary>事件追踪与收尾</summary><div class="red-settings-content">
        <label class="red-column">事件追踪栏<select class="text_pole" data-setting="trackerDisplay"><option value="auto">7 秒后收起</option><option value="always">始终显示</option><option value="hidden">完全隐藏</option></select></label>
        <label class="red-column">事件结束方式<select class="text_pole" data-setting="endingMode"><option value="fixed">定回合收尾</option><option value="smart">智能判断收尾</option></select></label>
        ${settingHelp('事件收尾', '<p>两种方式都允许提前结束。定回合在预计回合收尾，智能收尾到期后提醒主 AI，剧情未完可以继续。命轨的起始方向生效后接续下一阶段。</p>')}
        <label class="red-column">剧情篇幅<select class="text_pole" data-setting="storyLength"><option value="brief">紧凑 · 70%</option><option value="natural">自然 · 100%</option><option value="long">舒展 · 150%</option></select></label>
        <p class="red-help">按导演推荐的回合数调整，从下个事件或阶段开始生效。瞬时事件始终只用一回合。</p>
      </div></details>
      <details class="red-settings-section"><summary>触发与推进</summary><div class="red-settings-content">
        <label class="red-primary-toggle"><input type="checkbox" data-role="new-chat-enabled"> 新聊天默认开启随机事件</label>
        <div class="red-setting-row"><label><input type="checkbox" data-setting="progressionMode"> 连续剧情模式</label>
        ${settingHelp('连续剧情模式', '<p>单个事件本身可以持续多回合。开启后，先抽取并确认一个起始事件。主聊天成功回复后，生成相关池并自动抽取后续；每个后续按设置收尾，再生成池并抽取下一个。默认推进 5 个后续事件，也可主动结束。</p><p>复用所选导演预设；失败、重生成和暂停不推进计数，此模式暂停概率和固定回合自动抽取。</p>')}</div>
        <div class="red-setting-field red-conditional-setting" data-role="progression-settings" hidden><label class="red-column">后续事件轮数<input class="text_pole" type="number" min="1" max="20" data-setting="progressionCycles"></label></div>
        <div class="red-setting-row"><label><input type="checkbox" data-setting="fixedRoundEnabled"> 固定回合随机</label>
        ${settingHelp('固定回合随机', '<p>按设定回合数触发，关闭后恢复概率触发。完整回复后计数，重生成和后台请求不重复计数。</p>')}</div>
        <div class="red-setting-field red-conditional-setting" data-role="fixed-rounds" hidden><label class="red-column">固定回合数<input class="text_pole" type="number" min="1" max="100" data-setting="fixedRoundInterval"></label><p class="red-help" data-role="fixed-progress"></p></div>
        <label class="red-column">随机事件概率（%）<input class="text_pole" type="number" min="0" max="100" data-setting="triggerProbability"></label>
      </div></details>
      <section class="red-settings-section"><h3>上下文与参考</h3><div class="red-settings-content">
        <p class="red-help">自动参考酒馆提示词。普通模式补入最近 6 层，黄昏模式补入 16 层，包含隐藏楼层，跳过 0 楼。无法取得预览时使用近期正文和背景资料。</p>
        <p class="red-help red-inline-status" data-role="main-prompt-status"></p>
      </div></section>
      <section class="red-settings-section"><h3>显示与注入</h3><div class="red-settings-content">
        <div class="red-segments" role="group" aria-label="界面样式"><button type="button" data-appearance="classic">经典</button><button type="button" data-appearance="simple">舒缓</button></div>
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
        ${settingHelp('智能提取正文', '<p>对补入的近期正文使用已识别的格式。生成候选时可以一并识别最近一两条 AI 回复的格式。识别失败时继续使用本地清理过的正文。</p>')}</div>
        <div class="red-setting-row red-setting-wide"><label><input type="checkbox" data-setting="inspirationEnabled"> 事件灵感库</label>
        <p class="red-generation-note">大幅拓展导演的创作思路，让人物互动、场景变化和剧情转折更丰富。如果生成的事件不符合角色卡设定，可以前往初月发布帖求助。</p></div>
        <div class="red-setting-row red-setting-wide"><label><input type="checkbox" data-setting="semanticRefinement"> 剧情精炼（实验性）</label>
        <p class="red-generation-note">NSFW 破不开时，可以试试这个选项。事件生成和小窗讨论都适用。</p></div>
        <div class="red-setting-row red-setting-wide"><label><input type="checkbox" data-setting="strictPool"> 严格事件池校验</label>
        <small>默认自动修复格式，保留至少 60% 有效候选。勾选后要求完整 JSON 和全部有效候选。</small></div>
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
        if (workspace?.hidden) { workspace.refresh(); return; }
        let s, chat;
        try { chat = director.viewState(); s = chat || director.settingsState(); } catch (e) { field('status').textContent = e.message; return; }
        field('settings-scope').textContent = chat ? '正在编辑当前聊天的设置。' : '未打开聊天：可以配置 API 和预设；下方选项保存为新聊天默认值，不改变已有聊天。';
        field('new-chat-enabled').checked = director.defaultEnabled();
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
            const direction = creativeDirection(index);
            field('story-voice').textContent = '当前导演 · ' + (chat.directorPreset.id === STORY_PRESET.id ? creativeNames[direction] : chat.directorPreset.name);
            field('story-counts').textContent = '有效资料 ' + rows.length + '　剧情 ' + rows.filter(x=>x.c===4).length + '　人物 ' + rows.filter(x=>x.c===1).length;
            for (const select of root.querySelectorAll('[data-index-field]')) {
                select.value = index[select.dataset.indexField];
                select.disabled = Boolean(director.busy || director.fill || director.discussion?.chatTask);
            }
        }
        root.querySelector('[data-action="story-index"]').textContent = draft ? '继续读取' : ready ? '重建剧情索引' : '读取世界书';
        const selected = currentPlay(s);
        field('play-current').textContent = inDoupo ? '斗破联动' : plays.find(p => p.key === selected)?.directorPreset.name || '自定义玩法';
        field('play-info').textContent = inDoupo ? '斗破联动期间使用专属玩法。' : [playAdvice[selected], chat ? '切换将结束当前事件并清空候选。' : '所选玩法将用于新聊天。'].filter(Boolean).join(' ');
        for (const button of root.querySelectorAll('[data-play]')) {
            button.disabled = !s || inDoupo || director.busy || Boolean(director.fill);
            button.setAttribute('aria-pressed', String(!inDoupo && button.dataset.play === selected));
        }
        root.querySelector('[data-action="story-index"]').hidden = inDoupo;
        if (inDoupo) field('story-index-status').textContent = '斗破联动 · 使用专属原著索引。有相关节点时，准备新池会先调用副 AI 核对必要前置。';
        const automatic = !s?.storyMode && s?.diceMode !== 'instant';
        field('progression-settings').hidden = !automatic || !s?.progressionMode;
        for (const key of ['progressionMode','fixedRoundEnabled','triggerProbability']) {
            const input = root.querySelector('[data-setting="' + key + '"]');
            (input.closest('.red-setting-row') || input.closest('label')).hidden =
                !automatic || (key !== 'progressionMode' && (s?.progressionMode || (key === 'triggerProbability' && s?.fixedRoundEnabled)));
        }
        if (s?.owner !== lastOwner) { notice = ''; lastOwner = s?.owner; }
        if (!s?.pendingEvent && notice === '随机事件已准备，将在下一次正常生成时生效。') notice = '';
        connectionUI.refresh();
        for (const el of root.querySelectorAll('[data-setting]')) {
            const name = el.dataset.setting;
            el.disabled = !s || (name === 'triggerProbability' && (s.fixedRoundEnabled || s.progressionMode))
                || (name === 'timeoutSeconds' && s.unlimitedGenerationTime)
                || (['fixedRoundEnabled', 'fixedRoundInterval'].includes(name) && s.progressionMode)
                || (['injectionMode', 'progressionMode', 'smartExtract'].includes(name) && director.busy);
            if (name === 'writingStyle') {
                const key = currentStyle(s);
                el.value = key;
                field('writing-help').textContent = styles[key].help + ' 下次生成事件池时生效。';
            } else if (el.type === 'checkbox') el.checked = Boolean(s?.[name]);
            else if (doc.activeElement !== el) el.value = s?.[name] ?? '';
        }
        field('feimu-options').inert = !s?.feimu;
        for (const btn of root.querySelectorAll('[data-level]')) btn.setAttribute('aria-pressed', String(btn.dataset.level === s?.feimuLevel));
        field('timeout-field').hidden = s?.unlimitedGenerationTime !== false;
        field('fixed-rounds').hidden = !automatic || s?.progressionMode || !s?.fixedRoundEnabled;
        field('main-prompt-status').textContent = director.mainPromptSnapshot()
            ? '最近一次已取得当前提示词；下次生成候选时会重新读取。'
            : '准备事件候选时自动读取当前提示词，无需先发送聊天。';
        field('fixed-progress').textContent = chat ? `当前进度 ${chat.fixedRoundProgress} / ${s.fixedRoundInterval} 回合`
            : '新聊天从第一个回合开始计数。';
        field('count').textContent = chat ? `当前可用事件池：${chat.eventPool.length} / ${chat.discussion.guide ? 3 : chat.targetCount}${director.fill ? ' · 副 AI 生成中…' : ''}` : '打开聊天后才能生成事件。';
        field('pending').textContent = chat?.pendingEvent ? (chat.progressionMode && !chat.pendingEvent.confirmed
            ? '事件已抽取，请到随机事件页或骰子小窗确认后使用。' : '随机事件已准备，将在对应的下一次正常生成时生效。') : '当前没有待用事件。';
        field('recent').textContent = `最近触发：${chat?.recentEvent?.title || '暂无'}`;
        const paused = chat?.refillStopped && !director.fill;
        field('status').textContent = paused ? failureNotice(chat.generationFailure) || chat.error || notice || (chat.storyDraft ? '可继续读取世界书。' : '事件生成已暂停，请在骰子小窗重试。') : chat?.error || notice || '';
        for (const button of root.querySelectorAll('[data-action]')) button.disabled = !chat?.enabled || director.busy || Boolean(director.fill);
        const cancel = root.querySelector('[data-action="cancel-preparation"]');
        cancel.hidden = !director.fill;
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
            root.querySelector('[data-action="generate"]').disabled ||= !chat.majorEvent.started && !chat.discussion.guide;
            field('pending').textContent = chat.majorEvent.event.title + ' · 预计 ' + chat.majorEvent.duration + ' 回合，期间暂停自动抽取';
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
            content.textContent = sceneDetail(event); item.append(title, meta, content); list.append(item);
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
        if (el === field('new-chat-enabled')) {
            try { director.saveDefaults({ enabled: el.checked }); }
            catch (error) { el.checked = director.defaultEnabled(); field('status').textContent = error.message; }
            return;
        }
        if (el.dataset.indexField) {
            if (director.story.configure(el.dataset.indexField, el.value)) notice = '已调整，下次准备剧情时生效。';
            refresh(); return;
        }
        if (!name) return;

        notice = '';
        try { director.update({ [name]: el.type === 'checkbox' ? el.checked : el.value }); refresh(); }
        catch (e) { director.fail(e); }
    };
    const onClick = async event => {
        const choice = event.target.closest('[data-level]');
        if (choice) { director.update({ feimuLevel: choice.dataset.level }); return; }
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
            if (done === null) { refresh(); return; }
            if (director.state()?.owner !== owner) { refresh(); return; }
            const state = director.state();
            if (action === 'story-index' && !done) { refresh(); return; }
            notice = done ? (action === 'story-index' ? '剧情索引已完整保存。' : action === 'story-end' ? '当前剧情已结束，等待再次投掷。' : action === 'roll' ? '随机事件已准备，将在下一次正常生成时生效。' : '事件池已更新。')
                : state?.poolGenerated && !state.eventPool.length && !state.discussion.guide && !state.refillStopped
                    ? '本轮没有剩余候选，可以手动更新事件池。' : '本次未准备新事件；正常聊天可继续。';
        } catch (e) { director.fail(e); }
        refresh();
    };
    const onInput = event => {
        const el = event.target;
        if (el.dataset.setting === 'fixedRoundInterval' && el.value !== '' && el.validity.valid) onChange(event);
    };
    root.addEventListener('change', onChange); root.addEventListener('input', onInput); root.addEventListener('click', onClick);
    field('pool').addEventListener('toggle', refresh);
    workspace = mountWorkspace(director, context, root, host, doc, refresh);
    return { refresh, dispose() { workspace.dispose(); connectionUI.dispose(); headerUI.dispose(); presetUI.dispose(); root.removeEventListener('change', onChange); root.removeEventListener('input', onInput); root.removeEventListener('click', onClick); root.remove(); } };
}
import { mountPresetUI } from './preset-ui.js';
import { mountConnectionUI } from './connection-ui.js';
import { mountHeaderUI } from './header-ui.js';
import { mountWorkspace } from './workspace-ui.js';
