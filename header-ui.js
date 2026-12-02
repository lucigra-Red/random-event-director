import { nativeHeaderReference, nativePreset } from './headers.js';
import { completionPresets } from './api.js';

export function mountHeaderUI(host, director, context) {
    host.innerHTML = `<details class="red-headers" open><summary>酒馆预设</summary><div class="red-body">
      <label class="red-column">选择酒馆预设<select class="text_pole" data-header="selected"></select></label>
      <small>请选择与模型匹配的预设。</small><p role="status"></p></div></details>`;
    const root = host.firstElementChild, select = root.querySelector('select'), notice = root.querySelector('[role="status"]');
    let last = '';
    function refresh() {
        const ctx = context(), state = director.settingsState(), selected = state?.headerPreset?.nativePresetName || '';
        const current = ctx.getPresetManager?.('openai')?.getSelectedPresetName?.();
        const names = completionPresets(ctx, 'openai'), key = JSON.stringify([names, current, selected, state?.owner]);
        if (last !== key) {
            last = key; notice.textContent = '';
            select.replaceChildren(new Option(current ? '跟随酒馆当前预设 · ' + current : '跟随酒馆当前预设', ''));
            for (const name of names) select.add(new Option(name, name));
            if (selected && !names.includes(selected)) select.add(new Option(selected + '（已不存在）', selected));
        }
        select.value = selected; select.disabled = !state || director.busy;
    }
    select.onchange = () => {
        try {
            const ref = select.value ? nativeHeaderReference(select.value) : null;
            if (ref) nativePreset(ref, context());
            director.applyHeader(ref); refresh(); notice.textContent = '酒馆预设已保存。';
        } catch (e) { refresh(); notice.textContent = e.message; }
    };
    refresh(); return { refresh, dispose() { root.remove(); } };
}
