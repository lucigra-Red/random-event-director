import test from 'node:test';
import assert from 'node:assert/strict';
import { nativeHeaderReference, headerMessages, activeHeader, builtinHeaderReference, BUILTIN_HEADER_TEXT } from '../headers.js';
import { requestPool, completionPresets } from '../api.js';
import { Director, poolPrompt } from '../engine.js';

function fixture() {
    const presets = {
        日常: { temperature: .4, top_p_openai: .8, top_k_openai: 40, openai_max_tokens: 4096,
            freq_pen_openai: .2, min_p_openai: .05, custom_url: 'PRESET-URL', proxy_password: 'PRESET-SECRET',
            chat_completion_source: 'OTHER-PROVIDER', openai_model: 'OTHER-MODEL',
            prompts: [{ identifier: 'a', role: 'system', content: '{{char}} 与 {{user}}' },
                { identifier: 'b', role: 'user', content: '第二段' }, { identifier: 'off', content: '关闭' }, { identifier: 'history', marker: true }],
            prompt_order: [{ character_id: 100001, order: [{ identifier: 'b', enabled: true }, { identifier: 'off', enabled: false },
                { identifier: 'history', enabled: true }, { identifier: 'a', enabled: true }] }] },
        探索: { temperature: .9, openai_max_tokens: 8192, prompts: [{ role: 'system', content: '探索的方向' }] },
    };
    const ctx = { mainApi: 'openai', onlineStatus: 'connected', name2: '老板', name1: '玩家', characterId: 0,
        characters: [{ avatar: 'hotel.png' }], chatId: 'A', chatMetadata: {}, chat: [],
        getPresetManager: () => ({ getPresetList: () => ({ preset_names: Object.fromEntries(Object.keys(presets).map((name, i) => [name, i])) }),
            getCompletionPresetByName: name => presets[name] }) };
    return { presets, ctx };
}

test('native preset catalog lists all saved presets; references retain no prompt or connection copies', () => {
    const { ctx } = fixture();
    assert.deepEqual(new Set(completionPresets(ctx, 'openai')), new Set(['日常', '探索']));
    const reference = nativeHeaderReference('日常');
    assert.deepEqual(activeHeader(JSON.parse(JSON.stringify(reference))), reference);
    assert.deepEqual(reference.messages, []); assert.deepEqual(reference.generation, {});
    assert.ok(!JSON.stringify(reference).includes('PRESET-SECRET'));
});

test('builtin and disabled headers work without a native preset manager and preserve lightweight references', () => {
    const ctx = { getPresetManager() { throw new Error('native catalog unavailable'); } };
    assert.deepEqual(headerMessages(null, ctx), []);
    const reference = builtinHeaderReference();
    assert.deepEqual(activeHeader(JSON.parse(JSON.stringify(reference))), reference);
    assert.deepEqual(headerMessages(reference, ctx), [{ role: 'system', content: BUILTIN_HEADER_TEXT }]);
    assert.equal(activeHeader({ builtinHeader: 'unknown' }), null);
    assert.deepEqual(activeHeader({ ...reference, messages: [{ role: 'system', content: 'stale copied text' }] }), reference);
});

test('switching the three header modes replaces the extra prompt and keeps chat choices isolated', () => {
    const f = fixture(); let ctx = f.ctx;
    const d = new Director({ context: () => ctx, inject() {}, persist() {}, defer() {}, makeId: () => 'id' });
    assert.equal(d.state().headerPreset.builtinHeader, 'chuyue');
    d.applyHeader(builtinHeaderReference());
    assert.equal(poolPrompt(ctx, d.state(), 1)[0].content, BUILTIN_HEADER_TEXT);
    d.applyHeader(nativeHeaderReference('探索'));
    assert.equal(poolPrompt(ctx, d.state(), 1)[0].content, '探索的方向');
    assert.ok(!poolPrompt(ctx, d.state(), 1).some(m => m.content === BUILTIN_HEADER_TEXT));
    d.applyHeader(null);
    assert.ok(!poolPrompt(ctx, d.state(), 1).some(m => m.content === BUILTIN_HEADER_TEXT || m.content === '探索的方向'));
    d.applyHeader(builtinHeaderReference());
    const savedA = ctx; ctx = { ...ctx, chatId: 'B', chatMetadata: {} }; d.switchChat();
    assert.equal(d.state().headerPreset.builtinHeader, 'chuyue');
    ctx = savedA; d.switchChat(); assert.equal(d.state().headerPreset.builtinHeader, 'chuyue');
    d.dispose();
});

