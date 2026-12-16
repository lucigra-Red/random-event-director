import test from 'node:test';
import assert from 'node:assert/strict';
import { Director, config } from '../engine.js';
import { nativeHeaderReference } from '../headers.js';
import { installRequestTrace, observeResponse } from '../request-trace.js';
import { installTavernHelperTrace } from '../tavern-helper-trace.js';
import { install } from '../index.js';

function fixture({ mode = 'force', fetch = async () => new Response(JSON.stringify({ choices: [{ message: { content: '成功正文' } }] })) } = {}) {
    let n = 0, prompt = '';
    const ctx = { chatId: 'A', characterId: 0, characters: [{ avatar: 'a.png' }], chatMetadata: {},
        chat: [{ is_user: true, mes: '场景' }], extensionSettings: {} };
    const records = [];
    const d = new Director({ context: () => ctx, request: async () => '', inject: value => { prompt = value; },
        persist() {}, changed() {}, defer() {}, rng: () => 0, makeId: () => String(++n), log() {},
        diagnostics: { record: (...args) => records.push(args), begin: () => '1' } });
    const s = d.state(); Object.assign(s, config({ enabled: true, triggerProbability: 100, injectionMode: mode }));
    s.eventPool = [{ id: 'e', title: '风暴', content: '风暴忽然逼近。', weight: 10 }];
    const host = { fetch };
    const trace = installRequestTrace({ host, context: () => ctx, getEvent: () => d.forcedEvent(),
        onTransport: (...args) => d.transport(...args), record: (...args) => records.push(args) });
    const send = (type, signal) => host.fetch('/api/backends/chat-completions/generate', {
        method: 'POST', signal, body: JSON.stringify({ ...(type ? { type } : {}), messages: [{ role: 'user', content: '正文输入' }] }) });
    const start = () => { d.start('normal'); d.intercept('normal'); };
    const reply = () => { ctx.chat.push({ is_user: false, mes: '角色回复', gen_finished: 'done' }); d.receive(ctx.chat.length - 1, 'regenerate'); };
    return { d, s, ctx, host, trace, send, start, reply, records, get prompt() { return prompt; }, dispose() { trace.dispose(); d.dispose(); } };
}

test('旧配置迁移为强制，已迁移配置保留手动选择，隐藏骰子与回合上限可保存', () => {
    assert.equal(config({ forceInjection: true }).injectionMode, 'force');
    assert.equal(config({ injectionMode: 'force' }).forceInjection, true);
    assert.equal(config({ setupVersion: 1, injectionMode: 'system' }).forceInjection, false);
    assert.equal(config({ expiryTurns: 50 }).expiryTurns, 5);
    assert.equal(config({ expiryTurns: 1 }).expiryTurns, 3);
    assert.equal(config({ hideDice: true }).hideDice, true);
});

test('强制：每种生成类型和未知请求都含相同事件，无重复副本，不消耗事件', async () => {
    const sent = [], f = fixture({ fetch: async (_input, init) => { sent.push(JSON.parse(init.body)); return new Response('{}'); } });
    try {
        await f.d.rollNow(); f.start(); const event = f.s.pendingEvent.event;
        for (const type of ['normal', 'quiet', 'regenerate', 'swipe', 'continue', 'impersonate', undefined, 'custom']) await (await f.send(type)).json();
        assert.equal(sent.length, 8);
        for (const payload of sent) {
            assert.equal(payload.messages.filter(m => m.content.includes(event.content)).length, 1);
            assert.equal(payload.messages[0].role, 'system');
            assert.equal(payload.messages.at(-1).content, '正文输入');
        }
        assert.equal(f.s.pendingEvent.event, event); assert.equal(f.s.recentEvent, null);
    } finally { f.dispose(); }
});

