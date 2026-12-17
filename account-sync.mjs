// account-sync.mjs — 测试分支；不替换现有配对或学习逻辑。
// store：每个账号单独存储，applyPage 必须原子保存事件和游标。
// api：绑定当前已验证的账号；服务端不能信任浏览器传来的账号 ID。
export function createAccountSync({ store, api }) {
  let running;
  async function syncOnce() {
    // 上传失败也照样尝试下载；不因另一个设备有待上传项而挡住拉取。
    let uploadError;
    try {
      const pending = await store.pending(100);
      if (pending.length) {
        const result = await api.push(pending);
        if (!Array.isArray(result?.ackedIds)) throw Error('服务器未返回有效回执');
        const sent = new Set(pending.map(event => event.id));
        const acked = [...new Set(result.ackedIds.filter(id => sent.has(id)))];
        if (acked.length) await store.ack(acked);
        if (acked.length !== sent.size) uploadError = Error('部分记录仍待上传');
      }
    } catch (error) { uploadError = error; }

    let cursor = await store.cursor();
    let received = 0;
    for (;;) {
      const page = await api.pull({ after: cursor, limit: 100 });
      if (!Array.isArray(page?.events) || typeof page.hasMore !== 'boolean' ||
          !Number.isSafeInteger(page.nextCursor) || page.nextCursor < cursor ||
          (page.events.length > 0) !== (page.nextCursor > cursor) ||
          (page.hasMore && page.nextCursor === cursor)) {
        throw Error('云端返回了无效的同步游标');
      }
      if (!page.events.length) break;
      await store.applyPage({ expectedCursor: cursor, nextCursor: page.nextCursor, events: page.events });
      cursor = page.nextCursor;
      received += page.events.length;
      if (!page.hasMore) break;
    }
    return { cursor, received, uploadError, remaining: (await store.pending(1)).length > 0 };
  }
  return {
    sync() {
      if (!running) running = syncOnce().finally(() => { running = undefined; });
      return running;
    }
  };
}
