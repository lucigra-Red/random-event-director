export class GenerationError extends Error {
    constructor(reason, summary, { detail, httpStatus } = {}) {
        const label = httpStatus ? `${summary}（HTTP ${httpStatus}）` : summary;
        super(detail && detail !== summary ? `${label}。${detail}` : label);
        this.reason = reason;
        this.summary = label;
        this.httpStatus = httpStatus;
    }
}

export function readGenerationText(text, maxLength, source = '副 AI') {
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

export function parseGenerationJSON(text, source = '副 AI') {
    try { return JSON.parse(text); }
    catch { throw new GenerationError('invalid-json', `${source} 输出不是有效的 JSON`); }
}

export function generationFailureSummary(error) {
    if (error instanceof GenerationError) return error.summary;
    if (error?.name === 'AbortError') return '生成请求已中止';
    if (error?.name === 'TimeoutError') return '生成超时';
    return '生成时发生未分类的错误，请查看小窗的失败原因';
}

export function generationFailureAdvice(error, target) {
    const retry = target === 'story-index' ? '请重新读取世界书。'
        : target === 'guide' ? '请点「重新准备」或骰子小窗的「重试生成」。'
            : '请点「重试生成」，重新生成并投掷。';
    const reason = error instanceof GenerationError ? error.reason : error?.name === 'TimeoutError' ? 'timeout' : null;
    switch (reason) {
        case 'generation-timeout':
            return `请检查初月设置中的「最多等待（秒）」，可延长时间或勾选「副 AI 生成不限时」。${retry}`;
        case 'timeout':
            return `如果反复超时，请检查副 AI 服务的超时限制。${retry}`;
        case 'prompt-timeout':
            return '如果记忆插件或其他扩展正在更新，请等处理结束后再重试。';
        case 'prompt-busy':
        case 'cancelled':
            return '请等酒馆当前的生成结束，再重试。';
        case 'invalid-json':
        case 'invalid-response':
        case 'empty-response':
        case 'invalid-events':
        case 'empty-events':
        case 'duplicate-events':
        case 'invalid-index':
        case 'oversized-response':
            return retry;
        case 'request':
        case 'invalid-api-response':
            return '请按错误码或小窗中的接口报错检查副 AI，必要时联系 API 服务商。';
        default:
            return '';
    }
}