test('强制：通知早于响应头和完整正文时不消费，完成后只消费一次并解除等待', async () => {
    let resolve, entered; const begun = new Promise(r => { entered = r; });
    const f = fixture({ fetch: () => new Promise(r => { resolve = r; entered(); }) });
    try {
        f.start(); const request = f.send('normal'); await begun;
        f.d.start('regenerate'); f.reply(); f.d.end();
        assert.ok(f.s.pendingEvent); assert.equal(f.s.recentEvent, null); assert.ok(f.prompt);
        resolve(new Response(JSON.stringify({ choices: [{ message: { content: '模型回复' } }] })));
        const response = await request; assert.ok(f.s.pendingEvent);
        await response.json(); await Promise.resolve();
        assert.equal(f.s.pendingEvent, null); assert.equal(f.s.recentEvent.id, 'e'); assert.equal(f.d.busy, false);
        f.d.receive(f.ctx.chat.length - 1, 'normal'); assert.equal(f.s.recentEvent.id, 'e');
    } finally { f.dispose(); }
});

test('强制：网络失败保留事件，重试新请求成功后才消费', async () => {
    let attempt = 0; const f = fixture({ fetch: async () => { if (++attempt === 1) throw new Error('网络错误'); return new Response('{"choices":[{"message":{"content":"正文"}}]}'); } });
    try {
        f.start(); await assert.rejects(f.send('normal')); f.reply(); f.d.end();
        assert.ok(f.s.pendingEvent); assert.equal(f.s.recentEvent, null); assert.equal(f.d.busy, false);
        f.start(); await (await f.send('normal')).json();
        assert.equal(f.d.run.transportSucceeded, true, JSON.stringify(f.records));
        f.reply(); f.d.end();
        assert.equal(f.s.pendingEvent, null); assert.equal(f.s.recentEvent.id, 'e');
    } finally { f.dispose(); }
});

test('强制：后台仍注入，跳过初月自己的副 AI，但其成功不能消费正文事件', async () => {
    const f = fixture();
    try {
        f.start(); const signal = new AbortController().signal; f.trace.markSecondary(signal);
        await (await f.send('quiet')).json(); await (await f.send(undefined, signal)).json();
        f.reply(); f.d.end(); assert.ok(f.s.pendingEvent); assert.equal(f.s.recentEvent, null);
        assert.ok(f.records.some(row => row[3]?.requestRole === 'secondary' && !row[3]?.eventPresent && !row[3]?.forceInjection));
    } finally { f.dispose(); }
});

test('强制：多个请求均注入，成功正文不会一直等待另一个挂起请求', async () => {
    let release, enter;
    const entered = new Promise(r => { enter = r; }); let count = 0;
    const f = fixture({ fetch: () => ++count === 1 ? new Promise(r => { release = r; enter(); })
        : Promise.resolve(new Response('{"choices":[{"message":{"content":"正文"}}]}')) });
    try {
        f.start(); const lingering = f.send('normal'); await entered;
        f.d.start('regenerate'); f.reply(); f.d.end();
        await (await f.send('regenerate')).json();
        assert.equal(f.s.pendingEvent, null); assert.equal(f.d.busy, false); assert.equal(f.s.recentEvent.id, 'e');
        release(new Response('{}')); await (await lingering).json(); assert.equal(f.s.recentEvent.id, 'e');
    } finally { f.dispose(); }
});

test('强制：停止或切换聊天后旧响应不能消费其他回合', async () => {
    const f = fixture();
    try {
        f.start(); const response = await f.send('normal'); const old = f.s;
        f.ctx.chatId = 'B'; f.ctx.chatMetadata = {}; f.ctx.chat = [{ is_user: true, mes: 'B' }]; f.d.switchChat();
        await response.json(); assert.ok(old.pendingEvent); assert.equal(f.d.state().recentEvent, null);
    } finally { f.dispose(); }
});

test('强制：HTTP 错误、JSON 错误对象和空正文不能消费', async () => {
    for (const [body, status] of [['{"error":"失败"}', 200], ['{}', 200], ['{"choices":[]}', 503]]) {
        const f = fixture({ fetch: async () => new Response(body, { status }) });
        try { f.start(); await (await f.send('normal')).json(); f.reply(); f.d.end(); assert.ok(f.s.pendingEvent); assert.equal(f.s.recentEvent, null); }
        finally { f.dispose(); }
    }
});