test('builtin mode leaves shared and independent API connections and sampling defaults intact', async () => {
    const { ctx } = fixture(); let sent, preset;
    ctx.getPresetManager = () => { throw new Error('must not load native preset'); };
    ctx.ChatCompletionService = { presetToGeneratePayload: async (p, _options, overrides) => { preset = p; return { ...overrides, model: 'MAIN-MODEL' }; },
        sendRequest: async payload => { sent = payload; return { content: 'ok' }; } };
    const settings = { useCurrentModel: true, headerPreset: builtinHeaderReference() }, messages = headerMessages(settings.headerPreset, ctx);
    await requestPool(ctx, messages, settings, new AbortController().signal);
    assert.deepEqual(preset, {}); assert.equal(sent.messages, messages); assert.equal(sent.model, 'MAIN-MODEL');
    assert.equal(sent.temperature, .8); assert.equal(sent.max_tokens, undefined);
    await requestPool(ctx, messages, settings, new AbortController().signal,
        { mode: 'independent', endpoint: 'https://test.invalid/v1', model: 'SECONDARY-MODEL', apiKey: 'LOCAL-TEST-KEY' });
    assert.equal(sent.model, 'SECONDARY-MODEL'); assert.equal(sent.custom_url, 'https://test.invalid/v1');
    assert.equal(sent.messages, messages); assert.equal(sent.temperature, .8); assert.equal(sent.max_tokens, undefined);
});
test('native header keeps every enabled block and role in preset order, then follows saved edits', () => {
    const { ctx, presets } = fixture(), reference = nativeHeaderReference('日常');
    assert.deepEqual(headerMessages(reference, ctx), [{ role: 'user', content: '第二段' }, { role: 'system', content: '老板 与 玩家' }]);
    const long = '长文本'.repeat(8000); presets.日常.prompts[0].content = long;
    assert.equal(headerMessages(reference, ctx)[1].content, long);
    delete presets.日常;
    assert.throws(() => headerMessages(reference, ctx), /酒馆预设不存在/);
});
test('native header uses the character order and the host macro processor', () => {
    const { ctx, presets } = fixture();
    presets.日常.prompt_order.unshift({ character_id: 0, order: [{ identifier: 'a', enabled: true }] });
    ctx.substituteParams = value => `酒馆替换:${value}`;
    assert.deepEqual(headerMessages(nativeHeaderReference('日常'), ctx), [{ role: 'system', content: '酒馆替换:{{char}} 与 {{user}}' }]);
});
test('shared API uses header text without passing header generation settings to the host', async () => {
    const { ctx, presets } = fixture(); let supplied, sent;
    ctx.ChatCompletionService = { presetToGeneratePayload: async (preset, _options, overrides) => {
        supplied = preset; return { ...overrides, model: 'CURRENT-MODEL' };
    }, sendRequest: async payload => { sent = payload; return { content: 'ok' }; } };
    const settings = { useCurrentModel: true, headerPreset: nativeHeaderReference('日常') };
    await requestPool(ctx, [], settings, new AbortController().signal);
    assert.deepEqual(supplied, {});
    for (const key of ['custom_url', 'proxy_password', 'chat_completion_source', 'openai_model']) assert.equal(supplied[key], undefined);
    assert.equal(presets.日常.custom_url, 'PRESET-URL');
    assert.equal(sent.temperature, .8); assert.equal(sent.top_p, undefined); assert.equal(sent.max_tokens, undefined);
    assert.equal(sent.model, 'CURRENT-MODEL');
    presets.日常.openai_max_tokens = 6000;
    await requestPool(ctx, [], settings, new AbortController().signal);
    assert.equal(sent.max_tokens, undefined);
});
test('independent API ignores native sampling aliases and keeps its own connection credentials', async () => {
    const { ctx } = fixture(); let sent;
    ctx.ChatCompletionService = { sendRequest: async payload => { sent = payload; return { content: 'ok' }; } };
    await requestPool(ctx, [], { headerPreset: nativeHeaderReference('日常') }, new AbortController().signal,
        { mode: 'independent', endpoint: 'https://test.invalid/v1', apiKey: 'LOCAL-TEST-KEY', model: 'SECONDARY-MODEL' });
    assert.equal(sent.top_p, undefined); assert.equal(sent.top_k, undefined); assert.equal(sent.max_tokens, undefined);
    assert.equal(sent.frequency_penalty, undefined); assert.equal(sent.min_p, undefined);
    assert.equal(sent.custom_url, 'https://test.invalid/v1'); assert.equal(sent.model, 'SECONDARY-MODEL');
    assert.equal(JSON.parse(sent.custom_include_headers).Authorization, 'Bearer LOCAL-TEST-KEY');
    assert.equal(sent.proxy_password, undefined);
});
test('changing the native reference clears stale candidates, and it affects only the current chat', () => {
    const f = fixture(); let ctx = f.ctx;
    const d = new Director({ context: () => ctx, request: async () => '', inject() {}, persist() {}, defer() {}, makeId: () => 'id' });
    d.applyHeader(nativeHeaderReference('日常'));
    d.state().eventPool = [{ id: 'old', title: '旧事件', content: '旧方向', weight: 10 }];
    d.applyHeader(nativeHeaderReference('探索'));
    assert.equal(d.state().eventPool.length, 0); assert.equal(poolPrompt(ctx, d.state(), 1)[0].content, '探索的方向');
    ctx = { ...ctx, chatId: 'B', chatMetadata: {} }; d.switchChat(); assert.equal(d.state().headerPreset.builtinHeader, 'chuyue');
});
