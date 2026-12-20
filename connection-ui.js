import { missingConnectionField, connectionConfig } from './connections.js';
import { requestModels } from './api.js';

export function mountConnectionUI(host, director, doc) {
    host.innerHTML = `<details class="red-connection" open><summary>副 AI 连接</summary><div class="red-body">
      <p class="red-connection-guide" data-connection-role="guide" aria-live="polite"></p>
      <div data-connection-role="own" class="red-body">
        <label class="red-column">API 地址（必填）<input required class="text_pole" type="url" data-connection="endpoint" placeholder="https://example.com/v1" autocomplete="off"></label>
        <label class="red-column">API 密钥（按服务商要求）<input class="text_pole" type="password" data-connection="apiKey" placeholder="填写该地址对应的密钥；无需密钥时可留空" autocomplete="new-password" spellcheck="false"></label>
        <label class="red-column">模型 ID（必填）<input required class="text_pole" data-connection="model" placeholder="填写 API 提供方的模型 ID" autocomplete="off"></label>
        <div class="red-actions"><button type="button" class="menu_button" data-connection-action="models">拉取模型</button></div>
        <label class="red-column">选择模型<select class="text_pole" data-connection-role="models"><option value="">先拉取模型，或在上方手动填写</option></select></label>
        <p class="red-help">拉取使用上方填写的地址和密钥。选择模型后点击保存；无需先填写模型 ID。</p>
        <p class="red-help">支持 OpenAI 兼容接口。配置保存到酒馆扩展设置，密钥不随导演或头部预设导出。</p>
      </div><label class="checkbox_label"><input type="checkbox" data-connection="nonStreaming">使用非流式请求</label>
      <p class="red-help">默认流式接收并显示进度。接口不支持流式时可开启。</p>
      <label class="checkbox_label"><input type="checkbox" data-connection="isolatedEnvironment">启用初月独立环境（测试）</label>
      <p class="red-generation-note">初月因不明原因更新事件池失败时，可以试试这个选项。</p>
      <label class="checkbox_label"><input type="checkbox" data-connection="excludeSampling">排除温度与采样参数（兼容模式）</label>
      <p class="red-help">勾选后，副 AI 的事件生成和小窗讨论不发送 presence_penalty、frequency_penalty、top_p、top_k、temperature 及 reasoning_effort（推理强度），使用接口默认值。</p>
      <button type="button" class="menu_button" data-connection-action="save">保存副 AI 配置</button>
      <p data-connection-role="notice" aria-live="polite"></p></div></details>`;
    const root = host.querySelector('.red-connection'), fields = new Map(Array.from(root.querySelectorAll('[data-connection]'), el => [el.dataset.connection, el]));
    const field = key => fields.get(key);
    const preferences = ['nonStreaming','isolatedEnvironment','excludeSampling'].map(field);
    function savePreference(event) {
        const control = event.target, key = control.dataset.connection;
        const saved = director.connection.read();
        try {
            director.applyConnection({ ...saved, [key]: control.checked });
            control.closest('details').querySelector('[role="status"]').textContent = '';
        } catch (error) {
            control.checked = !!saved[key];
            control.closest('details').querySelector('[role="status"]').textContent = error.message;
        }
    }
    for (const control of preferences) control.addEventListener('change', savePreference);
    const modelList = root.querySelector('[data-connection-role="models"]'), modelButton = root.querySelector('[data-connection-action="models"]');
    const notice = root.querySelector('[data-connection-role="notice"]');
    let fingerprint = '', disposed = false, modelRequest = null, modelSource = '';
    const source = () => JSON.stringify([field('endpoint').value, field('apiKey').value, field('isolatedEnvironment').checked]);
    function invalidateModels() {
        modelRequest?.abort(); modelRequest = null; modelSource = '';
        modelList.replaceChildren(new Option('先拉取模型，或在上方手动填写', ''));
        modelButton.textContent = '拉取模型';
    }
    const draft = () => connectionConfig({
        endpoint: field('endpoint').value, model: field('model').value, apiKey: field('apiKey').value,
        excludeSampling: field('excludeSampling').checked, nonStreaming: field('nonStreaming').checked,
        isolatedEnvironment: field('isolatedEnvironment').checked,
    });
    const guide = root.querySelector('[data-connection-role="guide"]');
    function guideUser() {
        const missing = missingConnectionField(draft());
        guide.hidden = !missing && !missingConnectionField(director.connection?.read()) && JSON.stringify(draft()) === fingerprint;
        guide.textContent = missing === 'endpoint' ? '首次配置 · 先填写服务商提供的完整 API 地址。'
            : missing === 'model' ? '下一步 · 如需密钥请先填写，然后拉取模型或手动输入模型 ID。' : '最后一步 · 点击「保存副 AI 配置」即可开始使用。';
    }
    function refresh() {
        if (disposed) return;
        const config = director.connection?.read() || { endpoint: '', apiKey: '', model: '' };
        const serial = JSON.stringify(config);
        if (serial !== fingerprint) {
            const previous = source();
            const previousSaved = fingerprint && JSON.parse(fingerprint);
            for (const key of ['endpoint', 'apiKey', 'model']) {
                if (!previousSaved || config[key] !== previousSaved[key]) field(key).value = config[key];
            }
            field('excludeSampling').checked = config.excludeSampling === true;
            field('nonStreaming').checked = !!config.nonStreaming;
            field('isolatedEnvironment').checked = !!config.isolatedEnvironment;
            if (source() !== previous) invalidateModels();
            fingerprint = serial;
        }
        for (const control of root.querySelectorAll('input,select,button')) control.disabled = director.busy || !director.connection;
        for (const control of preferences) control.disabled = director.busy || !director.connection;
        guideUser();
        modelButton.disabled ||= !!modelRequest || missingConnectionField(draft()) === 'endpoint';
        modelList.disabled ||= modelList.options.length <= 1;
    }
    const save = () => {
        try {
            director.applyConnection(draft());
            refresh(); root.querySelector('[data-connection-role="notice"]').textContent = '副 AI 配置已保存。';
            root.dispatchEvent(new Event('red-connection-saved', {bubbles:true}));
        } catch (e) {
            const missing = missingConnectionField(draft()); if (missing) field(missing).focus();
            root.querySelector('[data-connection-role="notice"]').textContent = e.message;
        }
    };
    async function loadModels() {
        if (modelRequest || director.busy) return;
        invalidateModels();
        const controller = new AbortController(), captured = source();
        modelRequest = controller; modelButton.textContent = '正在拉取…'; notice.textContent = '正在拉取模型列表…'; refresh();
        try {
            const models = await requestModels(director.context(), draft(), controller.signal);
            if (disposed || controller.signal.aborted || source() !== captured) return;
            modelSource = captured;
            modelList.replaceChildren(new Option('请选择模型', ''), ...models.map(id => new Option(id, id)));
            modelList.value = models.includes(field('model').value) ? field('model').value : '';
            notice.textContent = `已拉取 ${models.length} 个模型。选择后请保存副 AI 配置。`;
        } catch (e) {
            if (!disposed && !controller.signal.aborted && source() === captured) notice.textContent = e.message;
        } finally {
            if (modelRequest === controller) { modelRequest = null; modelButton.textContent = '拉取模型'; refresh(); }
        }
    }
    const input = event => {
        if (['endpoint', 'apiKey', 'isolatedEnvironment'].includes(event.target.dataset.connection)) {
            invalidateModels(); notice.textContent = ''; refresh();
        } else if (event.target.dataset.connection === 'model') {
            modelList.value = field('model').value; guideUser();
        }
    };
    const change = event => {
        if (event.target === modelList && modelSource === source() && modelList.value) field('model').value = modelList.value;
        guideUser();
    };
    const click = event => {
        if (event.target.closest('[data-connection-action="save"]')) save();
        else if (event.target.closest('[data-connection-action="models"]')) void loadModels();
    };
    root.addEventListener('input', input); root.addEventListener('change', change); root.addEventListener('click', click); refresh();
    return { refresh, dispose() { disposed = true; invalidateModels(); root.removeEventListener('input', input); root.removeEventListener('change', change); root.removeEventListener('click', click); root.remove(); } };
}