test('响应观察：SSE 管道原样传递，完整结束成功，错误和主动取消不成功', async () => {
    const bytes = new TextEncoder().encode('data: {"choices":[{"delta":{"content":"正文"}}]}\n\ndata: [DONE]\n\n');
    for (const pipeline of [false, true]) {
        const states = [], response = observeResponse(new Response(bytes), ok => states.push(ok));
        const transform = new TransformStream();
        const stream = pipeline ? (response.body.pipeThrough(transform), transform.readable) : response.body;
        const reader = stream.getReader(); const rows = [];
        while (true) { const row = await reader.read(); if (row.done) break; rows.push(...row.value); }
        assert.deepEqual(new Uint8Array(rows), bytes); assert.deepEqual(states, [true]);
    }
    const states = [], response = observeResponse(new Response(new ReadableStream({ start(c) { c.enqueue(bytes); } })), ok => states.push(ok));
    const reader = response.body.getReader(); await reader.read(); await reader.cancel(); assert.deepEqual(states, [false]);
    const errors = [], bad = observeResponse(new Response(new ReadableStream({ start(c) { c.error(new Error('失败')); } })), ok => errors.push(ok));
    const transform = new TransformStream(); bad.body.pipeThrough(transform);
    await assert.rejects(transform.readable.getReader().read()); await Promise.resolve(); assert.deepEqual(errors, [false]);
});

test('楼层通知：拦截前手动事件与拦截后事件均保留，不被正文插件的删除清空', async () => {
    const f = fixture();
    try {
        await f.d.rollNow(); const pending = f.s.pendingEvent;
        f.d.invalidate('delete', 1); f.d.invalidate('swipe', 1); assert.equal(f.s.pendingEvent, pending);
        f.start(); const injection = f.prompt;
        f.d.invalidate('delete', 1); assert.ok(f.s.pendingEvent); assert.equal(f.prompt, injection);
    } finally { f.dispose(); }
});

test('池生命周期：库存充足也按 3–5 回合整池更新，待用事件保留，失败暂停仍有效', async () => {
    let batch = 0, id = 0;
    const ctx = { chatId: 'A', chatMetadata: {}, extensionSettings: {}, chat: [{ is_user: true, mes: '场景' }], characterId: 0 };
    const d = new Director({ context: () => ctx, inject() {}, persist() {}, changed() {}, defer() {}, log() {}, makeId: () => String(++id), rng: max => max - 1,
        request: async () => JSON.stringify({ events: Array.from({ length: 6 }, (_, i) => ({ title: '标题', content: `${++batch}-${i}` })) }) });
    ctx.getPresetManager = () => ({ getCompletionPresetByName: () => ({ prompts: [{ identifier: 'p', content: 'style', role: 'system' }] }) });
    const s = d.state(); s.enabled = true; s.headerPreset = nativeHeaderReference('demo');
    try {
        assert.equal(await d.refill(), true); assert.equal(s.poolRefreshTurns, 5);
        await d.rollNow(); const pending = s.pendingEvent, original = s.eventPool[0];
        for (let i = 0; i < 4; i++) ctx.chat.push({ is_user: false, mes: '一轮', gen_finished: 'done' });
        assert.equal(await d.refill(), false); assert.equal(s.eventPool[0], original);
        ctx.chat.push({ is_user: false, mes: '第五轮', gen_finished: 'done' }); assert.equal(await d.refill(), true);
        assert.equal(s.eventPool.length, 6); assert.ok(!s.eventPool.includes(original)); assert.equal(s.pendingEvent, pending);
        s.refillStopped = true; ctx.chat.push(...Array.from({ length: 10 }, () => ({ mes: '一轮', gen_finished: 'done' })));
        assert.equal(await d.refill(), false); assert.equal(s.pendingEvent, pending);
    } finally { d.dispose(); }
});

