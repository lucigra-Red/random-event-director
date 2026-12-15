import { DEFAULT_PRESET, MEDIUM_PRESET, PLOT_PRESET, STORY_PRESET } from './presets.js';

function play(key, directorPreset, contextMessages, targetCount, hint, overrides) {
    return { key, hint, directorPreset, settings: {
        directorPreset, contextMessages, targetCount, smartExtract: true,
        endingMode: 'smart', diceMode: 'pool', storyMode: false, progressionMode: false,
        fixedRoundEnabled: false, ...overrides,
    } };
}

export const plays = [
    play('calm', DEFAULT_PRESET, 6, 10, '每回合 30% 概率', { triggerProbability: 30, expiryTurns: 5 }),
    play('change', MEDIUM_PRESET, 8, 10, '每回合 50% 概率', { triggerProbability: 50, expiryTurns: 5 }),
    play('plot', PLOT_PRESET, 12, 6, '确认起点，连续推进', { progressionMode: true }),
    play('dusk', STORY_PRESET, 16, 5, '世界书剧情自动接续', { storyMode: true, storyManual: false }),
];

export function currentPlay(s) {
    return plays.find(p => Object.entries(p.settings).every(([key, value]) => key === 'directorPreset'
        ? Object.keys(value).every(k => s?.directorPreset?.[k] === value[k]) : s?.[key] === value))?.key;
}
