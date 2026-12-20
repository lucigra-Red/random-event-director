import test from 'node:test';
import assert from 'node:assert/strict';
import { requestModels } from '../api.js';

const ctx = { getRequestHeaders: () => ({ 'Content-Type': 'application/json', 'X-CSRF-Token': 'test-csrf' }) };
const own = { mode: 'independent', endpoint: 'https://models.invalid/v1/chat/completions', apiKey: 'test-model-key' };
test('模型列表：使用独立地址密钥，不需要模型 ID，去重并忽略异常数据', async () => {
    const result = await requestModels(ctx, own, undefined, async (url, options) => {
        assert.equal(url, '/api/backends/chat-completions/status');
        assert.equal(options.headers['X-CSRF-Token'], 'test-csrf');
        assert.deepEqual(JSON.parse(options.body), { chat_completion_source: 'custom', custom_url: 'https://models.invalid/v1',
            custom_include_headers: JSON.stringify({ Authorization: 'Bearer test-model-key' }) });
        return { ok: true, json: async () => ({ data: [{ id: 'z-model' }, { id: 'a-model' }, { id: 'z-model' }, { id: '' }, { id: '\nmalformed' }, { id: 'x'.repeat(201) }, {}, null] }) };
    });
    assert.deepEqual(result, ['a-model', 'z-model']);
});
test('模型列表：无密钥时显式覆盖酒馆原有 Authorization', async () => {
    await requestModels(ctx, { ...own, apiKey: '' }, undefined, async (_url, options) => {
        assert.equal(JSON.parse(JSON.parse(options.body).custom_include_headers).Authorization, '');
        return { ok: true, json: async () => ({ data: [{ id: 'local-model' }] }) };
    });
});
test('模型列表：接口失败不泄露密钥，空列表允许手动填写', async () => {
    for (const data of [{ error: true }, { models: [] }]) {
        await assert.rejects(requestModels(ctx, own, undefined, async () => ({ ok: true, json: async () => data })), /拉取模型失败/);
    }
    await assert.rejects(requestModels(ctx, own, undefined, async () => { throw new Error(own.apiKey); }), e => !e.message.includes(own.apiKey));
    await assert.rejects(requestModels(ctx, own, undefined, async () => ({ ok: true, json: async () => ({ data: [] }) })), /未返回可用模型/);
});
test('模型列表：拒绝错误配置，取消后不返回旧结果', async () => {
    const noFetch = () => { assert.fail('不得发起请求'); };
    await assert.rejects(requestModels(ctx, { ...own, mode: 'current' }, undefined, noFetch), /独立/);
    await assert.rejects(requestModels(ctx, { ...own, endpoint: '' }, undefined, noFetch), /完整/);
    await assert.rejects(requestModels(ctx, { ...own, apiKey: 'a\nb' }, undefined, noFetch), /换行/);
    const controller = new AbortController();
    await assert.rejects(requestModels(ctx, own, controller.signal, async () => {
        controller.abort(); return { ok: true, json: async () => ({ data: [{ id: 'old' }] }) };
    }), { name: 'AbortError' });
});
