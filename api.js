import { apiBase, connectionConfig, validateConnection } from './connections.js';
import { requireHeader } from './headers.js';
import { markSecondaryPayload, statusFor } from './request-isolation.js';
import { GenerationError } from './generation-errors.js';

const SAMPLING_KEYS = Object.freeze(['presence_penalty', 'frequency_penalty', 'top_p', 'top_k', 'temperature']);
const COMPATIBILITY_KEYS = [...SAMPLING_KEYS, 'reasoning_effort'];
const REASONING_EFFORTS = new Set(['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max']);
function readCustomConfig(raw) {
    if (typeof raw !== 'string' || !raw.trim()) return null;
    try { return JSON.parse(raw); }
    catch {
        const parser = globalThis.SillyTavern?.libs?.yaml;
        if (!parser?.parse) throw new Error('酒馆缺少 YAML 解析接口，请更新酒馆或将自定义请求参数改为 JSON。');
        // Invalid YAML is also ignored by the host backend.
        try { return parser.parse(raw); } catch { return null; }
    }
}
function normalizeReasoning(body) {
    const value = body.reasoning_effort === 'min' ? 'minimal' : body.reasoning_effort;
    if (REASONING_EFFORTS.has(value)) body.reasoning_effort = value;
    else delete body.reasoning_effort; // "auto" is a host setting, not an API value.
}
function omitSampling(payload, enabled) {
    // Filter after the host applies its current preset, without changing the host's shared settings.
    const result = { ...payload };
    if (enabled) for (const key of COMPATIBILITY_KEYS) delete result[key];
    else if (['custom', 'openai', 'azure_openai'].includes(result.chat_completion_source)) normalizeReasoning(result);
    if (result.chat_completion_source === 'custom') {
        // The server merges custom_include_body later. Its exclusion list must also remove these keys.
        if (enabled) {
            const parsed = readCustomConfig(result.custom_exclude_body);
            const existing = Array.isArray(parsed) ? parsed.filter(key => typeof key === 'string')
                : typeof parsed === 'string' ? [parsed] : parsed && typeof parsed === 'object' ? Object.keys(parsed) : [];
            result.custom_exclude_body = JSON.stringify([...new Set([...existing, ...COMPATIBILITY_KEYS])]);
        } else {
            const extra = readCustomConfig(result.custom_include_body);
            if (extra && typeof extra === 'object' && !Array.isArray(extra) && Object.hasOwn(extra, 'reasoning_effort')) {
                const normalized = { ...extra }; normalizeReasoning(normalized);
                if (normalized.reasoning_effort !== extra.reasoning_effort) result.custom_include_body = JSON.stringify(normalized);
            }
        }
    }
    return result;
}

// Each request owns its worker. Terminating it also stops the fetch and stream reader.
function isolatedRequest(ctx, action, payload, signal, onProgress, kind) {
    signal.throwIfAborted();
    return new Promise((resolve, reject) => {
        let worker;
        const finish = (error, result) => {
            signal.removeEventListener('abort', abort);
            worker?.terminate();
            if (error) reject(error);
            else resolve(result);
        };
        const abort = () => finish(signal.reason);
        const unavailable = () => finish(new GenerationError('unsupported-host',
            '初月独立环境不可用，请关闭「启用初月独立环境」并保存后重试'));
        try {
            worker = new Worker(new URL('./isolated-worker.js', import.meta.url));
            worker.onerror = worker.onmessageerror = unavailable;
            worker.onmessage = ({ data }) => {
                if (data.progress != null) return onProgress?.(data.progress);
                const error = data.error;
                if (error) finish(Object.assign(error.name === 'SyntaxError' ? new SyntaxError() : new Error(), error));
                else finish(null, data.result);
            };
            signal.addEventListener('abort', abort, { once: true });
            const headers = Array.from(new Headers(ctx.getRequestHeaders()));
            worker.postMessage({ action, headers, payload, includeFinish: kind === 'refinement' });
        } catch { unavailable(); }
    });
}

