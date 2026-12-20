import { reading, requestReading, learnReading, cleanNarrativeText } from '../story-text.js';
import { currentStoryTime } from '../story-time.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { config, Director, poolPrompt, DEFAULT_SETTINGS_KEY } from '../engine.js';
import { Discussion } from '../discussion.js';
import { nativeHeaderReference } from '../headers.js';

const headerPreset = nativeHeaderReference('demo');
const getPresetManager = () => ({ getCompletionPresetByName: () => ({
    prompts: [{ identifier: 'p', role: 'system', content: 'style' }],
}) });
const state = options => ({ ...config({headerPreset, ...options}), eventPool: [], cycles: {} });
const story = (ctx, settings) => JSON.parse(poolPrompt({ ...ctx, getPresetManager }, settings, 1).at(-1).content).recent_story;

test('默认读隐藏楼层，保留顺序，跳过零楼和系统消息，不修改原聊天', () => {
    const ctx = { chat: [
        { name: '玩家', is_user: true, mes: '第一条' },
        { name: '角色', is_system: true, mes: '旧隐藏楼层' },
        { name: '角色', mes: '中间一条' },
        { name: '角色', is_system: true, mes: '隐藏线索' },
        { name: '玩家', is_user: true, mes: '最后一条' },
        { name: 'SillyTavern System', is_system: true, mes: '系统通知' },
        { is_system: true, mes: ' ' },
    ] };
    const original = structuredClone(ctx.chat);
    assert.deepEqual(story(ctx, state({ includeHiddenMessages: false })).map(row => row.text),
        ['旧隐藏楼层', '中间一条', '隐藏线索', '最后一条']);
    assert.deepEqual(ctx.chat, original);
});

test('按楼层数完整读取长消息和隐藏楼层，忽略旧配置的字符上限', () => {
    const ctx = { chat: [{ mes: '超出楼层范围' }, { mes: '普通楼层' }, { is_system: true, mes: '开头' + 'x'.repeat(30000) + '结尾' }] };
    const rows = story(ctx, { ...state({ contextMessages: 2, includeHiddenMessages: true }), contextChars: 1000 });
    assert.deepEqual(rows.map(row => row.text), ctx.chat.slice(-2).map(m => m.mes));
});

test('旧上下文设置不改变普通六层与黄昏十六层', () => {
    const storage = {};
    let ctx = { extensionSettings: storage, chat: [], chatMetadata: {}, characters: [{ avatar: 'a.png' }] };
    const d = new Director({ context: () => ctx, request: async () => '', inject() {}, persist() {}, defer() {}, makeId: () => 'id' });
    d.update({ includeHiddenMessages: true });
    assert.equal(storage[DEFAULT_SETTINGS_KEY].includeHiddenMessages, undefined);
    ctx = { ...ctx, characterId: 0, chatId: 'A', chatMetadata: {} };
    assert.equal(d.state().contextMessages, 6);
    d.update({ includeHiddenMessages: false });
    const first = ctx;
    ctx = { ...ctx, chatId: 'B', chatMetadata: {} };
    assert.equal(d.state().contextMessages, 6);
    ctx = { ...first, chatMetadata: JSON.parse(JSON.stringify(first.chatMetadata)) };
    assert.equal(d.state().contextMessages, 6);
    const chat = Array.from({ length: 20 }, (_, i) => ({mes: '第' + i + '层'}));
    assert.equal(story({chat}, state({storyMode: true})).length, 16);
    d.dispose();
});

test('事件生成和小窗讨论均读取隐藏楼层', async () => {
    const ctx = { chatId: 'A', characterId: 0, characters: [{ avatar: 'a.png' }], extensionSettings: {}, chatMetadata: {},
        getPresetManager, chat: [{ is_user: true, mes: '可见剧情' }, { is_system: true, mes: '隐藏线索测试' }] };
    const requests = [];
    const d = new Director({ context: () => ctx, request: async (_ctx, messages) => {
        requests.push(messages);
        return messages.some(m => m.content.includes('只输出 JSON：{"reply"'))
            ? '{"reply":"建议","summary":"方向"}' : '{"events":[{"title":"变化","content":"情境","weight":10}]}';
    }, inject() {}, persist() {}, defer() {}, makeId: () => 'id' });
    const discussion = new Discussion(d);
    d.state().enabled = true; d.state().targetCount = 1;
    d.state().headerPreset = headerPreset;
    for (const enabled of [false, true]) {
        d.state().includeHiddenMessages = enabled;
        assert.equal(await d.refill(true), true);
        assert.equal(await discussion.send('提供建议'), true);
        for (const messages of requests.splice(0)) assert.ok(messages.some(m => m.content.includes('隐藏线索测试')));
    }
    assert.equal(ctx.chat[1].is_system, true);
    d.dispose();
});

test('首次正文读取清理非正文，智能学习保留短正文并对未知格式回退', () => {
    const ctx = { chat: [{ mes: '零楼' },
        { mes: '<think a="1">外层<thinking>内层</thinking>尾部</think><story>嗯。</story><status>数值</status>' },
        { mes: '<reasoning>空回</reasoning>' },
    ] };
    const current = state({ smartExtract: true });
    const first = reading(ctx, current, true);
    assert.deepEqual(first.recent.map(row => row.text), ['<story>嗯。</story>']);
    const messages = [];
    requestReading(messages, first);
    learnReading(messages, { extraction: { mode: 'include', include: ['story'] } }, current);
    assert.deepEqual(reading(ctx, current).recent.map(row => row.text), ['嗯。']);
    ctx.chat[1].mes = '<think>未闭合<story_scene>她说：“好。”</story_scene><UpdateVariable>变量</UpdateVariable>';
    assert.deepEqual(reading(ctx, current).recent.map(row => row.text), ['<story_scene>她说：“好。”</story_scene>']);
    assert.equal(cleanNarrativeText('<details>折叠正文。</details>'), '<details>折叠正文。</details>');
    assert.equal(ctx.chat[2].mes, '<reasoning>空回</reasoning>');
});

test('黄昏时间跳过思考日期和未完成回复，允许回溯到状态栏日期', () => {
    const ctx = { chat: [
        { mes: '日期：2024-03-01' },
        { mes: '正文<status>当前时间：2025年6月1日 18:30</status>', gen_finished: true },
        { mes: '<think>日期：2040-01-01</think>新正文', gen_finished: true },
        { mes: '日期：2050-01-01', gen_finished: false },
    ] };
    assert.equal(currentStoryTime(ctx)?.text, '2025-06-01 18:30');
    assert.equal(currentStoryTime(ctx)?.floor, 1);
    ctx.chat.push({ mes: '新正文', gen_finished: true }, { mes: '另一段正文', gen_finished: true });
    assert.equal(currentStoryTime(ctx), null);
});
