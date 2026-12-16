import test from 'node:test';
import assert from 'node:assert/strict';
import { install } from '../index.js';
import { config } from '../engine.js';
import { mainPromptText } from '../main-prompt.js';
import { nativeHeaderReference } from '../headers.js';

const events = JSON.stringify({ events: Array.from({length:10}, (_,i) => ({ title: '新线索', content: '有人递来一封信。' + i })) });
function fixture() {
    const requests = [], nativeCalls = [], forwarded = [], handlers = new Map();
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async (url, init) => { forwarded.push({ url, body: JSON.parse(init.body) }); return new Response('{}'); };
    const draft = { value: '/未发送草稿', dispatchEvent() {} };
    let stops = 0, restores = 0, id = 0, hostController = new AbortController();
    const ctx = { chatId: 'A', characterId: 0, characters: [{ avatar: 'a.png', description: '角色资料' }], mainApi: 'openai',
        chatMetadata: {}, extensionSettings: {}, extensionPrompts: {}, chat: [{ is_user: true, mes: '近期聊天' }],
        saveSettingsDebounced() {}, saveMetadata() {}, setExtensionPrompt(key, value) { this.extensionPrompts[key] = { value }; },
        ChatCompletionService: { presetToGeneratePayload: async (_p, _o, overrides) => overrides,
            sendRequest: async payload => { requests.push(payload); return { content: events }; } },
        eventTypes: Object.fromEntries(['GENERATION_STARTED','GENERATION_ENDED','GENERATION_STOPPED','CHAT_CHANGED',
            'CHAT_COMPLETION_SETTINGS_READY','TEXT_COMPLETION_SETTINGS_READY','GENERATE_AFTER_DATA'].map(name => [name,name])),
        eventSource: { on(name, fn) { handlers.set(name, [...handlers.get(name) || [], fn]); },
            removeListener(name, fn) { handlers.set(name, (handlers.get(name) || []).filter(value => value !== fn)); },
            makeLast(name, fn) { this.removeListener(name, fn); this.on(name, fn); },
            async emit(name, ...args) { for (const fn of [...handlers.get(name) || []]) { try { await fn(...args); } catch { /* Native event bus also swallows listener errors. */ } } } },
        stopGeneration() { stops++; hostController.abort(); void this.eventSource.emit('GENERATION_STOPPED'); },
        activateSendButtons() { restores++; } };
    let world = '世界书：遗迹封印。记忆：已获得钥匙。';
    ctx.TextCompletionService = { presetToGeneratePayload: async (_p, _o, overrides) => overrides,
        sendRequest: async payload => { requests.push({ ...payload, messages: [{ content: payload.prompt }] }); return { content: events }; } };
    let gate = null, omit = false, background = false;
    ctx.generate = async (type, options, dryRun) => {
        nativeCalls.push({ type, options, dryRun, draft: draft.value });
        await ctx.eventSource.emit('GENERATION_STARTED', type, options, dryRun);
        if (!dryRun) {
            if (!options.signal) hostController = new AbortController();
            globalThis.randomEventDirectorInterceptor([], 1000, () => {}, type);
        }
        if (gate) await gate;
        if (background) {
            await ctx.eventSource.emit('CHAT_COMPLETION_SETTINGS_READY', { type: 'quiet', messages: [{ content: '后台召回资料' }] });
            await fetch('/api/backends/chat-completions/generate', { method: 'POST', body: JSON.stringify({ type: 'quiet', messages: [{ content: '后台召回资料' }] }) });
        }
        if (omit) return;
        const injection = ctx.extensionPrompts.random_event_director_one_turn?.value || '';
        const body = ctx.mainApi === 'openai' ? { type: 'normal', messages: [{ role: 'system', content: world },
            { role: 'user', content: ctx.chat.at(-1).mes }, { role: 'system', content: injection }], apiKey: 'PRIVATE-KEY' }
            : { prompt: world + '\n' + ctx.chat.at(-1).mes, apiKey: 'PRIVATE-KEY' };
        let nativeBody = body;
        if (ctx.mainApi === 'openai') {
            const assembled = { prompt: body.messages };
            await ctx.eventSource.emit('GENERATE_AFTER_DATA', assembled, dryRun);
            if (!dryRun && hostController.signal.aborted) throw new Error('Generation was aborted.');
            nativeBody = { ...body, messages: assembled.prompt.filter(Boolean) };
            if (!dryRun) await ctx.eventSource.emit('CHAT_COMPLETION_SETTINGS_READY', nativeBody);
        } else {
            await ctx.eventSource.emit('TEXT_COMPLETION_SETTINGS_READY', nativeBody);
            await ctx.eventSource.emit('GENERATE_AFTER_DATA', nativeBody, dryRun);
        }
        if (background) {
            const memory = { messages: [{ role: 'system', content: '记忆插件独立请求' }] };
            await ctx.eventSource.emit('CHAT_COMPLETION_SETTINGS_READY', memory);
            await fetch('/api/backends/chat-completions/generate', { method: 'POST', body: JSON.stringify(memory) });
        }
        if (dryRun) return; // Same boundary as Generate() in both supported hosts.
        // Luker copies the final settings before serializing them for fetch.
        await fetch(ctx.mainApi === 'openai' ? '/api/backends/chat-completions/generate' : '/api/backends/text-completions/generate', {
            method: 'POST', body: JSON.stringify(structuredClone(nativeBody)), signal: hostController.signal });
        await ctx.eventSource.emit('GENERATION_ENDED', 'normal');
    };
    const instance = install({ getContext: () => ctx }, { querySelector: selector => selector === '#send_textarea' ? draft : null,
        addEventListener() {}, removeEventListener() {} });
    const d = instance.director; d.makeId = () => `test-${++id}`; d.rng = () => 0; d.defer = () => {}; d.log = () => {};
    d.connection.save({ endpoint: 'https://test.invalid/v1', model: 'test-model', apiKey: 'test-key' });
    ctx.getPresetManager = () => ({ getCompletionPresetByName: () => ({ prompts: [{ identifier: 'p', content: 'style', role: 'system' }] }) });
    const s = d.state(); Object.assign(s, { headerPreset: nativeHeaderReference('demo'), enabled: true, triggerProbability: 100, useMainPromptContext: true });
    return { d, s, ctx, draft, requests, nativeCalls, forwarded, setWorld: value => { world = value; },
        setGate: value => { gate = value; }, omit: () => { omit = true; }, background: () => { background = true; },
        stats: () => ({ stops, restores }), dispose() { instance.dispose(); globalThis.fetch = originalFetch; } };
}