test('诊断：无关助手事件不刷日志，生成接口保留调用链', () => {
    const entries = [], helper = { eventEmit() { return 'same'; }, generate() { return Promise.resolve('same'); } };
    const host = { TavernHelper: helper }, trace = installTavernHelperTrace({ host, context: () => ({ eventTypes: {} }), record: (...args) => entries.push(args) });
    try { const before = entries.length; assert.equal(helper.eventEmit('mvu_variable_update'), 'same'); assert.equal(entries.length, before); helper.generate(); assert.ok(entries.some(row => row[0] === '酒馆助手脚本调用')); }
    finally { trace.dispose(); }
});

test('正式入口接线：未调用拦截器时传输层仍绑定事件，副请求不消费，正文成功才消费', async () => {
    const original = globalThis.fetch, sent = [], handlers = new Map();
    globalThis.fetch = async (_input, init) => { sent.push(JSON.parse(init.body)); return new Response('{"choices":[{"message":{"content":"正文"}}]}'); };
    const eventSource = { on(name, fn) { handlers.set(name, [...(handlers.get(name) || []), fn]); },
        removeListener(name, fn) { handlers.set(name, (handlers.get(name) || []).filter(value => value !== fn)); },
        emit(name, ...args) { for (const fn of handlers.get(name) || []) fn(...args); } };
    const ctx = { chatId: 'A', characterId: 0, characters: [{ avatar: 'a.png' }], chatMetadata: {}, chat: [{ is_user: true, mes: '场景' }],
        extensionSettings: {}, extensionPrompts: {}, eventSource,
        eventTypes: Object.fromEntries(['GENERATION_STARTED', 'MESSAGE_RECEIVED', 'GENERATION_ENDED'].map(name => [name, name])),
        setExtensionPrompt(key, value) { this.extensionPrompts[key] = { value }; }, saveSettingsDebounced() {}, saveMetadata() {}, mainApi: 'openai',
        ChatCompletionService: { presetToGeneratePayload: async (_preset, _options, payload) => payload,
            async sendRequest(payload, _extract, signal) { await (await globalThis.fetch('/api/backends/chat-completions/generate', { method: 'POST', signal, body: JSON.stringify(payload) })).json(); return { content: '副 AI 模拟结果' }; } } };
    const doc = { querySelector() { return null; }, addEventListener() {}, removeEventListener() {} };
    let instance;
    try {
        instance = install({ getContext: () => ctx }, doc); const d = instance.director; d.connection.save({ endpoint: 'https://test.invalid/v1', model: 'test', apiKey: 'test' }); d.rng = () => 0; d.defer = () => {};
        const s = d.state(); Object.assign(s, config({ enabled: true, triggerProbability: 100, injectionMode: 'force' }));
        s.headerPreset = nativeHeaderReference('demo');
        s.eventPool = [{ id: 'e', title: '风暴', content: '风暴逼近', weight: 10 }];
        eventSource.emit('GENERATION_STARTED', 'normal', {}, false);
        await d.request(ctx, [{ role: 'user', content: '副请求' }], s, new AbortController().signal);
        assert.ok(!d.run.cycleKey); assert.ok(!d.run.transportSucceeded); assert.ok(!s.pendingEvent);
        const response = await globalThis.fetch('/api/backends/chat-completions/generate', { method: 'POST', body: JSON.stringify({ messages: [{ role: 'user', content: '正文输入' }] }) });
        await response.json(); ctx.chat.push({ mes: '正文', gen_finished: 'done' });
        eventSource.emit('MESSAGE_RECEIVED', 1, 'normal'); eventSource.emit('GENERATION_ENDED');
        assert.equal(s.pendingEvent, null); assert.equal(s.recentEvent.id, 'e');
        assert.equal(sent.length, 2); assert.deepEqual(sent.map(p => p.messages.some(m => m.content.includes('风暴逼近'))), [false,true]);
        assert.ok(instance.diagnostics.entries.some(row => row.details.requestRole === 'secondary'));
    } finally { instance?.dispose(); globalThis.fetch = original; }
});
