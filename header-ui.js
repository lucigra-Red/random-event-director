import { headerEntries, nativeHeaderReference, loadHeaderBody, pendingHeader } from './headers.js';
import { analyzePreset, presetRevision, saveAdaptation, presetCopy } from './preset-adaptation.js';
import { completionPresets } from './api.js';

export function mountHeaderUI(host, director, context) {
    host.innerHTML = `<details class="red-headers" open><summary>酒馆预设</summary><div class="red-body">
      <label class="red-column">酒馆预设（必选）<select class="text_pole" required data-header="selected"></select></label>
      <small data-header="snapshot"></small>
      <small>初月会保留所选预设的副本，切换预设后才会替换。开启提示词参考时，仍会过滤能匹配到的主预设条目。</small>
      <div class="red-adapt">
        <div class="red-actions"><button type="button" data-header="adapt">智能适配预设</button>
        <button type="button" data-header="manual">手动适配</button></div>
        <small>将已启用的预设文本发给副 AI，找出与事件格式冲突的条目。仅影响初月，不修改酒馆预设。</small>
        <small data-header="result"></small>
        <details data-header="review" hidden><summary>检查全部条目</summary>
          <small>勾选后在初月中排除，取消勾选即可恢复。</small>
          <div data-header="rows"></div>
          <div class="red-actions"><button type="button" data-header="confirm">确认适配</button>
          <button type="button" data-header="undo">取消</button></div>
        </details>
      </div><p role="status"></p></div></details>`;
    const root = host.firstElementChild, select = root.querySelector('select'), notice = root.querySelector('[role="status"]');
    const field = name => root.querySelector('[data-header="' + name + '"]');
    const adapt = field('adapt'), review = field('review'), rows = field('rows'), result = field('result');
    let last = '', controller = null, draft = null, retry = false, disposed = false, selection = null;
    function currentName(ctx) {
        return director.settingsState(ctx)?.headerPreset?.nativePresetName || '';
    }
    function notify() {
        root.dispatchEvent(new Event('red-adaptation', { bubbles:true }));
    }
    function closeReview() {
        draft = null; review.hidden = true; review.open = false; rows.replaceChildren();
    }
    function reviewEntries(ctx, name) {
        const copy = presetCopy(ctx, name);
        if (!copy) throw new Error('未找到预设副本，请重新选择。');
        const saved = copy.adaptation;
        draft = { name, owner:director.settingsState(ctx)?.owner, copy, saved, exclude:new Set(saved?.excluded || []) };
        rows.replaceChildren();
        for (const [i,entry] of copy.entries.entries()) {
            const item = root.ownerDocument.createElement('div');
            item.className = 'red-variant';
            const check = root.ownerDocument.createElement('input');
            check.type = 'checkbox'; check.checked = draft.exclude.has(i);
            check.onchange = () => check.checked ? draft.exclude.add(i) : draft.exclude.delete(i);
            const label = root.ownerDocument.createElement('label');
            label.append(check, (i+1) + ' · 排除 ' + entry.name);
            const info = root.ownerDocument.createElement('details'), summary = root.ownerDocument.createElement('summary');
            summary.textContent = '查看条目正文';
            const text = root.ownerDocument.createElement('pre');
            text.textContent = entry.content;
            info.append(summary,text); item.append(label,info); rows.append(item);
        }
        review.hidden = false; review.open = true; notify();
    }
    function refresh() {
        const ctx = context(), state = director.settingsState(), selected = state?.headerPreset?.nativePresetName || '';
        const copy = presetCopy(ctx, selected);
        const names = completionPresets(ctx, 'openai'), key = JSON.stringify([names, selected, state?.owner, copy?.revision]);
        if (last !== key) {
            last = key; notice.textContent = ''; review.open = false;
            closeReview(); retry = false;
            if (controller && !copy) controller.abort();
            const placeholder = new Option('请选择酒馆预设', '');
            placeholder.disabled = true;
            select.replaceChildren(placeholder);
            for (const name of names) if (name) select.add(new Option(name, name));
            if (selected && !names.includes(selected)) select.add(new Option(selected + (copy ? '（已保存副本）' : '（已不存在）'), selected));
        }
        select.value = selection?.name || selected;
        select.disabled = !state || director.busy || !!controller || !!selection;
        field('snapshot').textContent = selection ? '正在读取预设…' : copy ? '已保存副本 · ' + copy.entries.length + ' 个有效条目'
            : selected ? '首次使用时将保存这份预设的副本。' : '请选择与副 AI 模型匹配的预设。';
        adapt.disabled = !controller && (!selected || !state || !!selection || director.busy || !!director.fill || !!director.discussion?.guideTask || !!director.discussion?.chatTask);
        adapt.textContent = controller ? '停止适配' : retry ? '重新适配' : '智能适配预设';
        field('manual').disabled = !!controller || adapt.disabled;
        field('manual').textContent = retry ? '切换手动适配' : copy?.adaptation ? '手动调整' : '手动适配';
        const saved = copy?.adaptation;
        result.textContent = saved ? '已适配 · 排除 ' + saved.excluded.length + ' / ' + copy.entries.length + ' 个条目' : '';
        root.dataset.busy = String(!!controller || !!selection || !!draft);
        for (const control of review.querySelectorAll('input,button')) control.disabled = !!controller || !!selection;
    }
    select.onchange = async () => {
        const ctx = context(), state = director.settingsState(ctx);
        if (!select.value || !state || selection || controller) return refresh();
        const ref = nativeHeaderReference(select.value);
        const task = selection = { name: select.value, controller: new AbortController() };
        let message = '';
        try {
            refresh();
            const loading = loadHeaderBody(ref, ctx, task.controller.signal);
            if (loading) await loading;
            if (disposed || task.controller.signal.aborted || director.settingsState()?.owner !== state.owner) return;
            director.applyHeader(ref);
            message = '预设副本已保存。';
        } catch (e) { message = e.message; }
        finally {
            selection = null;
            if (!disposed) { refresh(); notice.textContent = message; notify(); }
        }
    };
    field('undo').onclick = () => { closeReview(); refresh(); notify(); };
    field('manual').onclick = async () => {
        const ctx = context(), state = director.settingsState(ctx), name = currentName(ctx);
        if (!name || controller || selection) return;
        const task = selection = { name, controller:new AbortController() };
        try {
            refresh();
            const loading = pendingHeader(state.headerPreset, ctx, task.controller.signal);
            if (loading) await loading;
            const live = context();
            if (disposed || currentName(live) !== name || director.settingsState(live)?.owner !== state.owner) return;
            refresh(); reviewEntries(live, name);
            notice.textContent = '勾选要排除的条目。全部保留也可直接确认。';
        } catch (e) { notice.textContent = e.message; }
        finally { selection = null; if (!disposed) { refresh(); notify(); } }
    };
    field('confirm').onclick = () => {
        const ctx = context();
        if (!draft || controller || selection) return;
        const {copy,name,owner,saved,exclude} = draft;
        if (currentName(ctx) !== name || director.settingsState(ctx)?.owner !== owner || presetCopy(ctx,name) !== copy || copy.adaptation !== saved) {
            closeReview(); refresh(); notify(); notice.textContent = '预设已切换，请重新检查。'; return;
        }
        try {
            saveAdaptation(ctx,name,{revision:copy.revision,suggested:saved?.suggested || [],excluded:[...exclude].sort((a,b)=>a-b),mode:'manual'});
            closeReview(); retry = false; refresh(); notify(); notice.textContent = '手动适配已保存。';
        } catch (e) { notice.textContent = e.message; }
    };
    adapt.onclick = async () => {
        if (controller) { controller.abort(); return; }
        const ctx = context(), state = director.settingsState(ctx), name = currentName(ctx);
        closeReview();
        const task = controller = new AbortController();
        try {
            refresh(); notify();
            const loading = pendingHeader(state.headerPreset, ctx, task.signal);
            if (loading) { await loading; task.signal.throwIfAborted(); }
            const entries = headerEntries(name, ctx);
            if (!entries.length) throw new Error('该预设没有已启用的文本条目。');
            notice.textContent = '正在检查 ' + entries.length + ' 个条目…';
            const suggested = await analyzePreset(director, ctx, state, entries, task);
            const live = context();
            if (disposed || task.signal.aborted || currentName(live) !== name || director.settingsState(live)?.owner !== state.owner) return;
            const revision = presetRevision(entries);
            if (revision !== presetRevision(headerEntries(name, live))) throw new Error('预设内容已变化，请重新适配。');
            saveAdaptation(live, name, { revision, suggested, excluded: suggested, mode:'smart' });
            retry = false;
            notice.textContent = suggested.length ? '适配已保存，从下次请求起生效。' : '未发现明显的格式冲突。';
        } catch (error) {
            retry = !task.signal.aborted;
            if (!disposed) notice.textContent = retry ? '智能适配失败 · ' + error.message + ' 可重试或手动适配，格式错误时可到诊断日志查看原始回复。' : '已停止适配。';
        } finally {
            controller = null;
            if (!disposed) { refresh(); notify(); }
        }
    };
    refresh();
    return { refresh, dispose() { disposed = true; selection?.controller.abort(); controller?.abort(); root.remove(); } };
}