for (const timeout of [false, true]) test(timeout ? '组装满 60 秒单独报错，迟到的请求不外发' : '组装等待 10 秒显示提示，不占用副 AI 的 5 秒限时', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const f = fixture();
    let release;
    try {
        Object.assign(f.s, { unlimitedGenerationTime: false, timeoutSeconds: 5 });
        f.setGate(new Promise(resolve => { release = resolve; }));
        const pending = f.d.refill(true);
        await new Promise(resolve => setImmediate(resolve));
        const task = f.d.fill;
        t.mock.timers.tick(9999);
        assert.ok(!task.waitingPrompt);
        t.mock.timers.tick(1);
        assert.equal(task.waitingPrompt, true);
        t.mock.timers.tick(49999);
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(f.d.fill, task);
        assert.equal(f.requests.length, 0);
        if (timeout) {
            t.mock.timers.tick(1);
            assert.equal(await pending, false);
            assert.match(f.s.generationFailure.message, /60 秒.*尚未发送/);
            assert.match(f.s.generationFailure.advice, /记忆插件/);
            release();
            await new Promise(resolve => setImmediate(resolve));
            assert.equal(f.forwarded.length, 0);
            assert.equal(f.requests.length, 0);
        } else {
            release();
            assert.equal(await pending, true);
            assert.equal(f.requests.length, 1);
        }
        assert.equal(task.waitingPrompt, false);
        assert.equal(f.stats().stops, 0);
    } finally { release?.(); f.dispose(); }
});

test('默认关闭：原资料生成，不模拟发送', async () => {
    assert.equal(config().useMainPromptContext, false);
    const f = fixture(); try {
        f.s.useMainPromptContext = false;
        assert.equal(await f.d.refill(true), true); assert.equal(f.nativeCalls.length, 0);
        const input = JSON.parse(f.requests[0].messages.findLast(m => m.role === 'user').content);
        assert.equal(input.background, '角色资料'); assert.equal(input.main_ai_input, undefined);
    } finally { f.dispose(); }
});

