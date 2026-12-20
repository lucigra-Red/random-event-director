import { cleanedNarrative, hasNarrativeContent } from './story-text.js';
import { completedStory } from './story-worldbook.js';

export function activeTrack(s) {
    return s?.storyEpisode || s?.majorEvent || (s?.progression?.awaitingNext ? null : s?.progression);
}

export function prepareTrack(s, ctx, track, turns = 0) {
    track.endToken = makeToken();
    track.turns = turns;
    track.baseTurns = turns;
    track.startFloor = ctx.chat.length;
    track.nextFloor = ctx.chat.length;
    track.floors = [];
    delete track.stoppedFloor;
    track.ending = s.endingMode;
}

function makeToken() {
    const number = crypto.getRandomValues(new Uint32Array(1))[0];
    return '※CY' + number.toString(36).toUpperCase().padStart(7, '0').slice(-5) + '※';
}

// Keep the result on the selected reply, never infer it from another swipe.
export function readEnding(track, message) {
    const token = track?.endToken;
    if (!token) return completedStory(message.mes);
    const swipe = message.swipe_info?.[message.swipe_id];
    const found = message.mes.includes(token);
    const saved = swipe ? swipe.extra?.chuyueEnd : message.extra?.chuyueEnd;
    if (!found && saved?.token === token && saved.stamp === replyStamp(message)) return true;
    if (found) {
        message.mes = message.mes.replaceAll(token, '');
        if (typeof message.swipes?.[message.swipe_id] === 'string')
            message.swipes[message.swipe_id] = message.swipes[message.swipe_id].replaceAll(token, '');
    }
    for (const row of [message, swipe]) {
        if (!row) continue;
        if (found) (row.extra ??= {}).chuyueEnd = { token, stamp: replyStamp(message) };
        else if (row.extra?.chuyueEnd) delete row.extra.chuyueEnd;
    }
    return found;
}

function replyStamp(message) {
    return [message.swipe_id ?? 0, message.gen_started ?? '', message.mes.length, message.mes.slice(-32)].join('|');
}

export function endingPrompt(track, remind = false) {
    if (!track || (track.stageIndex === 0 && !track.event?.danger)) return '';
    const due = track.turns + 1 >= track.duration;
    const token = track.endToken ??= makeToken();
    const end = `若事件将在本轮自然完成、被明确拒绝或失效，保持回复格式和开头结构，在正文开头或第一句话中尽早插入一次 ${token}，无需单独成行，不要留到末尾。仍需继续则不写标识。`;
    if (remind && !due) return '【当前事件收尾提醒】请优先考虑在本轮自然收尾，允许保留余波。若仍有必要，可以继续展开。\n' + end;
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
    const text = cleanedNarrative(message).replace(/※CY[A-Z0-9]{5}※|<!--[\s\S]*?-->|<\/?[\p{L}_][^<>]*>/gu, '');
    return Array.from(text.replace(/\s/gu, '')).length;
}

export function recordFloor(track, id, message, key, ended = false) {
    if (!Number.isInteger(id) || !validFloor(message, ended) || progressLength(message) < MIN_PROGRESS_LENGTH || id < track.nextFloor ||
        track.floors.some(row => row.id === id || row.key === key)) return null;
    track.floors.push({ id, key });
    track.nextFloor = id + 1;
    track.turns = track.baseTurns + track.floors.length;
    const marker = readEnding(track, message);
    const finished = (track.stageIndex === 0 && !track.event?.danger) || marker === true || (track.ending !== 'smart' && track.turns >= track.duration);
    return { marker, finished };
}
