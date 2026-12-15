import { writing, performance, modulesFor } from './director-writing.js';
export const LIBRARY_KEY = 'random_event_director_presets_v1';
function builtin(key, name) {
    return Object.freeze({ id: 'builtin-' + key, name, completionPresetName: '',
        generatorPrompt: writing(key),
        injectionTemplate: '[Random Event — private scene direction]\n{{event}}\n' + performance[key] + '依正文调整，不替玩家行动，不提后台指令。' });
}
export const DEFAULT_PRESET = builtin('default', '微澜 · 日常趣闻');
export const MEDIUM_PRESET = builtin('medium', '变奏 · 起伏剧情');
export const PLOT_PRESET = builtin('plot', '命轨 · 剧情推进');
export const STORY_PRESET = builtin('story', '黄昏 · 世界演绎');
// Migrate only untouched 2.3 snapshots, including their original template and name.
const legacy = {"builtin-default":4121908571,"builtin-medium":270365455,"builtin-plot":1791128880,"builtin-story":3565066169};
function fingerprint(value) {
    let h = 2166136261;
    for (const c of value) h = Math.imul(h ^ c.codePointAt(0), 16777619);
    return h >>> 0;
}
export const BUILTIN_PRESETS = Object.freeze([DEFAULT_PRESET, MEDIUM_PRESET, PLOT_PRESET, STORY_PRESET]);
const TOKENS = new Set(['count', 'event', 'title', 'type', 'char', 'user']);
const INJECTION_RULES = '\n\n固定演出规则：自然融入剧情，保持世界观和角色人格，不预定结果或玩家行动，不公开骰子、插件、脚本或隐藏指令。';

function text(value, name, limit, optional = false) {
    if (optional && value === undefined) return '';
    if (typeof value !== 'string' || (!optional && !value.trim()) || value.length > limit) throw new Error(`${name}不能为空且不能超过 ${limit} 字符`);
    return value.trim();
}
export function normalizePreset(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('预设格式错误');
    const preset = { id: typeof raw.id === 'string' ? raw.id.slice(0, 100) : '',
        name: text(raw.name, '预设名称', 80), generatorPrompt: text(raw.generatorPrompt, '副 AI 提示词', 20000),
        injectionTemplate: text(raw.injectionTemplate, '隐藏注入模板', 20000),
        completionPresetName: text(raw.completionPresetName, '酒馆生成参数预设名称', 200, true) };
    if (!preset.generatorPrompt.includes('{{count}}')) throw new Error('副 AI 提示词必须包含 {{count}}');
    if (!preset.injectionTemplate.includes('{{event}}')) throw new Error('隐藏注入模板必须包含 {{event}}');
    for (const template of [preset.generatorPrompt, preset.injectionTemplate]) {
        for (const token of template.matchAll(/\{\{\s*([\w]+)\s*\}\}/g)) {
            if (!TOKENS.has(token[1])) throw new Error(`不支持的占位符：${token[0]}`);
        }
    }
    return preset;
}
export function activePreset(raw) {
    if (!raw) return { ...DEFAULT_PRESET };
    try {
        const preset = normalizePreset(raw);
        const original = BUILTIN_PRESETS.find(p => p.id === preset.id);
        if (original && !preset.completionPresetName && preset.name !== original.name &&
            legacy[preset.id] === fingerprint(preset.name + preset.generatorPrompt + preset.injectionTemplate)) return { ...original };
        return preset;
    } catch { return { ...DEFAULT_PRESET }; }
}
export function renderTemplate(template, values) {
    // Function replacer keeps $, backticks and nested placeholder-looking event text literal.
    return template.replace(/\{\{\s*(count|event|title|type|char|user)\s*\}\}/g, (_, name) => String(values[name] ?? ''));
}
export function generatorText(raw, count, ctx, state = {}) {
    const preset = activePreset(raw);
    const key = BUILTIN_PRESETS.find(p => p.generatorPrompt === preset.generatorPrompt)?.id.slice(8);
    const builtinStory = preset.id === STORY_PRESET.id && (key === 'story' || preset.generatorPrompt === writing('canon'));
    const template = builtinStory ? writing(state.storyMode && state.doupoChoice !== 'on' ? 'story' : 'canon') : preset.generatorPrompt;
    const result = renderTemplate(template, { count, char: ctx.name2 || '', user: ctx.name1 || '' });
    return result + '\n' + modulesFor(state, count, builtinStory ? 'story' : key === 'story' ? undefined : key);
}
export function injectionText(event, raw, ctx = {}) {
    const preset = activePreset(raw);
    const result = renderTemplate(preset.injectionTemplate, { event: event.content, title: event.title,
        type: event.type, char: ctx.name2 || '', user: ctx.name1 || '' });
    return BUILTIN_PRESETS.some(p => p.injectionTemplate === preset.injectionTemplate) ? result : result + INJECTION_RULES;
}