test('首次生成主动读取当前提示词，保留草稿和事件，强制模式不注入模拟请求', async () => {
    const f = fixture(); try {
        f.s.injectionMode = 'force'; f.s.forceInjection = true;
        f.s.pendingEvent = { event: { id: 'pending', title: '待用', content: '待用事件' }, injection: '初月待用完整指令' };
        f.ctx.extensionPrompts.random_event_director_one_turn = { value: '初月待用完整指令' };
        const pending = structuredClone(f.s.pendingEvent), before = structuredClone(f.ctx.chat);
        assert.equal(await f.d.refill(true), true);
        assert.equal(f.nativeCalls.length, 1); assert.equal(f.nativeCalls[0].type, 'normal');
        assert.equal(f.nativeCalls[0].options.automatic_trigger, true); assert.equal(f.nativeCalls[0].dryRun, true);
        assert.equal(f.nativeCalls[0].draft, '/未发送草稿'); assert.equal(f.draft.value, '/未发送草稿');
        assert.deepEqual(f.ctx.chat, before); assert.deepEqual(f.s.pendingEvent, pending);
        assert.deepEqual(f.s.cycles, {}); assert.equal(f.d.busy, false); assert.equal(f.s.fixedRoundProgress, 0);
        assert.equal(f.forwarded.length, 0); assert.equal(f.stats().restores, 0);
        const input = JSON.parse(f.requests[0].messages.findLast(m => m.role === 'user').content);
        assert.ok(input.main_ai_input.includes('已获得钥匙')); assert.ok(!input.main_ai_input.includes('初月待用完整指令'));
        assert.ok(!JSON.stringify(f.requests).includes('PRIVATE')); assert.ok(!JSON.stringify(f.ctx.chatMetadata).includes('遗迹封印'));
        assert.ok(!JSON.stringify(f.d.diagnostics.entries).includes('遗迹封印'));
        assert.ok(f.d.diagnostics.entries.some(e => JSON.stringify(e).includes('提示词预览')));
        f.setWorld('新的世界书：城门关闭。最新记忆：钥匙已丢失。');
        assert.equal(await f.d.refill(true), true);
        const current = JSON.parse(f.requests[1].messages.findLast(m => m.role === 'user').content).main_ai_input;
        assert.ok(current.includes('钥匙已丢失')); assert.ok(!current.includes('已获得钥匙')); assert.equal(f.nativeCalls.length, 2);
        assert.equal(f.stats().stops, 0); assert.equal(f.forwarded.length, 0);
        f.ctx.stopGeneration();
        assert.equal(await f.d.refill(true), true);
        assert.equal(f.stats().stops, 1); assert.equal(f.forwarded.length, 0);
    } finally { f.dispose(); }
});

test('文本补全预览截取不依赖 type 字段，模拟请求不发送', async () => {
    const f = fixture(); try {
        f.ctx.mainApi = 'textgenerationwebui'; assert.equal(await f.d.refill(true), true);
        assert.equal(f.forwarded.length, 0); assert.ok(f.requests[0].messages.findLast(m => m.role === 'user').content.includes('main_ai_input')); assert.ok(f.requests[0].messages.findLast(m => m.role === 'user').content.includes('遗迹封印'));
        assert.equal(f.draft.value, '/未发送草稿');
    } finally { f.dispose(); }
});

test('无日期的黄昏剧情可连续重投，也可在停止主聊天后重投', async () => {
    const f = fixture(); try {
        f.s.storyMode = true;
        f.s.useMainPromptContext = false;
        f.s.storyIndex = { version: 3, storyMode:'structured', characterMode:'mixed', materials: [{i:0,c:4,title:'发送前加入的记忆',content:'卡内剧情已定位'}] };
        f.ctx.eventSource.on('CHAT_COMPLETION_SETTINGS_READY', payload => {
            // Final prompt processors can replace rows instead of mutating them.
            payload.messages = payload.messages.map(({ role, content }) => ({ role, content }));
            payload.messages.push({ role: 'system', content: '发送前加入的记忆' });
        });
        assert.equal(await f.d.rollNow(), true);
        const firstId = f.s.storyEpisode.id;
        assert.equal(await f.d.reroll(), true);
        assert.notEqual(f.s.storyEpisode.id, firstId);
        f.ctx.stopGeneration();
        assert.equal(await f.d.reroll(), true);
        assert.equal(f.nativeCalls.length, 3);
        assert.equal(f.stats().stops, 1);
        assert.equal(f.forwarded.length, 0);
        assert.ok(f.requests.every(payload => JSON.stringify(payload).includes('卡内剧情已定位')));
    } finally { f.dispose(); }
});

