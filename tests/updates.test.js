import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { UpdateChecker, CURRENT_VERSION, UPDATE_SETTINGS_KEY, newerVersion } from '../updates.js';
const response = version => ({ ok: true, text: async () => JSON.stringify({ version }) });
const nextVersion = CURRENT_VERSION.replace(/\d+$/, patch => String(Number(patch) + 1));
function fixture(fetchFn, options = {}) {
    const storage = {}; let saves = 0, changes = 0;
    const ctx = { extensionSettings: storage, chat: [{ mes: '不应发送的聊天' }], apiKey: '不应发送的密钥', saveSettingsDebounced: () => saves++ };
    const checker = new UpdateChecker({ context: () => ctx, fetchFn, changed: () => changes++, ...options });
    return { checker, storage, get saves() { return saves; }, get changes() { return changes; } };
}

test('版本按数字比较，正确处理预发布版本并拒绝无效版本；安装版本与清单一致', async () => {
    assert.equal(CURRENT_VERSION, JSON.parse(await readFile(new URL('../manifest.json', import.meta.url), 'utf8')).version);
    for (const [a, b, expected] of [['0.1.10', '0.1.9', true], ['0.2.0', '0.1.99', true], ['0.1.9', '0.1.10', false],
        ['v1.0.0', '1.0.0', false], ['1.0.0-beta.2', '1.0.0-beta.1', true], ['1.0.0-beta', '1.0.0', false],
        ['1.0.0', '1.0.0-beta', true], ['1.0.0+build', '1.0.0', false], ['bad', '0.1.0', false]]) assert.equal(newerVersion(a, b), expected);
});
test('首开只检查一次，并发检查共用请求；只访问公开版本文件', async () => {
    let complete; const calls = [];
    const f = fixture((...args) => { calls.push(args); return new Promise(resolve => { complete = resolve; }); });
    const first = f.checker.check(); assert.equal(f.checker.check(), first);
    complete(response(nextVersion)); assert.equal(await first, true);
    assert.equal(f.checker.state.available, true); await f.checker.check(); assert.equal(calls.length, 1);
    assert.match(calls[0][0], /^https:\/\/raw\.githubusercontent\.com\/.+\/manifest\.json$/);
    assert.equal(calls[0][1].credentials, 'omit'); assert.equal(calls[0][1].referrerPolicy, 'no-referrer');
    assert.equal(calls[0][1].method, 'GET'); assert.equal(calls[0][1].body, undefined); assert.equal(calls[0][1].headers, undefined);
    assert.equal(f.saves, 0); f.checker.dispose();
});
test('关闭自动检查可持久化，未打开角色卡也能手动检查', async () => {
    let calls = 0; const f = fixture(async () => { calls++; return response(CURRENT_VERSION); });
    f.checker.setAuto(false); assert.equal(f.storage[UPDATE_SETTINGS_KEY].autoCheck, false); assert.equal(f.saves, 1);
    await f.checker.check(); assert.equal(calls, 0);
    await f.checker.check({ manual: true }); assert.equal(calls, 1); assert.equal(f.checker.state.available, false);
    assert.equal(f.checker.state.checked, true); f.checker.dispose();
});
test('主来源网络失败或版本无效时使用备用来源，不把错误页面当作新版', async () => {
    const calls = []; const f = fixture(async url => {
        calls.push(url); return calls.length === 1 ? { ok: true, text: async () => '<html>错误页面</html>' } : response(nextVersion);
    });
    await f.checker.check(); assert.equal(calls.length, 2); assert.match(calls[1], /^https:\/\/cdn\.jsdelivr\.net\//);
    assert.equal(f.checker.state.latest, nextVersion); assert.equal(f.checker.state.available, true); f.checker.dispose();
});
test('检查超时有限停止，自动失败安静处理；手动失败保留已知新版', async () => {
    let calls = 0; const f = fixture(() => { calls++; return new Promise(() => {}); }, { timeoutMs: 10 });
    assert.equal(await f.checker.check(), false); assert.equal(calls, 2); assert.equal(f.checker.state.checking, false);
    assert.equal(f.checker.state.manualError, false); await f.checker.check(); assert.equal(calls, 2);
    f.checker.fetchFn = async () => response(nextVersion); await f.checker.check({ manual: true });
    f.checker.fetchFn = async () => { throw new Error('offline'); };
    await f.checker.check({ manual: true }); assert.equal(f.checker.state.manualError, true);
    assert.equal(f.checker.state.available, true); assert.equal(f.checker.state.latest, nextVersion); f.checker.dispose();
});
test('检查中关闭自动检查或卸载可取消请求，不继续访问备用来源', async () => {
    for (const dispose of [false, true]) {
        let calls = 0, signal; const f = fixture((_url, options) => { calls++; signal = options.signal; return new Promise(() => {}); });
        const pending = f.checker.check();
        if (dispose) f.checker.dispose(); else f.checker.setAuto(false);
        const changes = f.changes; assert.equal(await pending, false); assert.equal(signal.aborted, true); assert.equal(calls, 1);
        if (dispose) assert.equal(f.changes, changes);
        else assert.equal(f.checker.state.checking, false);
        f.checker.dispose();
    }
});
