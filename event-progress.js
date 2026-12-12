import { completedStory } from './story-worldbook.js';

export function activeTrack(s) {
    return s?.storyEpisode || s?.majorEvent || (s?.progression?.awaitingNext ? null : s?.progression);
}

export function prepareTrack(s, ctx, track, turns = 0) {
    track.turns = turns;
    track.baseTurns = turns;
    track.startFloor = ctx.chat.length;
    track.nextFloor = ctx.chat.length;
    track.floors = [];
    track.ending = s.endingMode;
}

export function endingPrompt(track) {
    if (!track || track.stageIndex === 0) return '';
    const due = track.turns + 1 >= track.duration;
    const progress = `已展开 ${track.turns} 回合，本轮为第 ${track.turns + 1} 回合，预计 ${track.duration} 回合。`;
    if (track.ending !== 'smart') return progress + (due
        ? '\n【当前事件进入收尾阶段】请在本次回复中自然结束当前事件，交代核心矛盾的结果或阶段性影响。可保留余波，不再增加需要后续解决的新矛盾，不替玩家决定行动。'
        : '\n依据实际正文自然推进，保留玩家的选择。');
    return progress + (due ? '\n【当前事件收尾提醒】本轮已达到或超过预计长度，请优先考虑自然收尾。避免为延长剧情增加新的阻碍或支线；若重要内容尚未展开或玩家仍在积极参与，可以继续。' : '')
        + '\n在本次回复的第一行单独输出一个 HTML 注释。若准备在本次回复中结束当前事件（目标达成、矛盾解决或玩家放弃），输出 <!-- chuyue_plot_complete:true --> 并自然收尾。否则输出 <!-- chuyue_plot_complete:false -->。第二行开始写正文，不替玩家决定行动。';
}

export function validFloor(m) {
    return m && !m.is_user && !m.is_system && m.gen_finished && String(m.mes || '').replace(/<!--[^]*?-->/g, '').trim();
}

export function recordFloor(track, id, message, key) {
    if (!Number.isInteger(id) || !validFloor(message) || id < track.nextFloor || track.floors.some(row => row.key === key)) return null;
    track.floors.push({ id, key });
    track.nextFloor = id + 1;
    track.turns = track.baseTurns + track.floors.length;
    const marker = track.ending === 'smart' ? completedStory(message.mes) : null;
    const finished = track.stageIndex === 0 || (track.ending === 'smart' ? marker === true : track.turns >= track.duration);
    return { marker, finished };
}
