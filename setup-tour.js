import { missingConnectionField } from './connections.js';
import { plays, currentPlay } from './play-styles.js';
import { linked } from './doupo.js';

import { adapted } from './preset-adaptation.js';
const playKey = 'random_event_director_play_confirmed';
const completedKey = 'random_event_director_tour_v1';
const progressKey = 'random_event_director_tour_step';
const steps = [
    ['api', '连接副 AI', '[data-role="connection-host"]'],
    ['preset', '选择酒馆预设', '[data-role="header-host"]'],
    ['adapt', '酒馆预设适配（可选）', '[data-role="header-host"]'],
    ['plays', '今天，想让故事如何发展？'],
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
    bubble.innerHTML = `<small></small>
        <strong tabindex="-1" aria-live="polite"></strong><div class="red-tour-progress"><i></i></div>
        <div class="red-tour-actions"><button type="button" data-tour="prev">上一步</button>
        <button type="button" data-tour="next">下一步</button></div>`;
    panel.className = 'red-tour-panel';
    const button = action => bubble.querySelector('[data-tour="' + action + '"]');
    const next = button('next');
    const configured = () => !missingConnectionField(director.connection?.read());
    let step = -1, target;
    const chosen = () => !!(context().extensionSettings?.[playKey] || context().extensionSettings?.[completedKey] || linked(context(),director.state()));
    const preset = () => director.settingsState()?.headerPreset?.nativePresetName;
    const ready = () => configured() && !!preset() && chosen();
    director.requireSetup = ready;
    director.continueSetup = () => start();
    const firstUse = () => !ready() || !context().extensionSettings?.[completedKey] || !!context().extensionSettings?.[progressKey];
    function remember(done = false) {
        const ctx = context(), data = ctx.extensionSettings;
        if (!data) return;
        if (done) { data[completedKey] = true; delete data[progressKey]; }
        else data[progressKey] = steps[step][0];
        ctx.saveSettingsDebounced?.();
    }
    function refresh() {
        if (step < 0) return;
        const key = steps[step][0];
        if (key === 'preset' || key === 'adapt') next.disabled = !preset()
            || settings.querySelector('.red-headers')?.dataset.busy === 'true';
        if (key === 'adapt') next.textContent = adapted(context(), preset()) ? '下一步' : '跳过适配';
        if (key === 'api') {
            const saved = director.connection?.read();
            next.disabled = !configured() || ['endpoint','model','apiKey'].some(k =>
                settings.querySelector('[data-connection="' + k + '"]').value.trim() !== saved[k]) || ['nonStreaming','excludeSampling'].some(k =>
                settings.querySelector('[data-connection="' + k + '"]').checked !== !!saved[k]);
        }
        if (key === 'plays') {
            next.disabled = !chosen();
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
        if (i > 0 && !configured()) i = 0;
        if (i > 1 && !preset()) i = 1;
        if (i > 3 && !chosen()) i = 3;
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

        next.disabled = false;
        next.textContent = key === 'ready' ? '完成引导' : '下一步';
        settings.before(panel);
        const prompts = {
            api: '<p>初月使用独立的 AI 构思事件。请填写 API 地址和所需密钥，选择或输入模型后保存配置。</p>',
            preset: '<p>请选择与副 AI 模型匹配的酒馆预设。初月会保存副本，刷新后可以继续使用。下一步可选择是否适配。</p>',
            adapt: '<p>可以直接跳过，沿用当前预设。若经常遇到格式错误，推荐使用智能适配或手动排除冲突条目。之后也能在设置里调整。</p>',
        };
        if (key === 'plays') {
            panel.innerHTML = `<p data-tour-current aria-live="polite"></p>
                <p>${chat ? '点击切换会结束当前事件并清空旧候选。' : '选择将用于新聊天。'}请选择一种玩法。已有玩法可直接保留。</p>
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
                context().extensionSettings[playKey] = true; context().saveSettingsDebounced?.();
                director.changed(); refresh();
                if (control.dataset.choice === 'dusk' && director.state()) director.requestStoryReading?.();
            } else if (action === 'prev') show(step - 1);
            else if (action === 'next') {
                refresh();
                if (next.disabled) return;
                if (step === steps.length - 1) finish(director.state() ? 'events' : 'settings');
                else show(step + 1);
            } else if (action === 'enable') {
                if (!ready()) return show(4);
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
        const resume = steps.findIndex(([key]) => key === context().extensionSettings?.[progressKey]);
        show(restart ? 0 : resume >= 0 ? resume : !configured() ? 0 : !preset() ? 1 : !adapted(context(), preset()) ? 2 : 3);
    }
    const saved = () => { if (step === 0) show(1); };
    bubble.onclick = panel.onclick = click;
    settings.addEventListener('red-adaptation', refresh);
    settings.addEventListener('input', refresh);
    settings.addEventListener('change', refresh);
    settings.addEventListener('red-connection-saved', saved);
    startButton.onclick = () => start(true);
    return { start, firstUse, stop, refresh, ready, dispose() {
        stop(); startButton.onclick = null;
        delete director.requireSetup;
        delete director.continueSetup;
        settings.removeEventListener('red-adaptation', refresh);
        settings.removeEventListener('input', refresh);
        settings.removeEventListener('change', refresh);
        settings.removeEventListener('red-connection-saved', saved);
    } };
}