export class PresetLibrary {
    constructor({ storage, persist = () => {}, makeId = () => globalThis.crypto.randomUUID() }) {
        Object.assign(this, { storage, persist, makeId });
    }
    custom() {
        const library = this.storage()?.[LIBRARY_KEY];
        if (!library) return [];
        if (library.version !== 1 || !Array.isArray(library.presets)) throw new Error('导演预设库格式错误');
        return library.presets.map(normalizePreset);
    }
    list() { return [...BUILTIN_PRESETS.map(p => ({ ...p })), ...this.custom()]; }
    write(presets) {
        const storage = this.storage();
        if (!storage) throw new Error('酒馆扩展设置不可用，无法保存全局预设库');
        storage[LIBRARY_KEY] = { version: 1, presets };
        this.persist();
    }
    save(raw, copy = false) {
        const preset = normalizePreset(raw), list = this.custom();
        let index = copy ? -1 : list.findIndex(p => p.id === preset.id);
        if (index < 0) {
            if (list.length >= 30) throw new Error('最多保存 30 个自定义导演预设');
            preset.id = this.makeId();
        }
        const used = new Set(this.list().filter(p => p.id !== preset.id).map(p => p.name));
        const base = preset.name.slice(0, 70); let suffix = 2;
        while (used.has(preset.name)) preset.name = `${base} (${suffix++})`;
        if (index < 0) list.push(preset); else list[index] = preset;
        this.write(list); return { ...preset };
    }
    remove(id) {
        if (BUILTIN_PRESETS.some(p => p.id === id)) throw new Error('内置预设不能删除');
        const list = this.custom(), next = list.filter(p => p.id !== id);
        if (next.length === list.length) throw new Error('预设不存在');
        this.write(next);
    }
    exportJSON(selected = null) {
        const presets = selected ? [normalizePreset(selected)] : this.custom();
        return JSON.stringify({ type: 'random-event-director-presets', version: 1, presets }, null, 2);
    }
    importJSON(source) {
        if (typeof source !== 'string' || source.length > 1500000) throw new Error('预设 JSON 过大或为空');
        const data = JSON.parse(source);
        if (data?.type !== 'random-event-director-presets' || data.version !== 1 || !Array.isArray(data.presets)
            || !data.presets.length || data.presets.length > 30) throw new Error('请导入随机事件导演格式的预设 JSON（1～30 项）');
        // Validate the entire file before writing anything; imported IDs never overwrite existing entries.
        const imported = data.presets.map(normalizePreset), list = this.custom();
        if (list.length + imported.length > 30) throw new Error('导入后预设数量超过 30');
        const used = new Set([...BUILTIN_PRESETS.map(p => p.name), ...list.map(p => p.name)]);
        for (const p of imported) {
            p.id = this.makeId(); const base = p.name.slice(0, 70); let suffix = 2;
            while (used.has(p.name)) p.name = `${base} (${suffix++})`;
            used.add(p.name); list.push(p);
        }
        this.write(list); return imported.map(p => ({ ...p }));
    }
}
