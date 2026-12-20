import test from 'node:test';
import assert from 'node:assert/strict';
import { requestPool } from '../api.js';
import { builtinHeaderReference } from '../headers.js';
import { ConnectionSettings } from '../connections.js';
import { Director } from '../engine.js';
import { Discussion } from '../discussion.js';
const parameters = { presence_penalty: .2, frequency_penalty: .3, top_p: .9, top_k: 0, temperature: .8 };

test('沿用主连接时，即使使用初月头部也须在酒馆补齐参数后排除 Top K 等五项', async () => {
    const inherited = { ...parameters, model: 'test-model', chat_completion_source: 'custom', custom_url: 'https://test.invalid/v1',
        custom_include_body: JSON.stringify({ top_k: 0, temperature: .5, keep: 'other' }), custom_exclude_body: '["seed"]' };
    let sent;
    const ctx = { mainApi: 'openai', onlineStatus: 'connected', ChatCompletionService: {
        presetToGeneratePayload: async (_preset, _options, overrides) => ({ ...inherited, ...overrides }),
        sendRequest: async payload => {
            sent = JSON.parse(JSON.stringify(payload));
            const upstream = { ...sent, ...JSON.parse(sent.custom_include_body) };
            for (const key of JSON.parse(sent.custom_exclude_body)) delete upstream[key];
            if ('top_k' in upstream && upstream.top_k === 0) throw new Error('topK value of 0; supported range 1 to 64');
            for (const key of Object.keys(parameters)) assert.equal(key in upstream, false, key);
            assert.equal(upstream.keep, 'other'); return { content: 'ok' };
        },
    } };
    assert.equal(await requestPool(ctx, [], { headerPreset: builtinHeaderReference(), useCurrentModel: true },
        new AbortController().signal, { mode: 'current', excludeSampling: true }), 'ok');
    for (const key of Object.keys(parameters)) assert.equal(key in sent, false, key);
    assert.equal(inherited.top_k, 0); assert.equal(inherited.custom_exclude_body, '["seed"]');
});

