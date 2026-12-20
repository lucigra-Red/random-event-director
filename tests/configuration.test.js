import test from 'node:test';
import assert from 'node:assert/strict';
import { apiBase, ConnectionSettings, CONNECTION_KEY } from '../connections.js';
import { HeaderLibrary, normalizeHeader, headerFromNative, normalizeGeneration } from '../headers.js';
import { requestPool } from '../api.js';
import { Director, poolPrompt, hiddenPrompt } from '../engine.js';
import { PresetLibrary, DEFAULT_PRESET } from '../presets.js';

const own = { mode: 'independent', endpoint: 'https://example.invalid/v1/chat/completions', apiKey: 'unit-test-only-key', model: 'secondary-model' };
const header = () => normalizeHeader({ name: '前置旅馆规则', messages: [{ role: 'system', content: '{{char}} 在旅馆；保留 {{user}} 的自主权。' }], generation: { temperature: 0.35, top_p: 0.8, max_tokens: 3000 } });
const native = () => ({ temperature: 0.4, top_p: 0.85, openai_max_tokens: 4096, custom_include_headers: 'PRIVATE', proxy_password: 'PRIVATE',
    prompts: [{ identifier: 'one', role: 'system', content: '第一段' }, { identifier: 'off', content: '关闭段' },
        { identifier: 'history', marker: true }, { identifier: 'two', role: 'user', content: '第二段' }],
    prompt_order: [{ character_id: 100001, order: [{ identifier: 'two', enabled: true }, { identifier: 'off', enabled: false },
        { identifier: 'history', enabled: true }, { identifier: 'one', enabled: true }] }] });

