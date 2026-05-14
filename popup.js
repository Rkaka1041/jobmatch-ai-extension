// ── JobMatch AI v2 — Popup ────────────────────────────────────────────────
'use strict';

let resumeText = '';
let activeInput = 'upload'; // 'upload' or 'paste'
let showKey = false;

const $  = id => document.getElementById(id);
const S  = el => el.classList.remove('hidden');
const H  = el => el.classList.add('hidden');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const esc = s => String(s||'').replace(/</g,'&lt;').replace(/>/g,'&gt;');

// ── Boot ──────────────────────────────────────────────────────────────────
(async () => {
  const d = await chrome.storage.local.get(['resumeProfile','targetRole','apiKey','trackedJobs']);
  if (d.apiKey) { $('apiKey').value = d.apiKey; $('apiKey').type = 'password'; }
  if (d.resumeProfile && d.targetRole) {
    showReady(d.resumeProfile, d.targetRole);
    return;
  }
  checkReady();
})();

// ── API key ───────────────────────────────────────────────────────────────
$('toggleKey').onclick = () => {
  showKey = !showKey;
  $('apiKey').type = showKey ? 'text' : 'password';
  $('toggleKey').textContent = showKey ? '🙈' : '👁';
};
$('apiKey').oninput = () => {
  chrome.storage.local.set({ apiKey: $('apiKey').value.trim() });
  checkReady();
};

// ── Chips ─────────────────────────────────────────────────────────────────
document.querySelectorAll('.chip').forEach(c => {
  c.onclick = () => {
    document.querySelectorAll('.chip').forEach(x => x.classList.remove('on'));
    c.classList.add('on');
    $('roleInput').value = c.dataset.role;
    checkReady();
  };
});
$('roleInput').oninput = () => {
  document.querySelectorAll('.chip').forEach(x => x.classList.remove('on'));
  checkReady();
};

// ── Resume tabs ───────────────────────────────────────────────────────────
$('tabUpload').onclick = () => switchTab('upload');
$('tabPaste').onclick  = () => switchTab('paste');

function switchTab(tab) {
  activeInput = tab;
  $('tabUpload').classList.toggle('on', tab === 'upload');
  $('tabPaste').classList.toggle('on', tab === 'paste');
  tab === 'upload' ? S($('panelUpload')) : H($('panelUpload'));
  tab === 'paste'  ? S($('panelPaste'))  : H($('panelPaste'));
  // Clear state when switching
  resumeText = '';
  H($('fileOk'));
  setErr('');
  checkReady();
}

// ── File upload ───────────────────────────────────────────────────────────
$('resumeFile').onchange = async e => {
  const file = e.target.files[0];
  if (!file) return;
  setErr('');
  $('fileName').textContent = 'Reading…';
  S($('fileOk'));

  try {
    let text = '';
    if (file.name.toLowerCase().endsWith('.pdf')) {
      const buf = await file.arrayBuffer();
      text = extractTextFromPDF(buf);
    } else {
      text = await new Promise((res, rej) => {
        const r = new FileReader();
        r.onload = e => res(e.target.result || '');
        r.onerror = () => rej(new Error('Read failed'));
        r.readAsText(file);
      });
    }

    // Clean the text
    text = text
      .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/g, ' ')
      .replace(/[ \t]{4,}/g, '  ')
      .replace(/\n{4,}/g, '\n\n')
      .trim();

    const wordCount = (text.match(/[a-zA-Z]{3,}/g) || []).length;

    if (wordCount < 40) {
      H($('fileOk'));
      setErr('⚠️ Could not read this PDF properly (' + wordCount + ' words found).\nPlease switch to the "Paste Text" tab and paste your resume text instead.');
      resumeText = '';
      checkReady();
      return;
    }

    resumeText = text;
    $('fileName').textContent = file.name + ' (' + wordCount.toLocaleString() + ' words)';
    checkReady();
  } catch(e) {
    H($('fileOk'));
    setErr('File read error: ' + e.message);
    resumeText = '';
    checkReady();
  }
};

// ── Paste input ───────────────────────────────────────────────────────────
$('resumePaste').oninput = function() {
  const text = this.value.trim();
  const wordCount = (text.match(/[a-zA-Z]{3,}/g) || []).length;
  if (wordCount >= 40) {
    resumeText = text;
    $('fileName').textContent = wordCount.toLocaleString() + ' words pasted ✓';
    S($('fileOk'));
    setErr('');
  } else {
    resumeText = '';
    if (text.length > 20) setErr('Too little text detected (' + wordCount + ' words). Paste your full resume.');
    H($('fileOk'));
  }
  checkReady();
};

// ── Ready check ───────────────────────────────────────────────────────────
function checkReady() {
  const ok = $('apiKey').value.trim().startsWith('sk-ant-') &&
             $('roleInput').value.trim().length > 2 &&
             resumeText.length > 100;
  $('analyzeBtn').disabled = !ok;
}

// ── Analyze ───────────────────────────────────────────────────────────────
$('analyzeBtn').onclick = async () => {
  setErr('');
  const role = $('roleInput').value.trim();
  const key  = $('apiKey').value.trim();

  H($('setup')); S($('proc'));
  setStep('Cleaning resume text…');
  await sleep(200);

  try {
    setStep('Sending to Claude AI…');
    const profile = await analyzeResume(resumeText, role, key);

    setStep('Saving your profile…');
    await sleep(200);

    await chrome.storage.local.set({ resumeProfile: profile, targetRole: role, apiKey: key, resumeText });

    // Notify open job tabs
    chrome.tabs.query({}, tabs => tabs.forEach(t => {
      if (t.url && (t.url.includes('linkedin.com/jobs') || t.url.includes('glassdoor.com')))
        chrome.tabs.sendMessage(t.id, { type: 'RELOAD_PROFILE' }).catch(() => {});
    }));

    showReady(profile, role);
  } catch(err) {
    H($('proc')); S($('setup'));
    setErr('❌ ' + (err.message || 'Unknown error'));
  }
};

