import { headerEntries, nativeHeaderReference, loadHeaderBody, pendingHeader } from './headers.js';
import { analyzePreset, presetRevision, savedAdaptation, saveAdaptation, presetCopy } from './preset-adaptation.js';
import { completionPresets } from './api.js';

export function mountHeaderUI(host, director, context) {
    host.innerHTML = `<details class="red-headers" open><summary>酒馆预设</summary><div class="red-body">
      <label class="red-column">酒馆预设（必选）<select class="text_pole" required data-header="selected"></select></label>
      <small data-header="snapshot"></small>
      <small>初月会保留所选预设的副本，切换预设后才会替换。开启提示词参考时，仍会过滤能匹配到的主预设条目。</small>
      <div class="red-adapt">
        <button type="button" data-header="adapt">智能适配预设</button>
        <small>将已启用的预设文本发给副 AI，找出与事件格式冲突的条目。仅影响初月，不修改酒馆预设。</small>
        <small data-header="result"></small>
        <details data-header="review" hidden><summary>查看排除条目</summary>
          <small>勾选后在初月中排除，取消勾选即可恢复。</small>
          <div data-header="rows"></div>
          <button type="button" data-header="reset">清除适配记录</button>
        </details>
      </div><p role="status"></p></div></details>`;
    const root = host.firstElementChild, select = root.querySelector('select'), notice = root.querySelector('[role="status"]');
    const field = name => root.querySelector('[data-header="' + name + '"]');
    const adapt = field('adapt'), review = field('review'), rows = field('rows'), result = field('result');
    let last = '', controller = null, rendered = '', disposed = false, selection = null;
    function currentName(ctx) {
        return director.settingsState(ctx)?.headerPreset?.nativePresetName || '';
    }
    function renderReview(ctx, name) {
        const copy = presetCopy(ctx, name);
        const saved = copy && savedAdaptation(ctx, name);
        if (!saved) {
            result.textContent = ''; review.hidden = true; rendered = ''; rows.replaceChildren();
            return;
        }
        const entries = copy.entries;
        if (copy.revision !== saved.revision) {
            result.textContent = '预设内容已变化，旧适配已暂停，请重新适配。';
            review.hidden = true; rendered = ''; return;
        }
        const key = JSON.stringify([name, saved]);
        if (key === rendered) return;
        rendered = key;
        result.textContent = '已适配 · 排除 ' + saved.excluded.length + ' / ' + entries.length + ' 个条目';
        review.hidden = false;
        review.querySelector('small').hidden = !saved.suggested.length;
        review.querySelector('summary').textContent = saved.suggested.length ? '查看排除条目' : '管理适配记录';
        rows.replaceChildren();
        for (const i of saved.suggested) {
            const label = root.ownerDocument.createElement('label');
            const check = root.ownerDocument.createElement('input');
            check.type = 'checkbox'; check.checked = saved.excluded.includes(i);
            check.onchange = () => {
                const live = context();
                if (currentName(live) !== name || savedAdaptation(live, name) !== saved || controller) return refresh();
                const excluded = saved.suggested.filter(n => n === i ? check.checked : saved.excluded.includes(n));
                saveAdaptation(live, name, { ...saved, excluded });
                refresh();
            };
            label.append(check, (i + 1) + ' · ' + entries[i].name);
            label.title = entries[i].content;
            rows.append(label);
        }
    }
    function refresh() {
        const ctx = context(), state = director.settingsState(), selected = state?.headerPreset?.nativePresetName || '';
        const copy = presetCopy(ctx, selected);
        const names = completionPresets(ctx, 'openai'), key = JSON.stringify([names, selected, state?.owner, copy?.revision]);
        if (last !== key) {
            last = key; notice.textContent = ''; review.open = false;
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
        adapt.textContent = controller ? '停止适配' : '智能适配预设';
        renderReview(ctx, selected);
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
            if (!disposed) { refresh(); notice.textContent = message; }
        }
    };
    field('reset').onclick = () => {
        const ctx = context();
        saveAdaptation(ctx, currentName(ctx), null);
        refresh(); notice.textContent = '已恢复全部预设条目。';
    };
    adapt.onclick = async () => {
        if (controller) { controller.abort(); return; }
        const ctx = context(), state = director.settingsState(ctx), name = currentName(ctx);
        const task = controller = new AbortController();
        try {
            refresh();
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
            saveAdaptation(live, name, { revision, suggested, excluded: suggested });
            notice.textContent = suggested.length ? '适配已保存，从下次请求起生效。' : '未发现明显的格式冲突。';
        } catch (error) {
            if (!disposed) notice.textContent = task.signal.aborted ? '已停止适配。' : error.message;
        } finally {
            controller = null;
            if (!disposed) refresh();
        }
    };
    refresh();
    return { refresh, dispose() { disposed = true; selection?.controller.abort(); controller?.abort(); root.remove(); } };
}
