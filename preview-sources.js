import { presetEntries } from './preset-filter.js';

export function manager(ctx) {
    return ctx?.openai?.promptManager ?? ctx?.promptManager;
}

const textOf = content => typeof content === 'string' ? content : Array.isArray(content)
    ? content.filter(p => p?.type === 'text').map(p => p.text).join('\n') : '';
const key = (role, text) => role + '\n' + text.replace(/\r\n?/g, '\n').trim();

// Only read the tree created for this preview. Never edit the live prompt manager.
export function previewSources(ctx, previous) {
    const pm = manager(ctx);
    const root = pm?.messages;
    if (!root?.collection || root === previous) return null;
    const preset = ctx.chatCompletionSettings;
    if (!preset?.prompts?.length) return null;
    const entries = presetEntries(preset, pm.activeCharacter?.id ?? ctx.characterId, true);
    const active = new Map(entries.map(p => [p.id, p]));
    const overridden = new Set(pm.overriddenPrompts);
    const sources = new Map();
    function visit(node, group) {
        if (Array.isArray(node?.collection)) {
            for (const child of node.collection) visit(child, node.identifier);
            return;
        }
        const content = textOf(node?.content);
        if (!content.trim()) return;
        const id = node.identifier;
        const entry = active.get(id);
        const replacement = overridden.has(id);
        const memory = entry && /worldline_override|\{\{\s*get(?:global)?var::[^}\n]*(?:记忆|memory|summary|总结)/i.test(entry.content);
        const presetOnly = entry && !replacement && !memory && (group === id || group === 'root');
        const k = key(node.role, content);
        // An identical row also owned by a non-preset source is ambiguous.
        sources.set(k, presetOnly && sources.get(k) !== false);
    }
    visit(root, '');
    return sources;
}

// Match the final preview after extension hooks, without relying on its message order.
export function filterPreview(rows, sources) {
    if (!sources?.size || !Array.isArray(rows)) return rows;
    return rows.filter(row => typeof row?.content !== 'string' || !sources.get(key(row.role, row.content)));
}
