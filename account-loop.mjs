// Schedules another sync when an upload failed or the pending queue is not empty.
// A kick that arrives while one sync is running joins that run.

export function createAccountLoop({ sync, setTimer, clearTimer, baseMs, maxMs } = {}) {
  const wait = baseMs || 1000;
  const cap = maxMs || 60000;
  let timer = null;
  let attempt = 0;
  let running = null;

  function schedule() {
    const ms = Math.min(cap, wait * Math.pow(2, Math.max(0, attempt - 1)));
    if (timer != null) clearTimer(timer);
    timer = setTimer(function () {
      timer = null;
      kick();
    }, ms);
    return ms;
  }

  function kick() {
    if (timer != null) {
      clearTimer(timer);
      timer = null;
    }
    if (running) return running;
    running = Promise.resolve().then(function () { return sync.sync(); }).then(function (result) {
      if (result && (result.uploadError || result.remaining)) {
        attempt += 1;
        schedule();
      } else {
        attempt = 0;
      }
      return result;
    }, function (error) {
      attempt += 1;
      schedule();
      throw error;
    }).finally(function () { running = null; });
    return running;
  }

  return { kick: kick };
}

export function bindAccountSync({ loop, documentRef, windowRef }) {
  if (documentRef && documentRef.addEventListener) {
    documentRef.addEventListener('visibilitychange', function () {
      if (documentRef.visibilityState === 'visible') loop.kick();
    });
  }
  if (windowRef && windowRef.addEventListener) {
    windowRef.addEventListener('online', function () { loop.kick(); });
  }
  return {
    onLogin: function () { return loop.kick(); },
    onStartup: function (hasSession) {
      if (hasSession) return loop.kick();
      return Promise.resolve(null);
    }
  };
}
