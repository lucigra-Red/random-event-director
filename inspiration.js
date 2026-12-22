import { library } from './inspiration-library.js';
import { creativeDirection } from './story-index.js';

// Keep creative randomness independent of the dice and crisis rolls.
const recent = new Map();
const pending = new WeakMap();
const profiles = {
    default: ['ABF', '主动邀约 外界活动 生活职责', '', '让日常多一点新体验，给彼此留下一件以后还愿意做的事。'],
    medium: ['ACD', '', '', '让不同人物的打算碰到一起，给眼前的局势添一点变数。'],
    route: ['ACDE', '主动探索 生活职责', '', '沿当前目标找下一步，换个地方也要能接上这条线。'],
    plot: ['EDC', '', '迫近 潜伏 两难', '沿本章已成立的前因展开，给玩家介入后的变化留白，守住后续章节的秘密。'],
    world: ['CDE', '外界活动 世界运转', '社会 资源 迫近', '让势力和地方生活的变化从眼前可见的痕迹进入故事。'],
    mechanism: ['CFE', '生活职责 主动探索', '资源 迫近 两难', '从已经开放的玩法找机会，结果和奖惩留给原有规则。'],
    character: ['ABD', '主动邀约 生活职责', '关系 潜伏 社会', '让人物自己的愿望带出行动，给熟悉的人一次不同的相处机会。'],
    creative: ['FAC', '', '', '在世界规则允许的空白处打开新去处，保留已确立的人物经历。'],
    custom: ['', '', '', '沿用当前导演的语气与创作方向。'],
};

export function poolInspiration(messages, state, presetId, count, eligible, random = Math.random) {
    if (state.inspirationEnabled === false || state.diceMode === 'instant' || count < 2) return '';
    const mode = state.storyMode ? creativeDirection(state.storyIndex)
        : state.progressionMode || presetId === 'builtin-plot' ? 'route'
        : presetId === 'builtin-default' ? 'default' : presetId === 'builtin-medium' ? 'medium' : 'custom';
    const [focus, places, risks, voice] = profiles[mode];
    const [last, prior] = recent.get(state.owner) || [];
    const used = new Set(), categories = new Set(), themes = new Set();
    const pick = list => list[Math.floor(random() * list.length)];
    function draw(group, preference = '') {
        const candidates = library.filter(item => group.includes(item.id[0]) && !used.has(item.id));
        if (!candidates.length) return '';
        let options = candidates.filter(item => !last?.has(item.id) && !prior?.has(item.id));
        if (!options.length) options = candidates.filter(item => !last?.has(item.id));
        if (!options.length) options = candidates;
        const fresh = options.filter(item => item.theme ? !themes.has(item.theme) : !categories.has(item.id[0]));
        if (fresh.length) options = fresh;
        const preferred = options.filter(item => preference.includes(item.theme || item.id[0]));
        const chosen = pick(preferred.length && random() < .75 ? preferred : options);
        used.add(chosen.id);
        categories.add(chosen.id[0]);
        if (chosen.theme) themes.add(chosen.theme);
        return chosen.text;
    }

    // Leave room for unguided ideas, especially on a pre-written route.
    const plot = mode === 'plot';
    const basic = Math.max(1, Math.round(count * (plot ? .2 : .4)));
    const travel = plot || count < 3 ? 0 : Math.max(1, Math.round(count * .2));
    const slots = Array.from({length:count}, (_,i) => i+1);
    const lines = [];
    function suggest(text) {
        const number = pick(slots);
        slots.splice(slots.indexOf(number), 1);
        lines.push('候选 ' + number + '　' + text);
    }
    for (let i=0; i<basic; i++) suggest(draw('ABCDEF', focus));
    for (let i=0; i<travel; i++) suggest(draw('G', places));
    if (eligible && count >= 5) suggest('仅在已有征兆、损失严重且仍可介入时考虑：' + draw('H', risks));
    pending.set(messages, { owner:state.owner, used });
    return [
        voice + '以下灵感可改写或舍弃，未指定的候选自由发挥。让玩家在不同候选中能做的第一件事有所区别。',
        '优先遵从玩家构想、当前目标、时间线与阵容限制。旧事必须有据，灵感并非已发生的事实。外出只给理由与去处，去留由玩家决定。不要输出灵感说明。',
        ...lines,
    ].join('\n');
}

// Only prompts from accepted pools participate in rotation, never in story history.
export function rememberInspiration(messages) {
    const entry = pending.get(messages);
    if (!entry) return;
    pending.delete(messages);
    recent.set(entry.owner, [entry.used, recent.get(entry.owner)?.[0]]);
}
