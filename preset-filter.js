// Keep entry identity until the secondary header is rendered. Never edit host prompts.
const roles = new Set(['system', 'user', 'assistant']);
export function presetEntries(raw, characterId, preview = false) {
    const direct = Array.isArray(raw?.messages);
    const prompts = direct ? raw.messages : raw?.prompts;
    if (!Array.isArray(prompts)) return [];
    const orders = !direct && Array.isArray(raw.prompt_order) ? raw.prompt_order : [];
    const order = (orders.find(p => characterId != null && String(p?.character_id) === String(characterId))
        || orders.find(p => Number(p?.character_id) === 100001)
        || orders.find(p => Number(p?.character_id) === 100000) || orders[0])?.order;
    const byId = new Map(prompts.filter(Boolean).map(p => [p.identifier, p]));
    const enabled = Array.isArray(order)
        ? order.filter(p => p && p.enabled !== false).map(p => byId.get(p.identifier)) : prompts;
    return enabled.filter(p => p && !p.marker && p.enabled !== false && typeof p.content === 'string'
        && p.content.trim() && (!direct || roles.has(p.role))
        && (!preview || !Array.isArray(p.injection_trigger) || !p.injection_trigger.length || p.injection_trigger.includes('normal')))
        .map(p => ({
            id: p.identifier ?? p.id ?? prompts.indexOf(p),
            name: String(p.name || p.identifier || '条目 ' + (prompts.indexOf(p) + 1)),
            role: roles.has(p.role) ? p.role : 'system',
            content: p.content,
        }));
}

// Only expand stable names here. Running arbitrary macros a second time could change variables.
function variants(content, ctx) {
    const expanded = content.replace(/\{\{\s*(char|user)\s*\}\}/gi, (token, key) =>
        (key.toLowerCase() === 'char' ? ctx.name2 : ctx.name1) || token);
    return expanded === content ? [content] : [content, expanded];
}

function mainEntries(ctx) {
    if (!ctx) return [];
    const api = ctx.mainApi || 'openai';
    const current = api === 'openai' ? ctx.chatCompletionSettings : ctx.textCompletionSettings;
    const character = ctx.promptManager?.activeCharacter?.id ?? ctx.characterId;
    if (current?.prompts?.length) return presetEntries({ prompts: current.prompts, prompt_order: current.prompt_order }, character, true);
    const manager = ctx.getPresetManager?.(api);
    const name = manager?.getSelectedPresetName?.();
    return name ? presetEntries(manager.getCompletionPresetByName?.(name), character, true) : [];
}

const normalizeLine = line => line.trim().replace(/[ \t]+/g, ' ');
const linesOf = text => text.split(/\r\n?|\n/).map(normalizeLine);
const keyOf = text => linesOf(text.trim()).join('\n');

// Some hosts squash several system messages into a single row. Index by first line,
// then compare full entries on line boundaries; no patterns are built from preset text.
export function mainPresetFilter(ctx) {
    let entries;
    try { entries = mainEntries(ctx); } catch { return text => text; }
    if (!entries.length) return text => text;
    const byLine = new Map();
    const history = new Set();
    // Keep references to original chat messages. Avoid turning the entire chat into
    // a second, normalized copy on every preview.
    for (const message of ctx.chat || []) if (typeof message?.mes === 'string') history.add(message.mes.trim());
    for (const entry of entries) {
        for (const content of variants(entry.content, ctx)) {
            const key = keyOf(content);
            if (!key || history.has(content.trim()) || history.has(key)) continue;
            const lines = key.split('\n');
            const group = byLine.get(lines[0]) || [];
            group.push({ lines, role: entry.role, short: key.length < 6 });
            byLine.set(lines[0], group);
        }
    }
    for (const group of byLine.values()) group.sort((a, b) => b.lines.length - a.lines.length);
    return (text, role) => {
        if (!text || (role && !roles.has(role))) return text;
        if (history.has(text)) return text;
        const raw = text.split(/\r\n?|\n/);
        const lines = raw.map(normalizeLine);
        const kept = [];
        for (let i = 0; i < lines.length;) {
            const match = byLine.get(lines[i])?.find(entry =>
                (!role || entry.role === role)
                && (!entry.short || (role === 'system' && lines.length === entry.lines.length))
                && (role !== 'user' && role !== 'assistant' || lines.length === entry.lines.length)
                && entry.lines.every((line, j) => line === lines[i + j]));
            if (match) i += match.lines.length;
            else kept.push(raw[i++]);
        }
        return kept.length === raw.length ? text : kept.join('\n').trim();
    };
}

