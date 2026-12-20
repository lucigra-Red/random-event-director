import test from 'node:test';
import assert from 'node:assert/strict';
import { ExtensionUpdater } from '../updates.js';

const reply = (data, status = 200) => new Response(JSON.stringify(data), { status });
function fixture(fetchFn, options = {}) {
    const calls = [];
    const updater = new ExtensionUpdater({
        context: () => ({ getRequestHeaders: () => ({ 'Content-Type': 'application/json', 'X-CSRF-Token': 'test' }) }),
        installation: async () => ({ extensionName: 'random-event-director', global: true }),
        fetchFn: async (...args) => { calls.push(args); return fetchFn(...args); }, ...options,
    });
    return { updater, calls };
}

test('更新当前安装范围内的初月，携带酒馆请求头，不强制覆盖', async () => {
    for (const global of [true, false]) {
        const f = fixture(async () => reply({ isUpToDate: false }), {
            installation: async () => ({ extensionName: 'renamed-director', global }),
        });
        assert.equal(await f.updater.update(), true);
        const [url, options] = f.calls[0];
        assert.equal(url, '/api/extensions/update'); assert.equal(options.method, 'POST');
        assert.equal(options.headers['X-CSRF-Token'], 'test');
        assert.deepEqual(JSON.parse(options.body), { extensionName: 'renamed-director', global, force: false });
        assert.equal(f.updater.state.done, true); assert.equal(f.updater.state.updating, false);
        assert.match(f.updater.state.message, /刷新页面/);
    }
});

test('重复点击只发一次更新请求，完成后不再重复更新', async () => {
    let release;
    const f = fixture(() => new Promise(resolve => { release = resolve; }));
    const first = f.updater.update(), second = f.updater.update();
    assert.equal(first, second); assert.equal(f.updater.state.updating, true);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(f.calls.length, 1); release(reply({ isUpToDate: false })); await first;
    assert.equal(await f.updater.update(), false); assert.equal(f.calls.length, 1);
});

test('权限不足、文件冲突和安装位置缺失保留失败提示，可以手动重试', async () => {
    for (const [status, hint] of [[403, /权限/], [409, /本地扩展文件有修改/], [404, /没有找到/]]) {
        let attempt = 0;
        const f = fixture(async () => ++attempt === 1 ? reply({}, status) : reply({ isUpToDate: true }));
        assert.equal(await f.updater.update(), false); assert.match(f.updater.state.message, hint);
        assert.equal(f.updater.state.done, false); assert.equal(f.updater.state.updating, false);
        assert.equal(f.calls.length, 1); assert.equal(await f.updater.update(), true);
        assert.match(f.updater.state.message, /已是最新/); assert.equal(f.calls.length, 2);
    }
});

test('网络错误与无效响应不会显示更新成功，也不会自动重试', async () => {
    for (const request of [async () => { throw new Error('network offline'); }, async () => reply({}), async () => reply('server error', 500)]) {
        const f = fixture(request);
        assert.equal(await f.updater.update(), false); assert.equal(f.calls.length, 1);
        assert.equal(f.updater.state.done, false); assert.equal(f.updater.state.updating, false);
        assert.ok(f.updater.state.message);
    }
});

test('旧酒馆或无法确认安装位置时不发更新请求，设置错误后可重试', async () => {
    const f = fixture(async () => reply({ isUpToDate: false }), { context: () => ({}) });
    assert.equal(await f.updater.update(), false); assert.equal(f.calls.length, 0);
    f.updater.context = () => ({ getRequestHeaders: () => ({}) });
    f.updater.installation = async () => { throw new Error('找不到安装位置'); };
    assert.equal(await f.updater.update(), false); assert.equal(f.calls.length, 0);
    f.updater.installation = async () => ({ extensionName: 'random-event-director', global: true });
    assert.equal(await f.updater.update(), true);
});

test('更新期间关闭界面不会对已卸载界面执行回调', async () => {
    let release, changes = 0;
    const f = fixture(() => new Promise(resolve => { release = resolve; }), { changed: () => changes++ });
    const task = f.updater.update(); await new Promise(resolve => setImmediate(resolve));
    f.updater.dispose(); release(reply({ isUpToDate: false })); await task;
    assert.equal(changes, 1); assert.equal(await f.updater.update(), false);
});
