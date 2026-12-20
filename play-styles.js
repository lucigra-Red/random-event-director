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
    play('change', MEDIUM_PRESET, 6, 10, '每回合 50% 概率', { triggerProbability: 50, expiryTurns: 5 }),
    play('plot', PLOT_PRESET, 6, 6, '确认起点，连续推进', { progressionMode: true }),
    play('dusk', STORY_PRESET, 16, 5, '世界书剧情自动接续', { storyMode: true, storyManual: false }),
];

export const NEW_CHAT_PLAY = Object.freeze({ ...plays.find(p => p.key === 'change').settings, visualPlay: 'change' });
export const playAdvice = {
    calm: '适合日常、恋爱、校园和慢节奏陪伴。用偶遇和小变化推动人物关系。',
    change: '默认推荐，适合大多数角色卡。喜欢意外、机遇和戏剧性转折，可以从这里开始。',
    plot: '适合冒险、悬疑和任务卡。选定一个起点，沿着同一条故事线连续推进。',
    dusk: '适合有内嵌世界书的各类角色卡。自动匹配五种创作方向，没有预设剧情也能用。首次需手动建立索引。',
};

export function currentPlay(s) {
    return plays.find(p => Object.entries(p.settings).every(([key, value]) => key === 'directorPreset'
        ? Object.keys(value).every(k => s?.directorPreset?.[k] === value[k]) : s?.[key] === value))?.key;
}
