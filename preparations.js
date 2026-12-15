// One event job per director. A job belongs to the chat and settings that requested it.
// Discussion messages are independent; only their event candidates enter this queue.
export class Preparations {
    constructor(director) {
        this.director = director;
        this.active = null;
        this.waiting = [];
    }
    run(key, work, manual = false) {
        const d = this.director;
        if (d.disposed) return Promise.resolve(false);
        const metadata = d.context()?.chatMetadata;
        const matches = job => job?.key === key && job.metadata === metadata && job.epoch === d.epoch;
        // An automatic check can finish synchronously without starting a request.
        // Do not let that no-op swallow a manual refresh in the same turn.
        if (matches(this.active) && (!manual || this.active.manual || d.fill || d.discussion?.guideTask))
            return this.active.promise;
        const queued = this.waiting.find(matches);
        if (queued) {
            if (manual && !queued.manual) Object.assign(queued, { manual, work });
            return queued.promise;
        }
        const job = { metadata, epoch: d.epoch, key, work, manual };
        job.promise = new Promise((resolve, reject) => Object.assign(job, { resolve, reject }));
        this.waiting.push(job);
        if (this.active || d.busy) d.trace('等待准备', 'info', '当前生成结束后继续，尚未请求副 AI。', { task: key });
        this.drain();
        return job.promise;
    }
    drain() {
        const d = this.director;
        if (this.active || d.busy) return;
        while (this.waiting.length) {
            const job = this.waiting.shift();
            if (d.disposed || job.metadata !== d.context()?.chatMetadata || job.epoch !== d.epoch) {
                job.resolve(false); continue;
            }
            this.active = job;
            const finish = (settle, value) => {
                if (this.active === job) this.active = null;
                settle(value);
                this.drain();
            };
            try {
                Promise.resolve(job.work()).then(value => finish(job.resolve, value), e => finish(job.reject, e));
            } catch (e) { finish(job.reject, e); }
            break;
        }
    }
    cancel() {
        for (const job of this.waiting.splice(0)) job.resolve(false);
        if (this.active) {
            this.active.resolve(false);
            this.active = null;
        }
    }
}
