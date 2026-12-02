import { missingConnectionField } from './connections.js';

const completedKey = 'random_event_director_tour_v1';
const steps = [
    ['.red-connection', '请填写 API 地址和密钥，选择模型后保存配置。'],
    ['.red-headers', '请选择 AI 相应预设。'],
    ['[data-setting="injectionMode"]', '如果因为记忆插件的原因导致生成失败，可以尝试更换注入方式。'],
    ['[data-log-role="list"]', '生成失败时，到「诊断日志」查看最近的错误或注意记录。反馈问题时，可以点击「复制日志」。'],
];

export function setupTour(settings, director, context, startButton, navigate) {
    const doc = settings.ownerDocument, bubble = doc.createElement('aside');
    const window = settings.closest('#red_director_window');
    bubble.className = 'red-tour-bubble';
    bubble.innerHTML = '<small></small><p aria-live="polite"></p><button type="button"></button>';
    const next = bubble.querySelector('button');
    let step = -1, highlighted = null;
    const firstUse = () => !context().extensionSettings?.[completedKey];
    function show(i) {
        step = i;
        navigate(i === steps.length - 1 ? 'logs' : 'settings');
        const [selector, text] = steps[i], target = window.querySelector(selector);
        highlighted?.classList.remove('red-tour-target');
        highlighted = target.closest('label') || target;
        highlighted.classList.add('red-tour-target');
        if (target.tagName === 'DETAILS') target.open = true;
        window.querySelector('.red-tabs').after(bubble);
        bubble.querySelector('small').textContent = '新手引导 · ' + (i + 1) + ' / ' + steps.length;
        bubble.querySelector('p').textContent = text;
        next.textContent = i === steps.length - 1 ? '完成引导' : '下一步';
        next.disabled = false;
        refresh();
        highlighted.scrollIntoView({block:'start'});
    }
    function refresh() {
        if (step !== 0) return;
        const saved = director.connection?.read();
        next.disabled = Boolean(missingConnectionField(saved)) || ['endpoint','model','apiKey'].some(k =>
            settings.querySelector('[data-connection="' + k + '"]').value.trim() !== saved[k]);
    }
    function stop() { step = -1; highlighted?.classList.remove('red-tour-target'); highlighted = null; bubble.remove(); }
    function finish() {
        const ctx = context();
        if (ctx.extensionSettings) { ctx.extensionSettings[completedKey] = true; ctx.saveSettingsDebounced?.(); }
        stop(); window.querySelector('[data-page="logs"] [role="log"]')?.focus({preventScroll:true});
    }
    next.onclick = () => { refresh(); if (!next.disabled) { if (step === steps.length - 1) finish(); else show(step + 1); } };
    const start = () => show(0);
    const saved = () => { if (step === 0) show(1); };
    settings.addEventListener('input', refresh);
    settings.addEventListener('change', refresh);
    settings.addEventListener('red-connection-saved', saved);
    startButton.onclick = start;
    return { start, firstUse, stop, refresh, dispose() {
        stop(); startButton.onclick = null;
        settings.removeEventListener('input', refresh);
        settings.removeEventListener('change', refresh);
        settings.removeEventListener('red-connection-saved', saved);
    } };
}
