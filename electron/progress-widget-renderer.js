(() => {
  const titleEl = document.getElementById('pw-title');
  const currentEl = document.getElementById('pw-current');
  const pctEl = document.getElementById('pw-pct');
  const barEl = document.getElementById('pw-bar');
  const queueEl = document.getElementById('pw-queue');
  const failEl = document.getElementById('pw-fail');
  const dotEl = document.getElementById('pw-dot');
  const restoreBtn = document.getElementById('pw-restore');
  const dismissBtn = document.getElementById('pw-dismiss');

  if (restoreBtn) {
    restoreBtn.addEventListener('click', () => {
      window.progressWidgetAPI?.restore?.();
    });
  }
  if (dismissBtn) {
    dismissBtn.addEventListener('click', () => {
      window.progressWidgetAPI?.dismiss?.();
    });
  }

  const applyPayload = (data = {}) => {
    const title = String(data.title || 'Action Running');
    const total = Math.max(0, Number(data.total) || 0);
    const completed = Math.max(0, Number(data.completed) || 0);
    const failed = Math.max(0, Number(data.failed) || 0);
    const queuedCount = Math.max(0, Number(data.queuedCount) || 0);
    const pct = Math.max(0, Math.min(100, Math.round(Number(data.progressPct) || 0)));
    const currentName = String(data.currentName || 'Working...').trim();
    const nextItem = Array.isArray(data.nextItems) && data.nextItems.length > 0 ? String(data.nextItems[0]).trim() : '';

    if (titleEl) titleEl.textContent = title;
    if (currentEl) currentEl.textContent = currentName;
    if (pctEl) pctEl.textContent = total > 0 ? `${pct}% (${completed}/${total})` : `${pct}%`;
    if (barEl) barEl.style.width = `${pct}%`;

    if (queueEl) {
      if (queuedCount > 0) {
        queueEl.textContent = nextItem
          ? `${queuedCount} in queue · Next: ${nextItem}`
          : `${queuedCount} remaining in queue`;
      } else {
        queueEl.textContent = completed >= total && total > 0 ? 'Finalizing...' : 'Last item in queue';
      }
    }

    if (failEl) {
      if (failed > 0) {
        failEl.textContent = `${failed} failed`;
        failEl.classList.remove('hidden');
      } else {
        failEl.classList.add('hidden');
      }
    }
    if (dotEl) {
      dotEl.classList.toggle('has-fail', failed > 0);
    }
  };

  window.progressWidgetAPI?.onUpdate?.(applyPayload);
})();
