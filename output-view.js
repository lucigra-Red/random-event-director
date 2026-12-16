import { analyzeFailure } from './ai-output.js';
import { presetCopy } from './preset-adaptation.js';

export function mountOutputView(win, mini, d, context, adjust) {
    const doc = win.ownerDocument;
    const dialog = doc.createElement('dialog');
    dialog.className = 'red-response-view';
    dialog.setAttribute('aria-label','副 AI 原始回复');
    dialog.innerHTML = `<header><strong>副 AI 原始回复</strong><button type="button" aria-label="关闭">×</button></header>
    <small></small><p></p><textarea readonly spellcheck="false" aria-label="原始文本"></textarea>
    <div><button type="button" data-copy>复制全文</button><button type="button" data-analyze>智能排查</button></div>
    <small data-privacy></small><section role="status"></section><button type="button" data-adjust hidden>前往手动适配</button>`;
    doc.body.append(dialog);
    const find = q=>dialog.querySelector(q);
    const raw = find('textarea'), note = find('section'), analyze = find('[data-analyze]');
    let sample, controller, timer;
    const progress = doc.createElement('div'), secondary = doc.createElement('div');
    progress.className = secondary.className = 'red-ai-progress';
    win.querySelector('.red-tabs').after(progress);
    mini.querySelector('[data-mini="title"]').after(secondary);
    function tick() {
        const current = d.aiJobs?.size ? d.settingsState()?.owner : null;
        const lines = Array.from(d.aiJobs?.values() || []).filter(j=>j.owner === current)
            .map(j=>j.label + (j.streaming ? ' · 已接收 ' + j.chars.toLocaleString() + ' 字符' : '') + ' · ' + Math.floor((Date.now()-j.start)/1000) + ' 秒');
        progress.textContent = lines.join(' / ');
        secondary.textContent = lines.filter(t=>!/^预设适配|^智能排查|^剧情讨论/.test(t)).join(' / ');
        progress.hidden = !lines.length;
        secondary.hidden = !secondary.textContent;
        if (controller) note.textContent = lines.find(t=>t.startsWith('智能排查')) || '正在排查…';
    }
    d.progressChanged = () => {
        clearInterval(timer); tick();
        if (d.aiJobs?.size) timer = setInterval(tick, 400);
    };
    tick();
    function reset() {
        controller?.abort(); controller = null; sample = null;
        raw.value = note.textContent = find('p').textContent = find('small').textContent = '';
        find('[data-adjust]').hidden = true;
        analyze.textContent = '智能排查';
    }
    function close() { reset(); if (dialog.open) dialog.close(); }
    find('header button').onclick = close;
    dialog.oncancel = close;
    find('[data-copy]').onclick = async () => {
        try { await doc.defaultView.navigator.clipboard.writeText(raw.value); find('[data-copy]').textContent = '已复制'; }
        catch { raw.focus(); raw.select(); find('[data-copy]').textContent = '已选中，请手动复制'; }
    };
    const canAdjust = () => sample?.name && sample.owner === d.settingsState()?.owner
        && sample.name === d.settingsState()?.headerPreset?.nativePresetName
        && presetCopy(context(),sample.name)?.revision === sample.revision;
    analyze.onclick = async () => {
        if (controller) { controller.abort(); return; }
        const job = controller = new AbortController();
        analyze.textContent = '停止排查';
        try {
            const answer = await analyzeFailure(d,sample,job);
            if (controller !== job) return;
            note.textContent = answer;
            find('[data-adjust]').hidden = !canAdjust();
        } catch (e) {
            if (controller === job) note.textContent = job.signal.aborted ? '已停止排查。' : e.message;
        } finally {
            if (controller === job) { controller = null; analyze.textContent = '重新排查'; note.scrollIntoView({block:'nearest'}); }
        }
    };
    find('[data-adjust]').onclick = () => {
        if (!canAdjust()) return;
        close(); adjust();
    };
    function open(data) {
        if (!data) return;
        reset(); sample = data;
        find('small').textContent = data.label + ' · ' + data.chars + ' 字符 · ' + (data.elapsed/1000).toFixed(1) + ' 秒';
        find('p').textContent = data.reason;
        find('[data-copy]').textContent = '复制全文';
        raw.value = data.raw;
        find('[data-privacy]').textContent = '点击智能排查会将本次回复、格式要求与相关预设条目发给副 AI，额外调用一次。仅提供建议，不自动修改。';
        dialog.showModal();
    }
    return { open, close, refresh() {
        if (sample && sample.owner !== d.settingsState()?.owner) close();
        tick();
    },dispose() { close(); clearInterval(timer); delete d.progressChanged; dialog.remove(); progress.remove(); secondary.remove(); } };
}