test('未截取或不支持预览时暂停，不复用旧资料，不自动重试', async () => {
    const f = fixture(); try {
        assert.equal(await f.d.refill(true), true); f.omit();
        assert.equal(await f.d.refill(true), false); assert.equal(f.s.refillStopped, true); assert.equal(f.requests.length, 1);
        assert.equal(await f.d.refill(), false); assert.equal(f.nativeCalls.length, 2);
        f.ctx.mainApi = 'unsupported'; assert.equal(await f.d.refill(true), false); assert.equal(f.nativeCalls.length, 2);
    } finally { f.dispose(); }
});

test('确认讨论方向也主动取当前提示词；普通聊天不会生成参考快照', async () => {
    const f = fixture(); try {
        f.s.discussion.guide = { id: 'guide', summary: '希望获得线索', pool: [] };
        assert.equal(await f.d.discussion.prepareGuide(), true); assert.equal(f.nativeCalls.length, 1);
        assert.ok(f.requests[0].messages.findLast(m => m.role === 'user').content.includes('希望获得线索'));
        assert.ok(f.requests[0].messages.some(m => m.content.includes('main_ai_input')));
    } finally { f.dispose(); }
});

test('取消卡住的预览后玩家可立即发送，迟到的预览不会发出任何请求', async () => {
    const f = fixture();
    let release;
    try {
        const draft = f.draft.value;
        f.setGate(new Promise(resolve => { release = resolve; }));
        const pending = f.d.regeneratePool();
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(f.nativeCalls[0].dryRun, true);
        assert.equal(f.draft.value, draft);
        f.d.cancelPreparation();
        assert.equal(await pending, false);
        f.setGate(null);
        f.setWorld('玩家正常请求');
        await f.ctx.generate('normal', {});
        assert.equal(f.forwarded.length, 1);
        assert.equal(f.forwarded[0].body.messages[0].content, '玩家正常请求');
        f.setWorld('过期预览');
        release();
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(f.forwarded.length, 1);
        assert.equal(f.requests.length, 0);
        assert.equal(f.stats().stops, 0);
    } finally { release?.(); f.dispose(); }
});

test('切换聊天取消读取，迟到的预览不发副 AI', async () => {
    const f = fixture(); let release; try {
        f.setGate(new Promise(resolve => { release = resolve; }));
        const task = f.d.refill(true); await new Promise(resolve => setImmediate(resolve));
        f.ctx.chatId = 'B'; f.ctx.chatMetadata = {}; f.d.switchChat();
        release(); assert.equal(await task, false); await new Promise(resolve => setImmediate(resolve));
        assert.equal(f.requests.length, 0); assert.equal(f.forwarded.length, 0); assert.equal(f.d.mainPromptSnapshot(), '');
        assert.equal(f.draft.value, '/未发送草稿');
    } finally { release?.(); f.dispose(); }
});

test('模拟期间后台 quiet 请求可继续，不抢走正文参考或消费事件', async () => {
    const f = fixture(); try {
        f.background(); assert.equal(await f.d.refill(true), true);
        assert.equal(f.forwarded.length, 2); assert.equal(f.forwarded[0].body.type, 'quiet');
        assert.equal(f.forwarded[1].body.messages[0].content, '记忆插件独立请求');
        const text = JSON.parse(f.requests[0].messages.findLast(m => m.role === 'user').content).main_ai_input;
        assert.ok(text.includes('遗迹封印')); assert.ok(!text.includes('后台召回资料')); assert.deepEqual(f.s.cycles, {});
    } finally { f.dispose(); }
});

test('文本提取排除自身指令和附件，完整保留长提示词', () => {
    const injection = '[Random Event]\n完整演出指令', state = { cycles: { a: { injection } }, pendingEvent: null, contextChars: 1000 };
    const payload = { messages: [{ role: 'system', content: '世界资料\n' + injection }, { role: 'assistant', content: '事件已经发生，这是正文事实。' },
        { role: 'user', content: [{ type: 'text', text: '新的行动' }, { type: 'image_url', image_url: { url: 'PRIVATE-IMAGE' } }] }] };
    const before = structuredClone(payload), text = mainPromptText(payload, state);
    assert.ok(!text.includes(injection)); assert.ok(text.includes('正文事实')); assert.ok(!text.includes('PRIVATE')); assert.deepEqual(payload, before);
    const prompt = 'WORLD-START' + 'a'.repeat(2000001) + 'LATEST-END';
    assert.ok(mainPromptText({ prompt }, state) === prompt);
});
