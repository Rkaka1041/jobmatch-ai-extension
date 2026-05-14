// JobMatch AI — Background Service Worker v2
// All API calls route here to bypass CORS

chrome.runtime.onInstalled.addListener(() => {
  console.log('[JobMatch AI] Installed v2.0');
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {

  // ── Anthropic API proxy ──────────────────────────────────────────────────
  if (msg.type === 'CLAUDE_API') {
    callClaude(msg.apiKey, msg.prompt, msg.system || null, msg.maxTokens || 1200)
      .then(text => sendResponse({ ok: true, text }))
      .catch(err => sendResponse({ ok: false, error: err.message }));
    return true;
  }

  // ── Broadcast profile update to job tabs ─────────────────────────────────
  if (msg.type === 'PROFILE_UPDATED') {
    chrome.tabs.query({}, tabs => {
      tabs.forEach(tab => {
        if (isJobTab(tab.url)) {
          chrome.tabs.sendMessage(tab.id, { type: 'RELOAD_PROFILE' }).catch(() => {});
        }
      });
    });
  }

  // ── Save tracked job ────────────────────────────────────────────────────
  if (msg.type === 'TRACK_JOB') {
    chrome.storage.local.get(['trackedJobs'], data => {
      const jobs = data.trackedJobs || [];
      const exists = jobs.find(j => j.id === msg.job.id);
      if (!exists) {
        jobs.unshift({ ...msg.job, savedAt: Date.now(), status: 'Saved' });
        chrome.storage.local.set({ trackedJobs: jobs });
      }
      sendResponse({ ok: true, count: jobs.length });
    });
    return true;
  }

  // ── Update job status ───────────────────────────────────────────────────
  if (msg.type === 'UPDATE_JOB_STATUS') {
    chrome.storage.local.get(['trackedJobs'], data => {
      const jobs = (data.trackedJobs || []).map(j =>
        j.id === msg.id ? { ...j, status: msg.status } : j
      );
      chrome.storage.local.set({ trackedJobs: jobs });
      sendResponse({ ok: true });
    });
    return true;
  }
});

async function callClaude(apiKey, prompt, system, maxTokens) {
  const body = {
    model: 'claude-haiku-4-5-20251001',
    max_tokens: maxTokens,
    messages: [{ role: 'user', content: prompt }]
  };
  if (system) body.system = system;

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true'
    },
    body: JSON.stringify(body)
  });

  const data = await res.json();
  if (!res.ok) throw new Error(data.error?.message || `API ${res.status}`);
  return data.content.map(c => c.text || '').join('');
}

function isJobTab(url) {
  if (!url) return false;
  return url.includes('linkedin.com/jobs') ||
         url.includes('glassdoor.com/Job') ||
         url.includes('glassdoor.com/job-listing');
}
