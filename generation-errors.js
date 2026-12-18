import { readObject } from './json-reader.js';

export class GenerationError extends Error {
    constructor(reason, summary, { detail, httpStatus } = {}) {
        const label = httpStatus ? `${summary}（HTTP ${httpStatus}）` : summary;
        super(detail && detail !== summary ? `${label}。${detail}` : label);
        this.reason = reason;
        this.summary = label;
        this.httpStatus = httpStatus;
    }
}

export function readGenerationText(text, maxLength = Infinity, source = '副 AI') {
    if (text == null || typeof text === 'string' && !text.trim()) {
        throw new GenerationError('empty-response', `${source} 未返回正文`);
    }
    if (typeof text !== 'string') {
        throw new GenerationError('invalid-response', `${source} 返回的正文不是文本`);
    }
    if (text.length > maxLength) {
        throw new GenerationError('oversized-response', `${source} 输出超过长度上限`);
    }
    return text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
}

export function parseGenerationJSON(text, source = '副 AI', options) {
    try { return readObject(text, options); }
    catch { throw new GenerationError('invalid-json', source + ' 输出不是有效的 JSON'); }
}

export function generationFailureSummary(error) {
    if (error instanceof GenerationError) return error.summary;
    if (error?.name === 'AbortError') return '生成请求已中止';
    if (error?.name === 'TimeoutError') return '生成超时';
    return '生成时发生未分类的错误，请查看小窗的失败原因';
}

const formatErrors = new Set(['invalid-json', 'invalid-response', 'invalid-events', 'invalid-index']);

export function describeFailure(error, target, previous) {
    const reason = error instanceof GenerationError ? error.reason : error?.name === 'TimeoutError' ? 'timeout' : '';
    if (error?.phase === 'refinement') return { reason, formatStreak: 0, title: '剧情精炼未成功',
        advice: '可重试，或在设置中关闭剧情精炼后继续。', action: '重试' };
    const format = formatErrors.has(reason);
    const streak = format ? (previous?.target === target ? previous.formatStreak || 0 : 0) + 1 : 0;
    const index = target === 'story-index';
    const action = index ? '重新读取世界书' : '重试';
    let title, hint;
    if (format) {
        title = index ? '剧情索引格式有误' : '事件格式有误';
        hint = index ? '初月没能读懂 AI 返回的世界书索引。' : 'AI 返回的内容格式不正确，初月没能读取这次事件。';
    } else if (reason === 'empty-response' || reason === 'empty-events') {
        title = reason === 'empty-response' ? 'AI 没有返回内容' : 'AI 返回了空事件池';
    } else if (reason === 'filtered-events') {
        title = '候选不符合当前事件规则';
    } else if (reason === 'duplicate-events') {
        title = '这批事件都重复了';
    } else if (reason === 'oversized-response') {
        title = 'AI 返回的内容过长';
    } else if (reason === 'generation-timeout' || reason === 'timeout') {
        title = '副 AI 请求超时';
    } else if (reason === 'prompt-timeout') {
        title = '等待酒馆组装提示词超时';
    } else if (reason === 'request' || reason === 'invalid-api-response') {
        title = '副 AI 接口请求失败';
    }
    if (!title) {
        if (reason === 'missing-preset' || reason === 'connection-config') title = '初月配置未就绪';
        else if (reason.startsWith('prompt-') || reason === 'empty-prompt') title = '酒馆提示词组装未完成';
        else if (reason === 'unsupported-host') title = '酒馆接口不可用';
        else if (reason === 'cancelled' || error?.name === 'AbortError') title = '请求已中止';
        else if (reason === 'context-changed') title = '剧情已变化，已保留原安排';
        else title = '准备未完成';
    }
    const advice = streak >= 3
        ? '已连续 ' + streak + ' 次返回格式错误。请检查模型' + (index ? '' : '和酒馆预设中的输出格式要求') + '，仍有问题可附诊断日志反馈。'
        : generationFailureAdvice(error, target);
    return { reason, formatStreak: streak, title, hint, advice, action };
}

export function failureNotice(failure) {
    if (!failure) return '';
    return [failure.hint ? failure.title : failure.message, failure.advice].filter(Boolean).join(' ');
}

const statusAdvice = {
    400: '接口拒绝了请求。请检查模型、请求参数和接口兼容性。若提示 Unauthorized，请核对密钥。',
    401: '身份验证失败，请检查密钥和接口地址是否匹配。',
    402: '请检查账号余额与计费状态。',
    403: '访问被拒绝，请检查账号和模型权限。',
    404: '请核对 API 地址、接口路径与模型 ID。',
    408: '服务端等待请求超时，请检查网络后重试。',
    413: '请求体过大，请减少读取楼层或精简预设。',
    429: '请求受限，请检查额度和调用频率，稍后重试。',
    500: '接口内部错误，请稍后重试或联系服务商。',
    502: '网关没有收到有效响应，请检查上游线路。',
    503: '服务暂时不可用，请稍后重试或切换线路。',
    504: '网关等待上游超时，请稍后重试或更换线路。',
    522: '网关连接源站超时，请检查服务商线路。',
    524: '网关与源站间的请求超时。可稍后重试或切换模型、线路。初月的不限时选项无法解除网关限制。',
};
export function generationFailureAdvice(error, target) {
    if (statusAdvice[error?.httpStatus]) return statusAdvice[error.httpStatus];
    const retry = target === 'story-index' ? '请重新读取世界书。' : '请点「重试」继续刚才的操作。';
    const reason = error instanceof GenerationError ? error.reason : error?.name === 'TimeoutError' ? 'timeout' : null;
    switch (reason) {
        case 'generation-timeout':
            return `请检查初月设置中的「最多等待（秒）」，可延长时间或勾选「副 AI 生成不限时」。${retry}`;
        case 'timeout':
            return `如果反复超时，请检查副 AI 服务的超时限制。${retry}`;
        case 'prompt-timeout':
            return '如果记忆插件或其他扩展正在更新，请等处理结束后再重试。';
        case 'context-changed':
            return '等本轮回复结束后再重试，无需重建世界书索引。';
        case 'prompt-busy':
        case 'prompt-interrupted':
        case 'cancelled':
            return '请等酒馆当前的生成结束，再重试。';
        case 'invalid-json':
        case 'invalid-response':
        case 'invalid-events':
        case 'invalid-index':
            return target === 'story-index' ? '通常重新读取世界书就能解决。' : '通常重新生成就能解决，无需修改设置。';
        case 'empty-response':
        case 'empty-events':
        case 'filtered-events':
        case 'duplicate-events':
        case 'oversized-response':
            return retry;
        case 'request':
        case 'invalid-api-response':
            return error.httpStatus ? '请按接口错误码检查副 AI 配置或联系服务商。' : '酒馆未提供可识别的 HTTP 错误码，请查看接口报错或酒馆后台。';
        default:
            return '';
    }
}