export async function requestModels(ctx, connection, signal, fetchImpl) {
    const own = connectionConfig(connection);
    const endpoint = apiBase(own.endpoint);
    if (/\r|\n/.test(own.apiKey)) throw new Error('API 密钥不能包含换行');
    if (!ctx.getRequestHeaders) throw new Error('此酒馆版本缺少请求服务，请更新 SillyTavern');
    const controller = new AbortController(), abort = () => controller.abort();
    signal?.throwIfAborted();
    signal?.addEventListener('abort', abort, { once: true });
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; controller.abort(); }, 30000);
    try {
        const payload = { chat_completion_source: 'custom', custom_url: endpoint,
            custom_include_headers: JSON.stringify({ Authorization: own.apiKey ? `Bearer ${own.apiKey}` : '' }) };
        let data;
        if (own.isolatedEnvironment) {
            data = await isolatedRequest(ctx, 'status', payload, controller.signal);
        } else {
            const response = await (fetchImpl ?? globalThis.fetch)('/api/backends/chat-completions/status', {
                method: 'POST', headers: ctx.getRequestHeaders(), signal: controller.signal, body: JSON.stringify(payload),
            });
            controller.signal.throwIfAborted();
            if (!response.ok) throw new Error();
            data = await response.json();
        }
        controller.signal.throwIfAborted();
        if (data?.error || !Array.isArray(data?.data)) throw new Error();
        const models = [...new Set(data.data.map(model => model?.id).filter(id =>
            typeof id === 'string' && id.trim() === id && id.length > 0 && id.length <= 200 && !/[\x00-\x1f\x7f]/.test(id)))].sort();
        if (!models.length) throw new Error('empty');
        return models;
    } catch (e) {
        signal?.throwIfAborted();
        if (timedOut) throw new Error('拉取模型超时，请稍后重试；也可以手动填写模型 ID。');
        if (e instanceof GenerationError) throw e;
        if (e.message === 'empty') throw new Error('接口未返回可用模型，请手动填写模型 ID。');
        throw new Error('拉取模型失败，请检查副 API 地址和密钥；接口需支持模型列表，也可以手动填写模型 ID。');
    } finally {
        clearTimeout(timer); signal?.removeEventListener('abort', abort);
    }
}

function checkRefinementResult(value) {
    const choice = value?.choices?.[0];
    const candidate = value?.candidates?.[0];
    const finish = String(choice?.finish_reason ?? candidate?.finishReason ?? value?.finish_reason ?? value?.finishReason ?? '').toLowerCase();
    const block = value?.promptFeedback?.blockReason;
    if ((block && block !== 'BLOCK_REASON_UNSPECIFIED') || ['content_filter', 'safety', 'blocklist', 'prohibited_content', 'recitation'].includes(finish)) {
        throw new GenerationError('content-filter', '副 AI 服务未提供可用的精炼正文');
    }
    if (choice?.message?.refusal || choice?.delta?.refusal || value?.refusal ||
        choice?.message?.content?.some?.(part => part?.type === 'refusal')) {
        throw new GenerationError('refusal', '副 AI 拒绝了本次精炼');
    }
    return ['length', 'max_tokens'].includes(finish);
}

