import test from 'node:test';
import assert from 'node:assert/strict';
import { Diagnostics, inspectPrompt, errorCategory } from '../diagnostics.js';
import { install } from '../index.js';
import { parseEvents } from '../engine.js';
import { CONNECTION_KEY } from '../connections.js';

function fixture({ writeFails = false, hooks = true } = {}) {
    const handlers = new Map(), store = {};
    const ctx = { characterId: 0, characters: [{ avatar: 'private-avatar.png' }], chatId: 'private-chat-name', chatMetadata: {},
        chat: [{ is_user: true, mes: 'private user dialogue' }], mainApi: 'openai', extensionSettings: {}, extensionPrompts: store,
        setExtensionPrompt(key, value) { if (writeFails && value) throw new Error('private-key-123'); store[key] = { value }; }, saveMetadata() {},
        eventSource: { on(key, fn) { const list = handlers.get(key) || []; list.push(fn); handlers.set(key, list); },
            removeListener(key, fn) { handlers.set(key, (handlers.get(key) || []).filter(x => x !== fn)); } },
        eventTypes: Object.fromEntries(['GENERATION_STARTED','GENERATION_ENDED','GENERATION_STOPPED','MESSAGE_RECEIVED',
            ...(hooks ? ['GENERATE_AFTER_DATA','CHAT_COMPLETION_SETTINGS_READY'] : [])].map(key => [key, key])) };
    const instance = install({ getContext: () => ctx }, { querySelector: () => null });
    const { director: d, diagnostics: log } = instance;
    d.defer = () => {}; d.log = () => {};
    const s = d.state(); s.enabled = true; s.triggerProbability = 100;
    s.eventPool = parseEvents(JSON.stringify({ events: [{ title: 'private title', content: 'private event content', weight: 10 }] }), 1, () => 'test-event');
    const emit = (name, ...args) => handlers.get(name)?.forEach(fn => fn(...args));
    return { ctx, d, s, log, emit, dispose: instance.dispose, intercept: () => globalThis.randomEventDirectorInterceptor([], 1000, () => {}, 'normal') };
}
test('诊断：完整注入、组装、发送前检测、消费和清除；导出不包含私密文本', () => {
    const f = fixture();
    try {
        f.emit('GENERATION_STARTED', 'normal', {}, false); f.intercept();
        const prompt = f.ctx.extensionPrompts.random_event_director_one_turn.value;
        f.emit('GENERATE_AFTER_DATA', { prompt: [{ role: 'system', content: prompt }] }, false);
        f.emit('CHAT_COMPLETION_SETTINGS_READY', { messages: [{ role: 'system', content: prompt }], api_key: 'private-key-123' });
        f.ctx.chat.push({ is_user: false, mes: 'private reply', gen_finished: 'done' }); f.emit('MESSAGE_RECEIVED', 1, 'normal'); f.emit('GENERATION_ENDED');
        for (const stage of ['写入扩展提示词','主请求组装检测','Chat Completion 发送前检测','主 AI 回复完成','清除扩展提示词']) {
            assert.ok(f.log.entries.some(row => row.stage === stage && row.status === 'success'), stage);
        }
        const exported = f.log.export();
        for (const secret of ['private-key-123','private-chat-name','private-avatar.png','private event content','private user dialogue','private reply','private title']) assert.ok(!exported.includes(secret), secret);
        assert.equal(f.s.pendingEvent, null); assert.equal(f.ctx.extensionPrompts.random_event_director_one_turn.value, '');
    } finally { f.dispose(); }
});
test('诊断：已写入但组装时丢失，与注入回调没执行分开报告', () => {
    const f = fixture();
    try {
        f.emit('GENERATION_STARTED', 'normal', {}, false); f.intercept();
        f.emit('GENERATE_AFTER_DATA', { prompt: 'main prompt without injection' }, false);
        assert.ok(f.log.entries.some(row => row.stage === '主请求组装检测' && row.status === 'error'));
        f.emit('GENERATION_ENDED'); f.log.clear(false);
        f.emit('GENERATION_STARTED', 'normal', {}, false); f.emit('GENERATE_AFTER_DATA', { prompt: 'main' }, false); f.emit('GENERATION_ENDED');
        assert.ok(f.log.entries.some(row => row.stage === '注入回调' && row.status === 'warn' && row.message.includes('未收到')));
    } finally { f.dispose(); }
});
test('诊断：0% 正常跳过、预览不掷骰、空池与缺少请求事件', () => {
    const f = fixture({ hooks: false });
    try {
        f.emit('GENERATION_STARTED', 'normal', {}, true);
        assert.ok(f.log.entries.some(row => row.stage === '提示词预览' && row.status === 'skip'));
        f.s.triggerProbability = 0; f.emit('GENERATION_STARTED', 'normal', {}, false); f.intercept();
        assert.ok(f.log.entries.some(row => row.stage === '随机判定' && row.status === 'skip'));
        f.emit('GENERATION_ENDED');
        f.ctx.chat.push({ is_user: true, mes: 'new user turn' }); f.s.triggerProbability = 100; f.s.eventPool = [];
        f.emit('GENERATION_STARTED', 'normal', {}, false); f.intercept();
        assert.ok(f.log.entries.some(row => row.stage === '事件选择' && row.status === 'warn'));
        assert.ok(f.log.entries.some(row => row.stage === '宿主兼容性' && row.status === 'warn'));
    } finally { f.dispose(); }
});
test('诊断：接口抛错不阻塞宿主，格式错误不记录响应原文', async () => {
    const f = fixture({ writeFails: true });
    try {
        f.emit('GENERATION_STARTED', 'normal', {}, false); assert.doesNotThrow(f.intercept);
        assert.ok(f.log.entries.some(row => row.stage === '写入扩展提示词' && row.status === 'error'));
        assert.ok(!f.log.export().includes('private-key-123'));
        f.emit('GENERATION_ENDED'); f.d.request = async () => 'private response with private-key-123';
        assert.equal(await f.d.refill(true), false);
        assert.ok(f.log.entries.some(row => row.stage === '事件池生成' && row.status === 'error'));
        assert.ok(!f.log.export().includes('private response'));
    } finally { f.dispose(); }
});
test('诊断：请求失败、超时、中止、JSON 无效、空正文与事件重复分别报告', async () => {
    const f = fixture();
    try {
        const apiKey = 'test-private-api-key';
        f.ctx.extensionSettings[CONNECTION_KEY] = { endpoint: 'https://example.com/v1', model: 'mock-model', apiKey };
        const existing = f.s.eventPool[0];
        f.s.pendingEvent = { event: existing };
        const cases = [
            [new Error(`upstream status 429: ${apiKey}`), '副 AI 请求失败（HTTP 429）'],
            [new Error('Got response status 504'), '副 AI 请求超时（HTTP 504）'],
            [new Error('Generation was aborted.'), '副 AI 请求已中止'],
            [new SyntaxError('malformed HTTP body'), '副 AI 接口响应不是有效的 JSON'],
            ['{"events": [private model response', '副 AI 输出不是有效的 JSON'],
            ['{"result":[]}', '副 AI 返回缺少 events 数组'],
            ['{"events":[]}', '副 AI 返回的事件列表为空'],
            ['', '副 AI 未返回正文'],
            [JSON.stringify({ events: [existing] }), '副 AI 返回的事件全部与已有事件重复'],
        ];
        for (const [result, message] of cases) {
            f.log.clear(false);
            f.ctx.ChatCompletionService = { async sendRequest() {
                if (result instanceof Error) throw result;
                return { content: result };
            } };
            assert.equal(await f.d.refill(true), false);
            const failures = f.log.entries.filter(row => row.stage === '事件池生成' && row.status === 'error');
            assert.deepEqual(failures.map(row => row.message), [message]);
            assert.ok(f.s.generationFailure.message.startsWith(message));
            assert.ok(!f.s.generationFailure.message.includes(apiKey));
            for (const privateText of [apiKey, 'private model response', 'malformed HTTP body']) {
                assert.ok(!f.log.export().includes(privateText));
            }
        }
    } finally { f.dispose(); }
});
test('诊断：观察器异常不清除注入或改变消费，重复安装移除观察器', () => {
    const f = fixture();
    try {
        f.emit('GENERATION_STARTED', 'normal', {}, false); f.intercept();
        const before = f.ctx.extensionPrompts.random_event_director_one_turn.value;
        f.emit('GENERATE_AFTER_DATA', { get prompt() { throw new Error('unreadable prompt'); } }, false);
        assert.equal(f.ctx.extensionPrompts.random_event_director_one_turn.value, before);
        assert.ok(f.s.pendingEvent); assert.equal(f.d.run.injected, true);
        assert.ok(f.log.entries.some(row => row.stage === '主请求组装检测' && row.status === 'warn'));
    } finally { f.dispose(); }
    const count = f.log.entries.length;
    f.emit('GENERATE_AFTER_DATA', { prompt: 'unused' }, false); assert.equal(f.log.entries.length, count);
});
test('诊断：文本/多模态检测、部分模板与超长请求，日志有界且按聊天过滤', () => {
    assert.equal(inspectPrompt({ prompt: 'rule\n  event' }, 'rule event', 'event').found, true);
    const partial = inspectPrompt({ messages: [{ content: [{ type: 'image_url', image_url: { url: 'secret-url' } }, { type: 'text', text: 'event' }] }] }, 'rule event', 'event');
    assert.equal(partial.found, false); assert.equal(partial.eventFound, true);
    assert.equal(inspectPrompt({ prompt: 'x'.repeat(2000001) }, 'event', 'event').truncated, true);
    let ctx = { chatId: 'secret-A', characterId: 0, chatMetadata: {}, chat: [] };
    const log = new Diagnostics(() => ctx, { limit: 3 });
    log.record('测试', 'info', '第一条', { apiKey: 'secret-key', model: 'secret-model', count: 1 });
    ctx = { ...ctx, chatId: 'secret-B' }; log.record('测试', 'info', '第二条');
    assert.equal(log.list().length, 1); assert.equal(log.list(false).length, 2);
    log.enabled = false; log.record('测试', 'info', '不得记录'); assert.equal(log.entries.length, 2);
    log.enabled = true; log.record('测试', 'info', '第三条'); log.record('测试', 'info', '第四条'); assert.equal(log.entries.length, 3);
    assert.ok(!log.export(false).includes('secret-')); log.clear(); assert.equal(log.entries.length, 0);
    assert.ok(!errorCategory(new Error('API secret-key')).includes('secret-key'));
});
