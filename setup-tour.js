import { missingConnectionField } from './connections.js';
import { plays, currentPlay } from './play-styles.js';
import { linked } from './doupo.js';

const completedKey = 'random_event_director_tour_v1';
const progressKey = 'random_event_director_tour_step';
const steps = [
    ['welcome', '初次见面'],
    ['api', '连接副 AI', '[data-role="connection-host"]'],
    ['preset', '选择酒馆预设', '[data-role="header-host"]'],
    ['plays', '今天，想让故事如何发展？'],
    ['romance', '绯慕 · 绮丽邂逅', '.red-plays'],
    ['ready', '导演就位'],
];
const descriptions = {
    calm: '一起散步、闲聊，让小意外悄悄改变今天的安排。',
    change: '机会和麻烦都可能找上门，下一幕是惊喜还是危机？',
    plot: '挑中一个喜欢的开端，让后续事件沿着它继续发展。',
};

export function setupTour(settings, director, context, startButton, navigate) {
    const doc = settings.ownerDocument, win = settings.closest('#red_director_window');
    const page = settings.closest('[data-page="settings"]');
    const bubble = doc.createElement('aside'), panel = doc.createElement('section');
    bubble.className = 'red-tour-bubble';
    bubble.innerHTML = `<small></small><button type="button" data-tour="skip">跳过引导</button>
        <strong tabindex="-1" aria-live="polite"></strong><div class="red-tour-progress"><i></i></div>
        <div class="red-tour-actions"><button type="button" data-tour="prev">上一步</button>
        <button type="button" data-tour="next">下一步</button></div>`;
    panel.className = 'red-tour-panel';
    const button = action => bubble.querySelector('[data-tour="' + action + '"]');
    const next = button('next');
    const firstUse = () => !context().extensionSettings?.[completedKey];
    const configured = () => !missingConnectionField(director.connection?.read());
    let step = -1, target, skipApi = false;
    function remember(done = false) {
        const ctx = context(), data = ctx.extensionSettings;
        if (!data || (!done && !firstUse())) return;
        if (done) { data[completedKey] = true; delete data[progressKey]; }
        else data[progressKey] = steps[step][0];
        ctx.saveSettingsDebounced?.();
    }
    function refresh() {
        if (step < 0) return;
        const key = steps[step][0];
        if (key === 'preset') next.disabled = !director.settingsState()?.headerPreset?.nativePresetName;
        if (key === 'api') {
            const saved = director.connection?.read();
            next.disabled = !configured() || ['endpoint','model','apiKey'].some(k =>
                settings.querySelector('[data-connection="' + k + '"]').value.trim() !== saved[k]);
        }
        if (key === 'plays') {
            const current = currentPlay(director.settingsState()), locked = linked(context(), director.state());
            for (const card of panel.querySelectorAll('[data-choice]')) {
                card.disabled = locked || director.busy || Boolean(director.fill || director.discussion?.guideTask);
                card.setAttribute('aria-pressed', String(!locked && current === card.dataset.choice));
            }
            panel.querySelector('[data-tour-current]').textContent = locked ? '当前为斗破联动，沿用专属玩法。'
                : '当前 · ' + (plays.find(p => p.key === current)?.directorPreset.name || '自定义玩法');
        }
    }
    function show(i) {
        if (i > 1 && !configured()) i = 1;
        if (i > 2 && !director.settingsState()?.headerPreset?.nativePresetName) i = 2;
        step = i;
        navigate('settings');
        const [key, title, selector] = steps[i];
        const chat = director.state();
        page.dataset.touring = key;
        target?.classList.remove('red-tour-target');
        target = selector && settings.querySelector(selector);
        if (target) {
            target.classList.add('red-tour-target');
            const details = target.querySelector('details.red-connection,details.red-headers');
            if (details) details.open = true;
        }
        win.querySelector('.red-tabs').after(bubble);
        bubble.querySelector('small').textContent = '新手引导 · ' + (i + 1) + ' / ' + steps.length;
        bubble.querySelector('strong').textContent = title;
        bubble.querySelector('i').style.width = ((i + 1) / steps.length * 100) + '%';
        button('prev').hidden = !i;
        button('skip').hidden = key === 'ready';
        next.disabled = false;
        next.textContent = !i ? '开始配置' : key === 'ready' ? '完成引导' : '下一步';
        settings.before(panel);
        const prompts = {
            welcome: '<div class="red-tour-welcome"><b aria-hidden="true">☾</b><h2>每个故事，都值得一点意外。</h2><p>我是初月，你的导演。把最近的故事交给我，我会为下一幕准备几种可能。你可以亲自掷骰，也可以等意外自己找上门。</p></div>',
            api: '<p>初月使用独立的 AI 构思事件。请填写 API 地址和所需密钥，选择或输入模型后保存配置。</p>',
            preset: '<p>请选择与副 AI 模型匹配的酒馆预设。初月会保存副本，刷新后可以继续使用。智能适配可选。</p>',
            romance: '<p>想给故事加一点暧昧？开启绯慕就能体验「瑟瑟模式」。四种玩法都能搭配使用，切换时会保留你的选择。</p>',
        };
        if (key === 'plays') {
            panel.innerHTML = `<p data-tour-current aria-live="polite"></p>
                <p>${chat ? '点击切换会结束当前事件并清空旧候选。' : '选择将用于新聊天。'}也可以直接下一步，保留当前玩法。</p>
                <div class="red-tour-choices">${plays.filter(p => p.key !== 'dusk').map(p => `
                    <button type="button" data-choice="${p.key}" aria-pressed="false"><strong>${p.directorPreset.name}</strong>
                    <span>${descriptions[p.key]}</span><small>${p.hint} · ${p.settings.contextMessages} 层 · ${p.settings.targetCount} 个候选</small></button>`).join('')}</div>
                <div class="red-tour-dusk"><small>还有另一种玩法…</small><h3>黄昏 · 世界演绎</h3>
                <p>让初月走进世界书，寻找那些尚未发生的故事。</p>
                <details><summary>了解黄昏模式</summary><p>适合带内嵌世界书的角色卡，没有预设剧情也能用。首次需手动建立索引，可能分批调用副 AI，建议使用长上下文模型。世界书越大，时间和费用可能越高。</p>
                <p>读取 16 层 · 每池 5 个候选 · 剧情自动接续</p><button type="button" data-choice="dusk">选择黄昏</button></details></div>
                <p role="alert"></p>`;
        } else if (key === 'ready') {
            const state = director.settingsState();
            panel.innerHTML = `<h2>下一幕，交给你。</h2><p>点击悬浮骰子打开小窗，勾选「开启随机事件」后可以自动运行，也可以点击投掷。再次点击骰子就能收起小窗。</p>
                <p>${!chat ? '新聊天的默认设置已保存。打开角色聊天后即可开启随机事件。' : chat.enabled ? '当前聊天已开启随机事件。' : '开启后可能立即调用副 AI 准备事件池，主聊天仍由你发送。'}</p>
                ${state?.progressionMode ? '<p>命轨需要先投掷并确认起始事件。</p>' : ''}
                ${state?.hideDice ? '<p>你已隐藏骰子，可以在「随机事件」页操作。</p>' : ''}
                ${chat && !chat.enabled ? '<button type="button" data-tour="enable">开启随机事件并开始体验</button>' : ''}
                ${chat?.storyMode && !linked(context(), chat) && chat.storyIndex?.version !== 3 ? '<p>黄昏需要先建立世界书索引。</p><button type="button" data-tour="index">读取世界书</button>' : ''}
                <details><summary>遇到问题？</summary><p>生成失败时，先看诊断日志里的错误和建议。若与记忆插件冲突，可以尝试更换注入方式。</p>
                <button type="button" data-tour="logs">诊断日志</button> <button type="button" data-tour="injection">查看注入方式</button></details>
                <p role="alert"></p>`;
            if (chat && !chat.enabled) next.textContent = '稍后开启';
        } else panel.innerHTML = prompts[key];
        refresh(); remember();
        page.scrollTop = 0;
        bubble.querySelector('strong').focus({ preventScroll: true });
    }
    function stop() {
        step = -1; target?.classList.remove('red-tour-target'); target = null;
        delete page.dataset.touring; bubble.remove(); panel.remove();
    }
    function finish(where) {
        remember(true); stop(); navigate(where);
        win.querySelector('[data-page="' + where + '"]').scrollTop = 0;
    }
    function click(event) {
        const control = event.target.closest('button');
        if (!control || control.disabled) return;
        const action = control.dataset.tour;
        try {
            if (control.dataset.choice) {
                director.applyPlay(control.dataset.choice);
                director.changed(); refresh();
                if (control.dataset.choice === 'dusk' && director.state()) director.requestStoryReading?.();
            } else if (action === 'skip') finish('settings');
            else if (action === 'prev') show(step === 2 && skipApi ? 0 : step - 1);
            else if (action === 'next') {
                refresh();
                if (next.disabled) return;
                if (step === steps.length - 1) finish(director.state() ? 'events' : 'settings');
                else show(step === 0 && skipApi ? 2 : step + 1);
            } else if (action === 'enable') {
                if (!configured()) return show(1);
                if (!director.settingsState()?.headerPreset?.nativePresetName) return show(2);
                if (!director.state()) return show(step);
                director.update({ enabled: true });
                director.changed();
                finish('events');
                if (director.state()?.storyMode) director.requestStoryReading?.();
            } else if (action === 'index') director.requestStoryReading?.();
            else if (action === 'logs') finish('logs');
            else if (action === 'injection') {
                finish('settings');
                win.querySelector('button[data-folder="display"]')?.click();
                const input = settings.querySelector('[data-setting="injectionMode"]');
                input.scrollIntoView({ block: 'center' }); input.focus({preventScroll:true});
            }
        } catch (error) {
            const alert = panel.querySelector('[role="alert"]');
            if (alert) alert.textContent = error.message;
        }
    }
    function start(restart = false) {
        skipApi = !restart && configured();
        const resume = steps.findIndex(([key]) => key === context().extensionSettings?.[progressKey]);
        show(restart || resume < 0 ? 0 : resume === 1 && skipApi ? 2 : resume);
    }
    const saved = () => { if (step === 1) show(2); };
    bubble.onclick = panel.onclick = click;
    settings.addEventListener('input', refresh);
    settings.addEventListener('change', refresh);
    settings.addEventListener('red-connection-saved', saved);
    startButton.onclick = () => start(true);
    return { start, firstUse, stop, refresh, dispose() {
        stop(); startButton.onclick = null;
        settings.removeEventListener('input', refresh);
        settings.removeEventListener('change', refresh);
        settings.removeEventListener('red-connection-saved', saved);
    } };
}