export async function requestPool(ctx, messages, settings, signal, connection = {}, onProgress = () => {}, kind) {
    const own = connectionConfig(connection);
    // Headers supply text through the caller's messages, never generation parameters.
    // Validate a selected native reference, but do not pass it to the host request converter.
    try { validateConnection(own); }
    catch (error) { throw new GenerationError('connection-config', '副 AI 连接配置有误', { detail: error.message }); }
    if (kind !== 'refinement') requireHeader(settings.headerPreset);
    const service = own.isolatedEnvironment ? null : ctx.ChatCompletionService;
    if (!own.isolatedEnvironment && !service?.sendRequest) throw new GenerationError('unsupported-host', '此酒馆版本缺少独立请求服务，请更新 SillyTavern');
    const endpoint = apiBase(own.endpoint);
    // Start with a fresh payload. Never inherit another connection's credentials, URL, body or headers.
    const payload = { chat_completion_source: 'custom', custom_url: endpoint,
        custom_include_headers: JSON.stringify({ Authorization: own.apiKey ? `Bearer ${own.apiKey}` : '' }),
        custom_prompt_post_processing: '', model: own.model, messages, stream: !own.nonStreaming, n: 1, temperature: 0.8 };
    signal.throwIfAborted();
    try {
        const outbound = omitSampling(payload, own.excludeSampling);
        markSecondaryPayload(outbound);
        let result = own.isolatedEnvironment
            ? await isolatedRequest(ctx, 'generate', outbound, signal, onProgress, kind)
            : await service.sendRequest(outbound, true, signal);
        // Both hosts expose a stream factory yielding cumulative text, not deltas.
        if (typeof result === 'function') result = result();
        if (result?.[Symbol.asyncIterator]) {
            let text = '', truncated = false;
            for await (const frame of result) {
                signal.throwIfAborted();
                if (frame?.error) throw Object.assign(new Error(frame.error.message || '流式接口返回错误'), { status: frame.status ?? frame.error.code });
                if (kind === 'refinement') truncated = checkRefinementResult(frame) || truncated;
                if (typeof frame?.text === 'string') text = frame.text;
                else if (typeof frame?.choices?.[0]?.delta?.content === 'string') text += frame.choices[0].delta.content;
                onProgress(text.length);
            }
            signal.throwIfAborted();
            return truncated ? { content: text, truncated } : text;
        }
        if (result?.error) {
            const error = new Error(result.error.message || String(result.error));
            error.status = result.status ?? result.error.status ?? result.error.code;
            throw error;
        }
        const truncated = kind === 'refinement' && checkRefinementResult(result);
        // Hosts may return an extracted message, an OpenAI response, or plain text.
        const content = typeof result === 'string' ? result
            : result?.content ?? result?.choices?.[0]?.message?.content ?? result?.choices?.[0]?.text;
        const text = !Array.isArray(content) ? content : content.map(part => typeof part === 'string' ? part
            : ['text', 'output_text'].includes(part?.type) ? part.text : '').join('');
        return truncated ? { content: text, truncated } : text;
    }
    catch (e) {
        if (e instanceof GenerationError) throw e;
        const message = String(e?.message || (typeof e === 'string' ? e : ''));
        const status = [e?.status, e?.statusCode, e?.response?.status,
            message.match(/\b(?:HTTP(?: status)?|upstream status|Got response status|error code|status code)\s*:?\s*([45]\d\d)\b/i)?.[1],
            message.match(/^\s*([45]\d\d)\b/)?.[1], statusFor(signal)].map(Number)
            .find(n => Number.isInteger(n) && n >= 400 && n <= 599);
        const httpStatus = status;
        const safe = own.apiKey ? message.replaceAll(own.apiKey, '[已隐藏]') : message;
        const detail = /<(!doctype|html|body)\b/i.test(safe) ? '接口返回网页错误页。' :
            safe.replace(/(?:Bearer\s+|sk-)[^\s"']+/gi, '[已隐藏]').slice(0, 300);
        if (httpStatus === 408 || httpStatus === 504 || httpStatus === 522 || httpStatus === 524 || e?.name === 'TimeoutError'
            || ['ETIMEDOUT', 'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_HEADERS_TIMEOUT', 'UND_ERR_BODY_TIMEOUT'].includes(e?.code ?? e?.cause?.code)
            || !httpStatus && /^(?:timeout|request timeout|gateway timeout|request timed out)\b/i.test(message)) {
            throw new GenerationError('timeout', '副 AI 请求超时', { detail, httpStatus });
        }
        if (e?.name === 'AbortError' || /^Generation was aborted\.?$/i.test(message)) {
            throw new GenerationError('cancelled', '副 AI 请求已中止', { detail });
        }
        if (e instanceof SyntaxError) {
            throw new GenerationError('invalid-api-response', '副 AI 接口响应不是有效的 JSON', { httpStatus });
        }
        throw new GenerationError('request', '副 AI 请求失败', { detail, httpStatus });
    }

}
export function completionPresets(ctx, api = ctx.mainApi) {
    const names = ctx.getPresetManager?.(api)?.getPresetList?.()?.preset_names;
    return (Array.isArray(names) ? names : Object.keys(names || {})).filter(n => typeof n === 'string').sort();
}
