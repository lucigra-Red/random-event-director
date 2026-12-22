// The existing majorEvent slot also holds ordinary multi-turn scenes in 3.0.
const brief = (v, n = 160) => typeof v === 'string' ? v.trim().slice(0, n) : '';
export function sceneFields(row) {
    const fields = {};
    for (const key of ['summary', 'core', 'development', 'closing']) {
        const value = key === 'summary' ? brief(row[key]) : typeof row[key] === 'string' ? row[key].trim() : '';
        if (value) fields[key] = value;
    }
    if (row.character && typeof row.character === 'object') {
        const parts = ['name','identity','appearance','personality','motivation','meeting']
            .map(key => brief(row.character[key], 36)).filter(Boolean);
        if (parts.length) fields.castNote = parts.join('，');
    }
    const n = Math.round(Number(row.duration));
    if (row.severity === 'flash') return { ...fields, severity: 'flash', duration: 1 };
    if (Number.isSafeInteger(n) && n > 0) fields.duration = n;
    return { ...fields, severity: row.severity === 'major' ? 'major' : 'ordinary' };
}

export function episodeLength(s, event, fallback) {
    if (event.instant || event.severity === 'flash') return 1;
    const factor = s.storyLength === 'brief' ? .7 : s.storyLength === 'long' ? 1.5 : 1;
    return Math.max(1, Math.round((event.duration || fallback) * factor));
}

export function durationGuide(state) {
    const range = state.storyMode ? '常规剧情 6～12、重大剧情 12～20、重大危机 15～25'
        : state.progressionMode ? '命轨起始方向用一轮引入，后续每段 3～8，重大危机 8～15'
        : '瞬时 flash 固定 1、普通持续 2～5、重大事件 6～12、重大危机 8～15';
    return '每项填正整数 duration，按有效 AI 回复回合估计自然篇幅。参考：' + range +
        '。只对本池允许的类型估计。考虑行动与场景跨度、人物参与、信息揭示、玩家决策和余波。篇幅与重大程度分别判断，范围仅供参考，允许短而重或长而轻，不为凑数拖延。';
}

export function sceneDetail(e) {
    return e?.content || e?.summary || '';
}

export function majorInjection(track) {
    const e = track.event;
    if (!track.started) return ['「' + e.title + '」' + e.content, e.core].filter(Boolean).join('\n');
    const last = track.turns + 1 >= track.duration;
    return ['延续「' + e.title + '」，不重复开端，略过已解决或失效的内容。',
        e.core || (e.development ? '' : e.content), last ? e.closing : e.development].filter(Boolean).join('\n');
}

export function majorTurnEvent(major) {
    return { id: `${major.id}:ongoing`, title: major.event.title, content: major.event.content,
        type: major.event.type, weight: 10, severity: 'ordinary', majorContinuation: true, status: 'pending' };
}