test('独立副 API 排除预设采样参数，保留提示词、凭据、输出长度与其他参数', async () => {
    let sent;
    const settings = { headerPreset: { nativePresetName: 'test' } };
    const before = structuredClone(settings), messages = [{ role: 'system', content: '事件规则' }];
    const ctx = { getPresetManager: () => ({ getCompletionPresetByName: () => ({ ...parameters, max_tokens: 4096, min_p: .05, seed: 123 }) }),
        ChatCompletionService: { sendRequest: async payload => { sent = JSON.parse(JSON.stringify(payload)); return { content: 'ok' }; } } };
    const own = { mode: 'independent', endpoint: 'https://test.invalid/v1', model: 'test-model', apiKey: 'test-key', excludeSampling: true };
    await requestPool(ctx, messages, settings, new AbortController().signal, own);
    for (const key of Object.keys(parameters)) assert.equal(key in sent, false, key);
    assert.equal(sent.max_tokens, undefined); assert.equal(sent.min_p, undefined); assert.equal(sent.seed, undefined);
    assert.deepEqual(sent.messages, messages); assert.equal(sent.model, 'test-model');
    assert.equal(JSON.parse(sent.custom_include_headers).Authorization, 'Bearer test-key');
    assert.deepEqual(settings, before);
    await requestPool(ctx, messages, settings, new AbortController().signal, { ...own, excludeSampling: false });
    assert.equal(sent.temperature, .8);
    for (const key of Object.keys(parameters).filter(key => key !== 'temperature')) assert.equal(key in sent, false);
});
test('酒馆原生预设与 Text Completion 都在转换后过滤，保留其他预设字段且不改主配置', async () => {
    for (const mainApi of ['openai', 'textgenerationwebui']) {
        const preset = { ...parameters, top_k_openai: 0, openai_max_tokens: 4096, min_p: .1 }, original = structuredClone(preset);
        let sent;
        const service = { presetToGeneratePayload: async (_preset, _opts, overrides) => ({ ...parameters, min_p: .1, ...overrides }),
            sendRequest: async payload => { sent = JSON.parse(JSON.stringify(payload)); return { content: 'ok' }; } };
        const ctx = { mainApi, onlineStatus: 'connected', getPresetManager: () => ({ getCompletionPresetByName: () => preset }),
            ChatCompletionService: service, TextCompletionService: service };
        await requestPool(ctx, [{ role: 'user', content: '剧情' }], { useCurrentModel: true, headerPreset: { nativePresetName: 'test' } },
            new AbortController().signal, { mode: 'current', excludeSampling: true });
        for (const key of Object.keys(parameters)) assert.equal(key in sent, false, `${mainApi}: ${key}`);
        assert.equal(sent.max_tokens, undefined); assert.equal(sent.min_p, .1); assert.deepEqual(preset, original);
    }
});
test('旧版头部中的生成参数也不再进入请求，不影响已保存的数据', async () => {
    let sent; const ctx = { ChatCompletionService: { sendRequest: async payload => { sent = payload; return { content: 'ok' }; } } };
    const connection = { mode: 'independent', endpoint: 'https://test.invalid/v1', model: 'test', excludeSampling: true };
    const settings = { headerPreset: { generation: { temperature: 99, top_k: -5, max_tokens: 3000 } } };
    assert.equal(await requestPool(ctx, [], settings, new AbortController().signal, connection), 'ok');
    assert.equal(sent.max_tokens, undefined); assert.equal('top_k' in sent, false);
    await requestPool(ctx, [], settings, new AbortController().signal, { ...connection, excludeSampling: false });
    assert.equal(sent.temperature, .8); assert.equal(settings.headerPreset.generation.temperature, 99);
    settings.headerPreset.generation.max_tokens = -1;
    await requestPool(ctx, [], settings, new AbortController().signal, connection);
    assert.equal(sent.max_tokens, undefined); assert.equal(settings.headerPreset.generation.max_tokens, -1);
});
test('开关默认关闭、全局保存，切换连接模式与恢复时保留', () => {
    const storage = {}; let saves = 0;
    const settings = new ConnectionSettings({ storage: () => storage, persist: () => saves++ });
    assert.equal(settings.read().excludeSampling, false);
    settings.save({ mode: 'current', excludeSampling: true });
    const restored = new ConnectionSettings({ storage: () => storage });
    assert.equal(restored.read().excludeSampling, true);
    restored.save({ ...restored.read(), mode: 'independent' }); assert.equal(restored.read().excludeSampling, true);
    assert.equal(saves, 1);
});
test('同一兼容设置用于事件生成和小窗讨论，不修改主聊天', async () => {
    const storage = {}; const connection = new ConnectionSettings({ storage: () => storage });
    connection.save({ mode: 'independent', endpoint: 'https://test.invalid/v1', model: 'test', excludeSampling: true });
    const sent = []; const ctx = { chatId: 'A', characterId: 0, characters: [{ avatar: 'a.png' }], chatMetadata: {}, chat: [{ is_user: true, mes: '剧情' }],
        extensionSettings: storage, ChatCompletionService: { sendRequest: async payload => {
            sent.push(JSON.parse(JSON.stringify(payload)));
            return { content: payload.messages.some(m => m.content.includes('只输出 JSON：{"reply"'))
                ? '{"reply":"一个建议","summary":"方向"}'
                : '{"events":[{"title":"变化","content":"情境","weight":10}]}' };
        } } };
    const d = new Director({ context: () => ctx, connection, request: (current, messages, settings, signal) => requestPool(current, messages, settings, signal, connection.read()),
        inject() {}, persist() {}, defer() {}, makeId: () => 'test-id' });
    const chat = new Discussion(d); const before = structuredClone(ctx.chat);
    d.state().enabled = true; d.state().targetCount = 1;
    assert.equal(await d.refill(true), true); assert.equal(await chat.send('给个建议'), true);
    assert.equal(sent.length, 2);
    for (const payload of sent) for (const key of Object.keys(parameters)) assert.equal(key in payload, false);
    assert.deepEqual(ctx.chat, before); d.dispose();
});
