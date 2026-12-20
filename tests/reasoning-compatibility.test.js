import test from 'node:test';
import assert from 'node:assert/strict';
import { requestPool } from '../api.js';
import { builtinHeaderReference } from '../headers.js';

const valid = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'];
const signal = () => new AbortController().signal;
function upstream(payload) {
    const body = { ...payload, ...JSON.parse(payload.custom_include_body || '{}') };
    for (const key of JSON.parse(payload.custom_exclude_body || '[]')) delete body[key];
    if (body.reasoning_effort !== undefined && !valid.includes(body.reasoning_effort)) {
        throw new Error('reasoning_effort must be one of none, minimal, low, medium, high, xhigh, or max');
    }
    return body;
}

test('酒馆预设的 auto 不得覆盖酒馆已转换好的推理参数', async () => {
    const preset = { reasoning_effort: 'auto', openai_max_tokens: 3000 };
    let sent;
    const ctx = { mainApi: 'openai', onlineStatus: 'connected',
        getPresetManager: () => ({ getCompletionPresetByName: () => preset }),
        ChatCompletionService: {
            presetToGeneratePayload: async (p, _opts, overrides) => {
                assert.deepEqual(p, {});
                return { chat_completion_source: 'custom', reasoning_effort: undefined, ...overrides };
            },
            sendRequest: async payload => { sent = upstream(payload); return { content: 'ok' }; },
        } };
    assert.equal(await requestPool(ctx, [], { useCurrentModel: true, headerPreset: { nativePresetName: 'test' } }, signal()), 'ok');
    assert.equal(sent.reasoning_effort, undefined); assert.equal(sent.max_tokens, undefined);
    assert.equal(preset.reasoning_effort, 'auto');
});

test('独立 API 不继承头部预设的任何推理强度', async () => {
    let sent, effort;
    const ctx = { getPresetManager: () => ({ getCompletionPresetByName: () => ({ reasoning_effort: effort }) }),
        ChatCompletionService: { sendRequest: async payload => { sent = upstream(payload); return { content: 'ok' }; } } };
    const own = { mode: 'independent', endpoint: 'https://test.invalid/v1', model: 'test' };
    for (const raw of ['auto', 'min', '', 'invalid', ...valid]) {
        effort = raw;
        await requestPool(ctx, [], { headerPreset: { nativePresetName: 'test' } }, signal(), own);
        assert.equal(sent.reasoning_effort, undefined, raw);
    }
});

test('主连接返回的兼容接口推理强度经过归一化，有效值保留', async () => {
    let effort, sent;
    const ctx = { mainApi: 'openai', onlineStatus: 'connected', ChatCompletionService: {
        presetToGeneratePayload: async (_p, _o, overrides) => ({ chat_completion_source: 'custom', reasoning_effort: effort, ...overrides }),
        sendRequest: async payload => { sent = upstream(payload); return { content: 'ok' }; },
    } };
    for (const [raw, expected] of [['auto', undefined], ['min', 'minimal'], [0, undefined], ['invalid', undefined],
        ...valid.map(value => [value, value])]) {
        effort = raw;
        await requestPool(ctx, [], { useCurrentModel: true }, signal());
        assert.equal(sent.reasoning_effort, expected, String(raw));
    }
});

test('自定义 YAML 的推理参数同样受处理，不丢失其他请求字段和排除项', async () => {
    const originalHost = globalThis.SillyTavern;
    globalThis.SillyTavern = { libs: { yaml: { parse: raw => {
        if (raw === 'reasoning_effort: auto\nkeep: 42') return { reasoning_effort: 'auto', keep: 42 };
        if (raw === '- seed') return ['seed'];
        throw new Error('invalid YAML');
    } } } };
    let sent;
    const ctx = { mainApi: 'openai', onlineStatus: 'connected', ChatCompletionService: {
        presetToGeneratePayload: async (_p, _o, overrides) => ({ chat_completion_source: 'custom',
            custom_include_body: 'reasoning_effort: auto\nkeep: 42', custom_exclude_body: '- seed', ...overrides }),
        sendRequest: async payload => { sent = payload; return { content: 'ok' }; },
    } };
    try {
        await requestPool(ctx, [], { useCurrentModel: true }, signal());
        assert.deepEqual(JSON.parse(sent.custom_include_body), { keep: 42 });
        await requestPool(ctx, [], { useCurrentModel: true }, signal(), { mode: 'current', excludeSampling: true });
        const exclusions = JSON.parse(sent.custom_exclude_body);
        assert.ok(exclusions.includes('seed')); assert.ok(exclusions.includes('reasoning_effort'));
    } finally { globalThis.SillyTavern = originalHost; }
});

test('兼容模式拦住主设置和自定义请求体中的推理强度，保留其他字段', async () => {
    const inherited = { chat_completion_source: 'custom', reasoning_effort: 'auto',
        custom_include_body: '{"reasoning_effort":"high","keep":42}', custom_exclude_body: '["seed"]' };
    let sent;
    const ctx = { mainApi: 'openai', onlineStatus: 'connected', ChatCompletionService: {
        presetToGeneratePayload: async (_p, _o, overrides) => ({ ...inherited, ...overrides }),
        sendRequest: async payload => { sent = upstream(payload); return { content: 'ok' }; },
    } };
    await requestPool(ctx, [], { useCurrentModel: true, headerPreset: builtinHeaderReference() }, signal(), { mode: 'current', excludeSampling: true });
    assert.equal(sent.reasoning_effort, undefined); assert.equal(sent.keep, 42);
    assert.equal(inherited.reasoning_effort, 'auto'); assert.equal(inherited.custom_exclude_body, '["seed"]');
});

test('普通模式处理自定义请求体中的非法推理值，并保留其他供应商的转换结果', async () => {
    let sent, source = 'custom', extra = '{"reasoning_effort":"auto","keep":42}';
    const ctx = { mainApi: 'openai', onlineStatus: 'connected',
        getPresetManager: () => ({ getCompletionPresetByName: () => ({ reasoning_effort: 'min' }) }),
        ChatCompletionService: {
            presetToGeneratePayload: async (_p, _o, overrides) => ({ chat_completion_source: source,
                reasoning_effort: source === 'claude' ? 'min' : 'minimal', custom_include_body: extra, ...overrides }),
            sendRequest: async payload => { sent = payload; if (source === 'custom') upstream(payload); return { content: 'ok' }; },
        } };
    const settings = { useCurrentModel: true, headerPreset: { nativePresetName: 'test' } };
    await requestPool(ctx, [], settings, signal());
    assert.equal(JSON.parse(sent.custom_include_body).reasoning_effort, undefined);
    assert.equal(JSON.parse(sent.custom_include_body).keep, 42);
    source = 'claude'; extra = undefined;
    await requestPool(ctx, [], settings, signal());
    assert.equal(sent.reasoning_effort, 'min');
});
