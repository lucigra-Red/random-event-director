import { durationGuide } from './major-events.js';
import { activePreset, DEFAULT_PRESET, MEDIUM_PRESET } from './presets.js';
import { finishTwilight } from './twilight-writing.js';
import { poolInspiration } from './inspiration.js';

// One decision per generated batch. Nothing is sampled when a candidate is drawn.
export function crisisRule(messages, state, rng, existing = [], avoid, count = state.targetCount) {
    if (avoid) messages.push({ role: 'user', content: [
        '【玩家本次剧情偏好】',
        '玩家主动放弃了以下事件：' + avoid.title + '｜' + (avoid.core || avoid.content),
        '本次请探索其他剧情方向，避免重新生成与该事件具有相同核心矛盾、发展目标或介入方式的候选。',
        '尊重正文中已经发生的事实，让故事自然转向新的发展方向。',
    ].join('\n') });
    const preset = activePreset(state.directorPreset);
    const chance = preset.id === DEFAULT_PRESET.id ? 0 : preset.id === MEDIUM_PRESET.id ? 50 : 75;
    const enabled = state.allowCrises !== false && chance > 0 && !state.majorEvent &&
        state.diceMode !== 'instant' && !existing.some(e => e.danger);
    const eligible = enabled && rng(100) < chance;
    const canon = enabled && state.storyMode && (state.doupoChoice === 'on' || state.storyIndex?.storyMode === 'structured');
    const rule = { eligible, canon };
    const ideas = poolInspiration(messages, state, preset.id, count, eligible);
    if (finishTwilight(messages, state, rule, ideas)) return rule;
    const rules = [
        ...(ideas ? [ideas] : []),
        durationGuide(state),
        '每项增加布尔字段 danger，默认 false。普通争吵、尴尬、可弥补的失败和一般阻力不算危机。',
        eligible ? '本池允许但不要求生成一项重大危机。完全安全或缺少前因时不要制造危机。'
            : '本池不要额外安排随机重大危机。',
    ];
    if (state.storyMode) {
        rules.push('黄昏剧情倾向约六成常规、两成有利、两成不利，随当前局势调整，不凑数。考虑突破困局的机遇、旧选择的反噬和迫近的威胁，危机计入不利项。保持原有剧情前置与时间顺序。');
        if (state.doupoChoice !== 'on' && (eligible || canon)) rules.push('危机要符合世界和题材。修行或冒险可以面临传承与地区存续的威胁，现代生活可以面临生计变故，感情可以面临长期信任或未来道路的重大选择，经营可以面临关键供应中断。仅按已有铺垫取用，不因题材硬造危机。');
        if (canon) rules.push('若原著危机在本局确已迫近且全部前置成立，仍可呈现，不能复活已化解的危机。仅此情况同时标 danger:true 和 canonDanger:true，可不受随机资格限制。');
    }
    if (eligible || canon) rules.push('仅在危险来源有明确依据、不介入可能造成严重且难以挽回的损失、仍有应对余地时才可标 danger:true。不确定时填 false。' +
        '全池至多一项且占用重大名额。危机的 severity 必须为 major，weight 固定为 20，优先于通常的重大权重规则。' +
        '勿在标题中标注分类或结局。');
    else rules.push('本池不生成重大危机，danger 全部为 false。');
    // Leave the final user message (scene data or confirmed direction) at the end.
    const position = messages.at(-1)?.role === 'user' ? messages.length - 1 : messages.length;
    messages.splice(position, 0, { role:'system', content:rules.join('\n') });
    return rule;
}

export function removeUnusedCrises(state) {
    const clean = pool => pool?.filter(e => !e.danger);
    state.eventPool = clean(state.eventPool);
    const saved = state.majorEvent?.previousPool;
    if (saved) {
        saved.events = clean(saved.events);
        saved.guided = clean(saved.guided);
    }
}

export function addPlotBrief(messages, guide) {
    if (!guide?.summary) return;
    messages.push({ role: 'user', content: [
        '【玩家确认的本次剧情构想】',
        guide.summary,
        '三个候选都围绕同一个核心构想，保留明确指定的人物、动机、情节和限制。只指定氛围时可以自由构思；情节已明确时，在切入方式、信息揭示顺序、人物表现和现场细节上变化。不要为多样性替换核心构想。',
        '先遵守正文事实和世界观硬性规则，再落实玩家的要求。导演风格、危机、绯慕与随机创意均须服从明确要求。构想是未来的可能，保留玩家选择权。',
    ].join('\n') });
}
