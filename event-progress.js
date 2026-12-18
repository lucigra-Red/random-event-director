import { cleanedNarrative, hasNarrativeContent } from './story-text.js';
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
    delete track.stoppedFloor;
    track.ending = s.endingMode;
}

export function endingPrompt(track) {
    if (!track || (track.stageIndex === 0 && !track.event?.danger)) return '';
    const due = track.turns + 1 >= track.duration;
    const end = '若本轮完成、被拒绝或已失效，回复第一行单独写 <!-- chuyue_plot_complete:true -->，否则直接写正文。';
    if (!due) return end;
    return (track.ending === 'smart'
        ? '【当前事件收尾提醒】已达到预计长度，优先考虑自然收尾；仍有必要时可继续。'
        : '【当前事件进入收尾阶段】本轮自然结束当前事件，允许保留余波，不替玩家决定行动。') + '\n' + end;
}

export function validFloor(m, ended = false) {
    return m && !m.is_user && !m.is_system && (m.gen_finished || ended) && hasNarrativeContent(m);
}

export const MIN_PROGRESS_LENGTH = 500;

export function progressLength(message) {
    if (!message || message.is_user || message.is_system) return 0;
    if (/^\s*<(?:!doctype html|html)\b/i.test(message.mes) &&
        (/<title>[^<]*(?:\b[45]\d\d\b|bad gateway|gateway timeout|service unavailable)/i.test(message.mes)
            || /cloudflare ray id/i.test(message.mes))) return 0;
    const text = cleanedNarrative(message).replace(/<!--[\s\S]*?-->|<\/?[\p{L}_][^<>]*>/gu, '');
    return Array.from(text.replace(/\s/gu, '')).length;
}

export function recordFloor(track, id, message, key, ended = false) {
    if (!Number.isInteger(id) || !validFloor(message, ended) || progressLength(message) < MIN_PROGRESS_LENGTH || id < track.nextFloor ||
        track.floors.some(row => row.id === id || row.key === key)) return null;
    track.floors.push({ id, key });
    track.nextFloor = id + 1;
    track.turns = track.baseTurns + track.floors.length;
    const marker = completedStory(message.mes);
    const finished = (track.stageIndex === 0 && !track.event?.danger) || marker === true || (track.ending !== 'smart' && track.turns >= track.duration);
    return { marker, finished };
}