// ── Claude API (via background worker) ───────────────────────────────────
async function callClaude(key, prompt, maxTokens) {
  const res = await chrome.runtime.sendMessage({
    type: 'CLAUDE_API', apiKey: key, prompt, maxTokens: maxTokens || 1500
  });
  if (!res.ok) throw new Error(res.error || 'API call failed');
  return res.text;
}

// ── Resume analysis ───────────────────────────────────────────────────────
async function analyzeResume(rawText, role, key) {
  // Clean and trim the text
  const text = rawText
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/g, ' ')
    .replace(/[^\x20-\x7E\n]/g, ' ')
    .replace(/[ \t]{3,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, 6000);

  const prompt = `Parse this resume and return a JSON object. The candidate is targeting the role of "${role}".

IMPORTANT: Return ONLY a valid JSON object. No explanation, no markdown, no backticks. Start your response with { and end with }.

The JSON must have exactly these fields:
- "yearsExperience": integer (calculate from job dates; if 2020-2022 and 2022-2024 = 4 years total)
- "skills": array of strings (all technologies, tools, languages, platforms found — normalize: k8s=Kubernetes, GCP=Google Cloud, AWS stays AWS)
- "strongAreas": array of 5 strings (top technical areas)
- "yearsPerTech": object mapping technology to years as number (e.g. {"Kubernetes": 2, "AWS": 3})
- "experienceSummary": string (2 sentences summarizing their background)
- "certifications": array of strings
- "educationLevel": string
- "jobHistory": array of objects with "title", "company", "duration" fields

Resume text:
---
${text}
---

Remember: respond with ONLY the JSON object starting with {`;

  const raw = await callClaude(key, prompt, 1500);
  console.log('[JobMatch] Raw API response:', raw.slice(0, 200));

  return safeParseJSON(raw);
}

// ── JSON parser (very robust) ─────────────────────────────────────────────
function safeParseJSON(raw) {
  // Remove markdown fences
  let s = raw.replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim();

  // Find the outermost { ... }
  let depth = 0, start = -1, end = -1;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '{') { if (depth === 0) start = i; depth++; }
    else if (s[i] === '}') { depth--; if (depth === 0) { end = i; break; } }
  }

  if (start === -1 || end === -1) {
    throw new Error('AI did not return valid JSON. Please try again.');
  }

  let jsonStr = s.slice(start, end + 1);

  // Try direct parse first
  try { return JSON.parse(jsonStr); } catch (_) {}

  // Fix common issues: trailing commas, unquoted keys
  try {
    const fixed = jsonStr
      .replace(/,\s*([}\]])/g, '$1')                         // trailing commas
      .replace(/([{,]\s*)([a-zA-Z_]\w*)\s*:/g, '$1"$2":')   // unquoted keys
      .replace(/:\s*'([^']*?)'/g, ':"$1"');                  // single-quoted values
    return JSON.parse(fixed);
  } catch (e) {
    throw new Error('Could not parse AI response: ' + e.message + '. Please try again.');
  }
}

// ── Ready screen ──────────────────────────────────────────────────────────
function showReady(profile, role) {
  H($('proc')); H($('setup')); S($('ready'));
  $('rdRole').textContent = role;

  const yrs   = profile.yearsExperience || '?';
  const skills = profile.skills || [];
  const areas  = profile.strongAreas || [];
  const certs  = profile.certifications || [];

  $('rdStats').innerHTML = `
    <div class="stat">🗓 <b>${yrs}</b>&nbsp;yrs exp</div>
    <div class="stat">🛠 <b>${skills.length}</b>&nbsp;skills</div>
    ${areas.length ? `<div class="stat">⭐ <b>${areas.length}</b>&nbsp;strengths</div>` : ''}
    ${certs.length ? `<div class="stat">🏅 <b>${certs.length}</b>&nbsp;certs</div>` : ''}
  `;

  const shown = skills.slice(0, 16);
  const extra = skills.length - shown.length;
  $('rdSkills').innerHTML =
    shown.map(s => `<div class="sk">${esc(s)}</div>`).join('') +
    (extra > 0 ? `<div class="sk more">+${extra}</div>` : '');
}

// ── Change buttons ────────────────────────────────────────────────────────
$('btnChangeRole').onclick = async () => {
  const d = await chrome.storage.local.get(['targetRole','apiKey','resumeText']);
  H($('ready')); S($('setup'));
  if (d.apiKey) $('apiKey').value = d.apiKey;
  if (d.targetRole) $('roleInput').value = d.targetRole;
  if (d.resumeText) { resumeText = d.resumeText; $('fileName').textContent = 'Existing resume loaded'; S($('fileOk')); }
  checkReady();
};

$('btnChangeResume').onclick = async () => {
  const d = await chrome.storage.local.get(['targetRole','apiKey']);
  H($('ready')); S($('setup'));
  if (d.apiKey) $('apiKey').value = d.apiKey;
  if (d.targetRole) $('roleInput').value = d.targetRole;
  resumeText = '';
  H($('fileOk'));
  $('resumePaste').value = '';
  checkReady();
};

// ── Helpers ───────────────────────────────────────────────────────────────
function setStep(t) { $('procStep').textContent = t; }
function setErr(t) { $('errMsg').textContent = t; t ? S($('errMsg')) : H($('errMsg')); }
