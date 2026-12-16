import { storyPromptKey, parseStoryJSON } from './story-worldbook.js';

const marker = 'chuyue.collab.doupo.v1';
const legacy = ['dpc-cover-mount', 'doupo-agent-round-input-card', 'doupo-agent-recall-tail'];
function marked(script) {
    if (!script || typeof script !== 'object') return false;
    if (Array.isArray(script)) return script.some(marked);
    return script.id === '10bfce93-030e-44e6-a8d2-b13f878a5389' || script.data?.chuyueCollab === marker
        || script.content?.trim?.() === '/* ' + marker + ' */' || marked(script.scripts);
}
export function doupoCard(ctx) {
    if (ctx?.groupId != null) return null;
    const data = ctx?.characters?.[ctx.characterId]?.data;
    const ext = data?.extensions;
    if (!ext) return null;
    const helper = ext.tavern_helper;
    const scripts = Array.isArray(helper)
        ? helper.find(entry => Array.isArray(entry) && entry[0] === 'scripts')?.[1]
        : helper?.scripts;
    if (marked(scripts) || marked(ext.TavernHelper_scripts)) return data;
    const ids = new Set(Array.isArray(ext.regex_scripts) ? ext.regex_scripts.map(row => row?.id) : []);
    const hits = legacy.filter(id => ids.has(id)).length;
    return hits >= 2 || (hits === 1 && ext.world === '斗破世界书') ? data : null;
}
export function linked(ctx, s) {
    // The marker activates this chat once. The saved choice belongs to its chat owner.
    return Boolean(ctx?.groupId == null && s?.storyMode && s.doupoChoice === 'on');
}
function narrative(ctx, s) {
    return ctx.chat.filter((m,i) => !m.is_system && !m.is_user && (i === 0 || m.gen_finished)
        && typeof m.mes === 'string').slice(-s.contextMessages).map(m => m.mes.replace(/<!--[\s\S]*?-->/g, '').trim()).join('\n');
}
function playerContext(ctx,s) {
    return ctx.chat.slice(-s.contextMessages).filter(m => m.is_user && !m.is_system)
        .map(m => String(m.mes || '')).join('\n');
}
export function progressKey(ctx, s) { return storyPromptKey(JSON.stringify([narrative(ctx,s),playerContext(ctx,s)])); }

const conditions = {
    71: '三年之约仍有效，双方已经在云岚宗碰面，决斗尚未结束。',
    72: '三年之约的比试已经结束，萧炎仍在云岚宗准备离去。',
    134: '地灵丹所需材料已全部备齐且仍可用，包括六阶水系魔核；取得方式不限。',
};
const plotNumber = title => Number(title?.match(/（故事线-(\d+)）$/)?.[1] || 0);
async function source(ctx, signal) {
    // Card text is optional enrichment. Story nodes and their prerequisites
    // always come from the bundled index, even when the author changes books.
    const card = ctx.characters?.[ctx.characterId]?.data;
    let entries = card?.character_book?.entries;
    if (!Object.keys(entries || {}).length && card?.extensions?.world && ctx.loadWorldInfo) {
        try { entries = (await ctx.loadWorldInfo(card.extensions.world))?.entries; }
        catch { /* Continue with the bundled material. */ }
    }
    signal?.throwIfAborted();
    return Object.values(entries || {}).filter(x => typeof x?.content === 'string')
        .map(x => ({ title: String(x.comment || x.name || ''), content: x.content }));
}
export async function doupoMaterials(ctx, s, signal) {
    const entries = await source(ctx, signal);
    const plots = new Map(entries.map(x => [plotNumber(x.title), x.content]));
    const { default: index } = await import('./collabs/doupo/index.js');
    const text = narrative(ctx, s);
    const ranks = index.filter(row => row.id <= 532).map(row => ({ row,
        score: row.keys.reduce((sum, key) => sum + (key.length > 1 && text.includes(key) ? Math.min(8,key.length) : 0), 0) }))
        .filter(x => x.score).sort((a,b) => b.score - a.score).slice(0,5);
    const ids = new Set(ranks.flatMap(({row}) => [row.id-1,row.id,row.id+1]));
    const nearby = index.filter(x => ids.has(x.id) && x.id <= 532).map(x => ({
        id: x.id, title: x.title, volume: x.vol, requires: conditions[x.id] || x.requires || x.prior,
        priorContext: x.prior, related: x.related, keywords: x.keys,
    }));
    const setting = entries.filter(x => /（(?:人物|地点|势力|体系|能力|物品)-/.test(x.title) &&
        text.includes(x.title.split('（')[0])).slice(0,6).map(x => ({title:x.title, source:x.content.slice(0,600)}));
    return { text, nearby, setting, player:playerContext(ctx,s), key:progressKey(ctx,s), plots };
}
export async function unlocked(material, send, check = fn => fn()) {
    if (!material.nearby.length) return [];
    const raw = await send([{role:'system',content:'核对候选的必要前置，只判断已发生的本局事实。逐项核实全部条件，在当前仍成立、节点尚未完成且适合现在发生时才放行。原著顺序和前情仅是参考，不强制按原著途径取得同等条件。提及、计划、猜测、否定、原著预告、过去持有但后来失去，都不算满足。证据不足则省略。只返回 {"allowed":[{"id":整数,"quotes":["本局正文的逐字证据"]}]}。可返回空数组。'},
        {role:'user',content:JSON.stringify({候选:material.nearby,本局正文:material.text,玩家近期发言仅用于排除不适用选项:material.player})}]);
    const parsed = check(() => {
        const result = parseStoryJSON(raw);
        if (!Array.isArray(result?.allowed)) throw new Error('斗破前置核对结果格式无效');
        return result;
    });
    return material.nearby.filter(node => parsed.allowed.some(r => r?.id === node.id && Array.isArray(r.quotes)
        && r.quotes.length && r.quotes.every(q => typeof q === 'string' && q.trim().length >= 4 && material.text.includes(q))));
}
