export const CONNECTION_KEY = 'random_event_director_connection_v1';
export function connectionConfig(raw = {}) {
    return { mode: 'independent', needsConfirmation: raw.mode === 'current' || raw.needsConfirmation === true, excludeSampling: raw.excludeSampling === true, nonStreaming: raw.nonStreaming === true,
        isolatedEnvironment: raw.isolatedEnvironment === true,
        endpoint: String(raw.endpoint || '').trim().slice(0, 2000),
        apiKey: String(raw.apiKey || '').trim().slice(0, 4000),
        model: String(raw.model || '').trim().slice(0, 200) };
}
export function apiBase(raw) {
    let url;
    try { url = new URL(raw); } catch { throw new Error('请填写完整的副 AI API 地址，例如 https://example.com/v1'); }
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
        throw new Error('API 地址须为 HTTP/HTTPS 地址；密钥请填写在密钥框中');
    }
    url.pathname = url.pathname.replace(/\/chat\/completions\/?$/, '').replace(/\/+$/, '');
    return url.toString().replace(/\/+$/, '');
}
export function missingConnectionField(config = {}) {
    try { apiBase(config.endpoint); } catch { return 'endpoint'; }
    if (!config.model?.trim()) return 'model';
    return config.needsConfirmation ? 'save' : null;
}
export function validateConnection(config) {
    apiBase(config.endpoint);
    if (config.needsConfirmation) throw new Error('请在设置中确认独立 API 地址和模型，然后保存副 AI 配置');
    if (!config.model) throw new Error('请填写副 AI 模型 ID，或先拉取并选择模型');
    if (/[\r\n]/.test(config.apiKey)) throw new Error('API 密钥不能包含换行');
}
export class ConnectionSettings {
    constructor({ storage, persist = () => {} }) { Object.assign(this, { storage, persist }); }
    read() { return connectionConfig(this.storage()?.[CONNECTION_KEY]); }
    save(raw) {
        const target = this.storage();
        if (!target) throw new Error('酒馆扩展设置不可用');
        const config = connectionConfig({ ...raw, mode: 'independent', needsConfirmation: false });
        validateConnection(config);
        target[CONNECTION_KEY] = config; this.persist(); return { ...config };
    }
}