test('独立 API 地址支持基础地址和完整聊天补全地址，拒绝凭据与非 HTTP 协议', () => {
    assert.equal(apiBase(own.endpoint), 'https://example.invalid/v1');
    assert.equal(apiBase('http://localhost:1234/v1/'), 'http://localhost:1234/v1');
    for (const address of ['not-url', 'file:///tmp/api', 'https://name:pass@example.invalid/v1', 'https://example.invalid/v1?key=x']) assert.throws(() => apiBase(address));
});
test('连接配置全局保存，密钥不进入导演或头部预设导出', () => {
    const storage = {}; let writes = 0;
    const c = new ConnectionSettings({ storage: () => storage, persist: () => writes++ });
    c.save(own); assert.equal(c.read().model, own.model); assert.equal(writes, 1); assert.equal(storage[CONNECTION_KEY].apiKey, own.apiKey);
    const library = new PresetLibrary({ storage: () => storage, makeId: () => 'director' });
    assert.ok(!library.exportJSON(DEFAULT_PRESET).includes(own.apiKey));
    const heads = new HeaderLibrary({ storage: () => storage, makeId: () => 'header' });
    assert.ok(!heads.exportJSON({ ...header(), apiKey: own.apiKey }).includes(own.apiKey));
    assert.throws(() => c.save({ ...own, apiKey: 'a\nb' }));
});
test('独立副 AI 不依赖主 API 连通，使用自己的 URL、模型和密钥，不继承头部参数', async () => {
    let captured, passed;
    const ctx = { onlineStatus: 'no_connection', mainApi: 'kobold', chatCompletionSettings: { model: 'MAIN', custom_url: 'MAIN-URL' },
        ChatCompletionService: { sendRequest: async (payload, extract, signal) => { captured = payload; passed = signal; assert.equal(extract, true); return { content: 'EVENTS' }; } } };
    const signal = new AbortController().signal;
    assert.equal(await requestPool(ctx, [], { headerPreset: header() }, signal, own), 'EVENTS');
    assert.equal(captured.custom_url, 'https://example.invalid/v1'); assert.equal(captured.model, own.model);
    assert.equal(JSON.parse(captured.custom_include_headers).Authorization, `Bearer ${own.apiKey}`);
    assert.equal(captured.temperature, 0.8); assert.equal(captured.max_tokens, undefined); assert.equal(passed, signal);
    assert.deepEqual(ctx.chatCompletionSettings, { model: 'MAIN', custom_url: 'MAIN-URL' });
    assert.equal(captured.proxy_password, undefined); assert.equal(captured.secret_id, undefined);
});
test('空副 API 配置默认沿用主连接和模型，主连接忽略副地址及密钥', async () => {
    const storage = {}, connection = new ConnectionSettings({ storage: () => storage });
    let captured;
    const ctx = { mainApi: 'openai', onlineStatus: 'connected', ChatCompletionService: {
        presetToGeneratePayload: async (_preset, _options, overrides) => ({ ...overrides, custom_url: 'MAIN-URL', model: 'MAIN-MODEL' }),
        sendRequest: async payload => { captured = payload; return { content: 'MAIN_OK' }; },
    } };
    const settings = { useCurrentModel: true }, signal = new AbortController().signal;
    assert.equal(connection.read().mode, 'current');
    assert.equal(await requestPool(ctx, [], settings, signal, connection.read()), 'MAIN_OK');
    assert.equal(captured.custom_url, 'MAIN-URL'); assert.equal(captured.model, 'MAIN-MODEL');
    connection.save({ ...own, mode: 'current', endpoint: '' });
    assert.equal(await requestPool(ctx, [], settings, signal, connection.read()), 'MAIN_OK');
    assert.equal(captured.custom_url, 'MAIN-URL'); assert.equal(captured.custom_include_headers, undefined);
    connection.save({ mode: 'independent', endpoint: '', apiKey: '', model: '' });
    await assert.rejects(requestPool(ctx, [], settings, signal, connection.read()), /地址/);
});
test('无密钥接口明确覆盖 Authorization，不意外复用主聊天密钥', async () => {
    let captured;
    await requestPool({ ChatCompletionService: { sendRequest: async p => { captured = p; return { content: 'ok' }; } } }, [], {}, new AbortController().signal, { ...own, apiKey: '' });
    assert.equal(JSON.parse(captured.custom_include_headers).Authorization, '');
});
test('错误配置和已取消请求不发请求；接口错误文本隐藏用户密钥', async () => {
    let requests = 0;
    const ctx = { ChatCompletionService: { sendRequest: async () => { requests++; throw new Error(`invalid key ${own.apiKey}`); } } };
    await assert.rejects(requestPool(ctx, [], {}, new AbortController().signal, { ...own, endpoint: '' }), /地址/);
    await assert.rejects(requestPool(ctx, [], {}, new AbortController().signal, { ...own, model: '' }), /模型/);
    const stopped = new AbortController(); stopped.abort(); await assert.rejects(requestPool(ctx, [], {}, stopped.signal, own));
    assert.equal(requests, 0);
    await assert.rejects(requestPool(ctx, [], {}, new AbortController().signal, own), e => !e.message.includes(own.apiKey) && e.message.includes('[已隐藏]'));
});
test('酒馆头部导入按启用顺序保留文本与角色，参数一起导入，剔除连接凭据', () => {
    const source = native(), p = headerFromNative(source, '本地酒馆预设');
    assert.deepEqual(p.messages.map(m => m.content), ['第二段', '第一段']); assert.equal(p.messages[0].role, 'user');
    assert.deepEqual(p.generation, { temperature: 0.4, top_p: 0.85, max_tokens: 4096 });
    assert.ok(!JSON.stringify(p).includes('PRIVATE')); assert.equal(source.prompts.length, 4);
    assert.throws(() => headerFromNative({ prompts: [{ marker: true }] }));
    assert.throws(() => normalizeGeneration({ max_tokens: 1 })); assert.throws(() => normalizeGeneration({ temperature: 3 }));
});
test('自定义头部预设增删和 JSON 往返，导入只新增，同名编号', () => {
    const storage = {}; let id = 0; const lib = new HeaderLibrary({ storage: () => storage, makeId: () => `h-${++id}` });
    const p = lib.save(header()), copy = lib.importJSON(lib.exportJSON(p));
    assert.notEqual(p.id, copy.id); assert.equal(copy.name, `${p.name} (2)`); assert.deepEqual(copy.generation, p.generation);
    const before = JSON.stringify(storage); assert.throws(() => lib.importJSON('{"type":"random-event-director-header","version":2}'));
    assert.equal(JSON.stringify(storage), before); lib.remove(p.id); assert.equal(lib.list().length, 1);
});
function engine() {
    const storage = {}, connection = new ConnectionSettings({ storage: () => storage }); let resolve, prompt = '', id = 0;
    let ctx = { characterId: 0, characters: [{ avatar: 'hotel.png' }], chatId: 'A', chatMetadata: {}, name2: '老板', name1: '玩家', chat: [{ is_user: true, mes: '旅馆' }] };
    const d = new Director({ context: () => ctx, connection, inject: p => { prompt = p; }, persist: () => {}, log: () => {}, rng: () => 0,
        makeId: () => `id-${++id}`, defer: () => {}, request: () => new Promise(r => { resolve = r; }) });
    const s = d.state(); s.eventPool = [{ id: 'event', title: '门响', content: '有人敲门', type: 'daily', weight: 10 }];
    return { d, s, get ctx() { return ctx; }, set ctx(v) { ctx = v; }, get prompt() { return prompt; }, finish: () => resolve('{"events":[{"title":"新事件","content":"来信"}]}') };
}
test('头部先于事件生成提示词，名称占位符替换，主 AI 注入不混入头部', () => {
    const f = engine(); f.d.applyHeader(header()); const messages = poolPrompt(f.ctx, f.s, 6);
    assert.match(messages[0].content, /老板.*玩家/); assert.match(messages[1].content, /生成 6 个/);
    assert.ok(!hiddenPrompt(f.s.pendingEvent?.event || { content: '门响' }).includes('旅馆；'));
});
test('更换头部及参数取消旧副请求，保留手动待用事件和重生成模板', async () => {
    const f = engine(); f.s.enabled = true; await f.d.rollNow(); const prepared = f.s.pendingEvent.injection;
    const refill = f.d.refill(true); f.s.enabled = false; f.d.applyHeader(header()); f.finish();
    assert.equal(await refill, false); assert.equal(f.s.eventPool.length, 0); assert.equal(f.s.pendingEvent.injection, prepared);
    f.s.enabled = true; f.d.start('normal'); f.d.intercept('normal'); assert.equal(f.prompt, prepared);
    assert.throws(() => f.d.applyHeader(null)); f.d.end();
    f.s.enabled = false; f.d.applyHeader({ ...header(), generation: { temperature: 1.1 } }); assert.equal(f.s.headerPreset.generation.temperature, 1.1);
    f.ctx = { ...f.ctx, chatId: 'B', chatMetadata: {}, chat: [] }; f.d.switchChat(); assert.equal(f.d.state().headerPreset.builtinHeader, 'chuyue');
});
test('更换独立连接取消旧请求，密钥不会被保存到聊天 metadata', async () => {
    const f = engine(); f.s.eventPool = []; f.s.enabled = true;
    const refill = f.d.refill(); f.s.enabled = false; f.d.applyConnection(own); f.finish();
    assert.equal(await refill, false); assert.ok(!JSON.stringify(f.ctx.chatMetadata).includes(own.apiKey));
    f.d.start('normal'); assert.throws(() => f.d.applyConnection(own));
});
