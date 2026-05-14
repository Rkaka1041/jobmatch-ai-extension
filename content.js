// ══ JobMatch AI PRO — Content Script ════════════════════════════════════════
(function () {
  'use strict';

  const SITE = location.hostname.includes('linkedin') ? 'linkedin' : 'glassdoor';
  let profile = null, targetRole = null, apiKey = null, trackedJobs = [];
  let sidebar = null;
  let matchCache = new Map(), coverCache = new Map(), rewriteCache = new Map();
  let currentJob = null; // {id, title, company, description}

  // ── Boot ──────────────────────────────────────────────────────────────────
  async function init() {
    const d = await chrome.storage.local.get(['resumeProfile','targetRole','apiKey','trackedJobs']);
    profile = d.resumeProfile || null;
    targetRole = d.targetRole || null;
    apiKey = d.apiKey || null;
    trackedJobs = d.trackedJobs || [];
    if (!profile || !apiKey) return;
    injectSidebar();
    observe();
    setTimeout(badgeAll, 700);
  }

  chrome.storage.onChanged.addListener(ch => {
    if (ch.resumeProfile || ch.targetRole || ch.apiKey) { matchCache.clear(); coverCache.clear(); rewriteCache.clear(); init(); }
    if (ch.trackedJobs) { trackedJobs = ch.trackedJobs.newValue || []; if (activeTab() === 'tracker') renderTracker(); }
  });
  chrome.runtime.onMessage.addListener(m => { if (m.type === 'RELOAD_PROFILE') { matchCache.clear(); init(); } });

  // ── Sidebar ───────────────────────────────────────────────────────────────
  function injectSidebar() {
    if (document.getElementById('jmai-sidebar')) return;
    sidebar = document.createElement('div');
    sidebar.id = 'jmai-sidebar';
    sidebar.innerHTML = `
      <svg width="0" height="0" style="position:absolute">
        <defs>
          <linearGradient id="ringGradHigh" x1="0%" y1="0%" x2="100%" y2="0%"><stop offset="0%" stop-color="#10b981"/><stop offset="100%" stop-color="#06b6d4"/></linearGradient>
          <linearGradient id="ringGradMed"  x1="0%" y1="0%" x2="100%" y2="0%"><stop offset="0%" stop-color="#f59e0b"/><stop offset="100%" stop-color="#ef4444"/></linearGradient>
          <linearGradient id="ringGradLow"  x1="0%" y1="0%" x2="100%" y2="0%"><stop offset="0%" stop-color="#ef4444"/><stop offset="100%" stop-color="#7c3aed"/></linearGradient>
        </defs>
      </svg>
      <div class="jmai-hd">
        <div class="jmai-logo">
          <div class="jmai-logo-icon">⚡</div>
          <div class="jmai-logo-text">JobMatch AI</div>
          <div class="jmai-logo-badge">PRO</div>
        </div>
        <div class="jmai-hd-actions">
          <button class="jmai-save-btn" id="jmai-save">🔖 Save</button>
          <button class="jmai-close" id="jmai-close">✕</button>
        </div>
      </div>
      <div class="jmai-nav">
        <div class="jmai-nav-tab active" data-tab="match">📊 Match</div>
        <div class="jmai-nav-tab" data-tab="rewrite">✏️ Tailor</div>
        <div class="jmai-nav-tab" data-tab="cover">✉️ Cover</div>
        <div class="jmai-nav-tab" data-tab="tracker">📋 Tracker</div>
      </div>
      <div class="jmai-body">
        <div class="jmai-panel active" id="jmai-p-match"><div class="jmai-empty"><div class="jmai-empty-icon">👆</div>Click any job to see your AI match analysis</div></div>
        <div class="jmai-panel" id="jmai-p-rewrite"><div class="jmai-empty"><div class="jmai-empty-icon">✏️</div>Select a job first to get resume tailoring suggestions</div></div>
        <div class="jmai-panel" id="jmai-p-cover"><div class="jmai-empty"><div class="jmai-empty-icon">✉️</div>Select a job to generate a tailored cover letter</div></div>
        <div class="jmai-panel" id="jmai-p-tracker"></div>
      </div>`;
    document.body.appendChild(sidebar);

    // Nav clicks
    sidebar.querySelectorAll('.jmai-nav-tab').forEach(t => {
      t.onclick = () => {
        sidebar.querySelectorAll('.jmai-nav-tab').forEach(x => x.classList.remove('active'));
        sidebar.querySelectorAll('.jmai-panel').forEach(x => x.classList.remove('active'));
        t.classList.add('active');
        document.getElementById('jmai-p-' + t.dataset.tab).classList.add('active');
        if (t.dataset.tab === 'tracker') renderTracker();
        if (t.dataset.tab === 'rewrite' && currentJob) maybeRenderRewrite();
        if (t.dataset.tab === 'cover'   && currentJob) maybeRenderCover();
      };
    });

    sidebar.querySelector('#jmai-close').onclick = () => sidebar.classList.remove('open');
    sidebar.querySelector('#jmai-save').onclick = saveCurrentJob;
    renderTracker();
  }

  function openSidebar(tab) {
    if (!sidebar) injectSidebar();
    sidebar.classList.add('open');
    if (tab) {
      sidebar.querySelectorAll('.jmai-nav-tab').forEach(t => t.classList.toggle('active', t.dataset.tab === tab));
      sidebar.querySelectorAll('.jmai-panel').forEach(p => p.classList.toggle('active', p.id === 'jmai-p-' + tab));
    }
  }

  function activeTab() {
    const t = sidebar && sidebar.querySelector('.jmai-nav-tab.active');
    return t ? t.dataset.tab : 'match';
  }

  function panel(name) { return document.getElementById('jmai-p-' + name); }

  // ── Selectors ─────────────────────────────────────────────────────────────
  function getCards() {
    return SITE === 'linkedin'
      ? document.querySelectorAll('.job-card-container,.jobs-search-results__list-item,.scaffold-layout__list-item')
      : document.querySelectorAll('[data-test="jobListing"],.JobCard_jobCard__yKTrn,.react-job-listing');
  }
  function cardTitle(c) {
    const sel = SITE === 'linkedin'
      ? '.job-card-list__title,.job-card-container__link strong,a.job-card-container__link'
      : '[data-test="job-title"],.JobCard_seoLink__WdqHZ,.job-title';
    const el = c.querySelector(sel); return el ? el.textContent.trim() : '';
  }
  function cardCompany(c) {
    const sel = SITE === 'linkedin'
      ? '.job-card-container__company-name,.artdeco-entity-lockup__subtitle'
      : '[data-test="employer-name"],.EmployerProfile_employerName__Jto2K';
    const el = c.querySelector(sel); return el ? el.textContent.trim() : '';
  }
  function getDesc() {
    const sel = SITE === 'linkedin'
      ? '.jobs-description__content,.job-view-layout .jobs-box__html-content,.jobs-description-content__text,.jobs-description'
      : '[data-test="jobDescriptionContent"],.JobDetails_jobDescription__uW_fK,.desc';
    const el = document.querySelector(sel); return el ? el.innerText : '';
  }
  function getDescEl() {
    const sel = SITE === 'linkedin'
      ? '.jobs-description__content,.jobs-description-content__text'
      : '[data-test="jobDescriptionContent"],.JobDetails_jobDescription__uW_fK';
    return document.querySelector(sel);
  }

  // ── Badges ────────────────────────────────────────────────────────────────
  function badgeAll() { getCards().forEach(badgeCard); }

  function badgeCard(card) {
    if (card.dataset.jmaiBadged) return;
    const title = cardTitle(card); if (!title) return;
    card.dataset.jmaiBadged = '1';
    const badge = document.createElement('span');
    badge.className = 'jmai-badge loading'; badge.textContent = '⚡ …';
    const el = card.querySelector(
      SITE === 'linkedin'
        ? '.job-card-list__title,.job-card-container__link strong'
        : '[data-test="job-title"],.JobCard_seoLink__WdqHZ'
    );
    if (el) el.insertAdjacentElement('afterend', badge); else card.appendChild(badge);
    updateBadge(badge, quickScore(title));
    card.addEventListener('click', () => handleJobClick(card, badge), { capture: true, passive: true });
    badge.addEventListener('click', e => { e.stopPropagation(); handleJobClick(card, badge); });
  }

  function quickScore(title) {
    if (!profile) return 0;
    const tl = title.toLowerCase(), rl = (targetRole||'').toLowerCase();
    const rw = rl.split(/\s+/);
    const titleSim = rw.filter(w => tl.includes(w)).length / Math.max(rw.length, 1);
    const skillHit = (profile.skills||[]).filter(s => tl.includes(s.toLowerCase())).length;
    return Math.min(100, Math.round(titleSim * 60 + Math.min(skillHit / 2, 1) * 40));
  }

  function updateBadge(badge, score) {
    const cls = score >= 70 ? 'high' : score >= 45 ? 'medium' : 'low';
    const icon = score >= 70 ? '✓' : score >= 45 ? '~' : '✗';
    badge.className = `jmai-badge ${cls}`;
    badge.textContent = `${icon} ${score}%`;
  }

  // ── Job click ─────────────────────────────────────────────────────────────
  async function handleJobClick(card, badge) {
    const title = cardTitle(card), company = cardCompany(card);
    const id = (title + '__' + company).replace(/\W+/g, '_');
    openSidebar('match');
    showLoading('match', `Analyzing match for <strong>${esc(title)}</strong>…`);
    await sleep(700);
    let desc = getDesc();
    if (!desc || desc.length < 80) { await sleep(1200); desc = getDesc(); }
    currentJob = { id, title, company, description: desc };

    const cached = matchCache.get(id);
    if (cached) { updateBadge(badge, cached.overallScore); renderMatch(cached); highlightKW(cached); return; }

    if (!desc || desc.length < 80) { panel('match').innerHTML = `<div class="jmai-empty"><div class="jmai-empty-icon">📋</div>Click the job listing directly to load its description, then click the badge.</div>`; return; }

    try {
      const a = await runMatch(title, company, desc);
      matchCache.set(id, a);
      updateBadge(badge, a.overallScore);
      renderMatch(a);
      highlightKW(a);
    } catch(e) { panel('match').innerHTML = `<div class="jmai-empty"><div class="jmai-empty-icon">⚠️</div>${esc(e.message)}</div>`; }
  }

  // ── API calls ─────────────────────────────────────────────────────────────
  async function callClaude(prompt, maxTokens) {
    const res = await chrome.runtime.sendMessage({ type: 'CLAUDE_API', apiKey, prompt, maxTokens: maxTokens || 1400 });
    if (!res.ok) throw new Error(res.error);
    return res.text;
  }

  function parseJSON(raw) {
    let s = raw.replace(/```json\s*/gi,'').replace(/```\s*/g,'').trim();
    let depth=0,start=-1,end=-1;
    for(let i=0;i<s.length;i++){
      if(s[i]==='{'){if(depth===0)start=i;depth++;}
      else if(s[i]==='}'){depth--;if(depth===0){end=i;break;}}
    }
    if(start===-1||end===-1) throw new Error('No JSON in response');
    const str = s.slice(start,end+1);
    try{return JSON.parse(str);}catch(e){
      try{return JSON.parse(str.replace(/,\s*([}\]])/g,'$1'));}
      catch{throw new Error('JSON parse failed: '+e.message);}
    }
  }

  async function runMatch(title, company, desc) {
    const yp = Object.entries(profile.yearsPerTech||{}).map(([t,y])=>`${t}:${y}yr`).join(', ');
    const prompt = `You are a senior technical recruiter with 15 years experience. Analyze this candidate vs job with extreme precision.

CANDIDATE:
Role Target: ${targetRole}
Total Experience: ${profile.yearsExperience||'?'} years
Skills: ${(profile.skills||[]).join(', ')}
Tech + Years: ${yp||'see skills'}
Strong Areas: ${(profile.strongAreas||[]).join(', ')}
Background: ${profile.experienceSummary||''}
Certs: ${(profile.certifications||[]).join(', ')||'none'}

ALIAS RULES: k8s=Kubernetes, GCP=Google Cloud, AWS stays AWS, GitHub Actions/Jenkins/GitLab CI = CI/CD tools (count as match for any CI/CD requirement), Terraform/Pulumi/CDK/CloudFormation = IaC (count as match), Prometheus/Grafana/Datadog/CloudWatch = Monitoring (partial), Docker/Podman = Containers

JOB: ${title} @ ${company}
DESCRIPTION:
${desc.slice(0,5000)}

SCORING: skills*0.45 + experience*0.35 + title*0.20. Be fair with aliases.

Return ONLY JSON:
{"overallScore":<0-100>,"breakdown":{"skillsMatch":<0-100>,"experienceMatch":<0-100>,"titleMatch":<0-100>},"verdict":"<Strong Match|Good Match|Partial Match|Weak Match>","recruiterTake":"<What a recruiter would honestly say about this candidate for THIS role — reference their specific years and tech, mention strengths and 1-2 honest concerns>","matchedSkills":[<all matching — be thorough>],"missingSkills":[<max 8, truly missing>],"partialMatches":[<candidate has related tech>],"atsScore":<0-100 how well resume keywords match JD for ATS systems>,"topKeywords":[<top 8 keywords from JD to add to resume>],"applicationTip":"<one very specific tip for this exact job>","interviewTopics":[<3 likely interview topics based on the JD>]}`;

    const raw = await callClaude(prompt, 1600);
    const a = parseJSON(raw);
    a.jobTitle = title; a.company = company;
    return a;
  }

  async function runRewrite(job, analysis) {
    const prompt = `You are a professional resume writer. Help tailor this resume for this specific job.

CANDIDATE SKILLS: ${(profile.skills||[]).join(', ')}
BACKGROUND: ${profile.experienceSummary||''}
MISSING SKILLS FOR THIS JOB: ${(analysis.missingSkills||[]).join(', ')}
TOP KEYWORDS TO ADD: ${(analysis.topKeywords||[]).join(', ')}

JOB: ${job.title} @ ${job.company}
JOB DESCRIPTION (excerpt): ${job.description.slice(0,2500)}

Provide 3 specific resume bullet point rewrites that would dramatically improve ATS score and recruiter appeal for THIS job.
For each: show a "before" generic bullet, an "after" optimized bullet, and why it's better.

Return ONLY JSON:
{"suggestions":[{"before":"<generic bullet they might have>","after":"<optimized version with metrics, keywords, and impact>","why":"<brief reason>"},{"before":"...","after":"...","why":"..."},{"before":"...","after":"...","why":"..."}],"keywordsToAdd":[<5 most important missing keywords to naturally add>],"resumeScore":{"before":<estimated ATS score now>,"after":<estimated ATS score after changes>}}`;

    const raw = await callClaude(prompt, 1200);
    return parseJSON(raw);
  }

  async function runCoverLetter(job, analysis) {
    const prompt = `Write a world-class, personalized cover letter for this specific job application.

CANDIDATE:
Role: ${targetRole}
Experience: ${profile.yearsExperience} years
Key Skills: ${(profile.strongAreas||[]).slice(0,5).join(', ')}
Matched Skills: ${(analysis.matchedSkills||[]).slice(0,10).join(', ')}
Background: ${profile.experienceSummary||''}
Certs: ${(profile.certifications||[]).join(', ')||'none'}

JOB: ${job.title} at ${job.company}
DESCRIPTION: ${job.description.slice(0,2000)}

Write a 3-paragraph cover letter:
Para 1: Strong opening hook — show genuine knowledge of what ${job.company} does, express specific excitement for this role
Para 2: 2-3 concrete examples of matching experience with measurable impact (use their actual skills)
Para 3: Forward-looking close that references a specific aspect of the job description

Rules: Under 250 words. No clichés like "I am writing to apply". Sound human, confident, specific.
Output the letter text ONLY — no subject line, no "Dear Hiring Manager", no signature formatting.`;

    const raw = await callClaude(prompt, 700);
    return raw.replace(/```\w*\n?|```\n?/g,'').trim();
  }

  // ── Render: Match tab ─────────────────────────────────────────────────────
  function showLoading(tab, msg) {
    panel(tab).innerHTML = `<div class="jmai-loading"><div class="jmai-spinner"></div><div class="jmai-loading-step">${msg}</div></div>`;
  }

  function renderMatch(a) {
    const cls = a.overallScore>=70?'high':a.overallScore>=45?'medium':'low';
    const C = 2*Math.PI*34;
    const fill = `${(a.overallScore/100)*C} ${C}`;
    const bd = a.breakdown||{};

    const bars = [['Skills',bd.skillsMatch||0],['Exp.',bd.experienceMatch||0],['Title',bd.titleMatch||0]]
      .map(([l,v])=>`<div class="jmai-bar-row"><div class="jmai-bar-lbl">${l}</div><div class="jmai-bar-track"><div class="jmai-bar-fill" style="width:${v}%"></div></div><div class="jmai-bar-val">${v}%</div></div>`).join('');

    const matchTags  = (a.matchedSkills||[]).map(s=>`<span class="jmai-tag match">✓ ${esc(s)}</span>`).join('');
    const missTags   = (a.missingSkills||[]).map(s=>`<span class="jmai-tag missing">✗ ${esc(s)}</span>`).join('');
    const partTags   = (a.partialMatches||[]).map(s=>`<span class="jmai-tag partial">~ ${esc(s)}</span>`).join('');
    const topKW      = (a.topKeywords||[]).map(s=>`<span class="jmai-tag tip">+ ${esc(s)}</span>`).join('');
    const interviews = (a.interviewTopics||[]).map((t,i)=>`<div style="padding:7px 10px;background:#0a0a18;border:1px solid #191928;border-radius:7px;font-size:11px;color:#c0c0e0;line-height:1.5"><span style="color:#6366f1;font-weight:700;font-family:monospace">${i+1}.</span> ${esc(t)}</div>`).join('');

    panel('match').innerHTML = `
      <div class="jmai-hero ${cls}">
        <div class="jmai-hero-top">
          <div class="jmai-ring">
            <svg width="88" height="88" viewBox="0 0 88 88">
              <circle class="jmai-ring-bg" cx="44" cy="44" r="34"/>
              <circle class="jmai-ring-fill ${cls}" cx="44" cy="44" r="34" stroke-dasharray="${fill}" stroke-dashoffset="0"/>
            </svg>
            <div class="jmai-ring-center">
              <div class="jmai-ring-pct ${cls}">${a.overallScore}%</div>
              <div class="jmai-ring-label">match</div>
            </div>
          </div>
          <div class="jmai-hero-info">
            <div class="jmai-verdict">${esc(a.verdict||'')}</div>
            <div class="jmai-job-line">${esc(a.jobTitle||'')} · ${esc(a.company||'')}</div>
            <div class="jmai-bars">${bars}</div>
          </div>
        </div>
        <div class="jmai-recruiter-take">${esc(a.recruiterTake||a.summary||'')}</div>
      </div>

      ${matchTags?`<div class="jmai-card"><div class="jmai-card-hd green">✅ Skills You Have</div><div class="jmai-tags">${matchTags}</div></div>`:''}
      ${missTags?`<div class="jmai-card"><div class="jmai-card-hd red">❌ Skills Gap</div><div class="jmai-tags">${missTags}</div></div>`:''}
      ${partTags?`<div class="jmai-card"><div class="jmai-card-hd yellow">⚡ Partial Matches</div><div class="jmai-tags">${partTags}</div></div>`:''}

      <div class="jmai-card">
        <div class="jmai-card-hd blue" style="display:flex;justify-content:space-between;align-items:center">
          <span>🤖 ATS Score</span>
          <span style="font-size:16px;font-weight:900;color:${a.atsScore>=70?'#10b981':a.atsScore>=50?'#f59e0b':'#ef4444'};font-family:monospace">${a.atsScore||'?'}%</span>
        </div>
        ${topKW?`<div style="margin-bottom:7px;font-size:10px;color:#505080;font-family:monospace">Add these keywords to beat ATS:</div><div class="jmai-tags">${topKW}</div>`:''}
      </div>

      ${interviews?`<div class="jmai-card"><div class="jmai-card-hd purple">🎤 Likely Interview Topics</div><div style="display:flex;flex-direction:column;gap:6px">${interviews}</div></div>`:''}

      ${a.applicationTip?`<div class="jmai-card" style="border-color:rgba(99,102,241,.25)"><div class="jmai-card-hd cyan">💡 Application Tip</div><div style="font-size:12px;color:#b0b0d0;line-height:1.7">${esc(a.applicationTip)}</div></div>`:''}

      <div class="jmai-btn-row" style="margin-top:4px">
        <button class="jmai-btn primary" id="jmai-goto-tailor">✏️ Tailor Resume</button>
        <button class="jmai-btn secondary" id="jmai-goto-cover">✉️ Cover Letter</button>
      </div>`;

    document.getElementById('jmai-goto-tailor').onclick = () => { openSidebar('rewrite'); maybeRenderRewrite(); };
    document.getElementById('jmai-goto-cover').onclick  = () => { openSidebar('cover');   maybeRenderCover(); };
  }

  // ── Render: Tailor tab ────────────────────────────────────────────────────
  function maybeRenderRewrite() {
    if (!currentJob) return;
    const cached = rewriteCache.get(currentJob.id);
    const analysis = matchCache.get(currentJob.id);
    if (cached) { renderRewrite(cached); return; }
    if (!analysis) { panel('rewrite').innerHTML = `<div class="jmai-empty"><div class="jmai-empty-icon">📊</div>Go to Match tab first to analyze this job</div>`; return; }
    showLoading('rewrite', 'Generating resume tailoring suggestions…');
    runRewrite(currentJob, analysis).then(r => { rewriteCache.set(currentJob.id, r); renderRewrite(r); }).catch(e => { panel('rewrite').innerHTML = `<div class="jmai-empty"><div class="jmai-empty-icon">⚠️</div>${esc(e.message)}</div>`; });
  }

  function renderRewrite(r) {
    const before = r.resumeScore?.before||0, after = r.resumeScore?.after||0;
    const kwTags = (r.keywordsToAdd||[]).map(k=>`<span class="jmai-tag tip">+ ${esc(k)}</span>`).join('');
    const suggestions = (r.suggestions||[]).map((s,i)=>`
      <div class="jmai-rewrite-item">
        <div style="font-size:9px;color:#505080;font-family:monospace;margin-bottom:6px;text-transform:uppercase;letter-spacing:.8px">Suggestion ${i+1}</div>
        <div style="font-size:9px;color:#ef4444;font-family:monospace;margin-bottom:4px;letter-spacing:.5px">BEFORE</div>
        <div class="jmai-rewrite-before">${esc(s.before||'')}</div>
        <div style="font-size:9px;color:#10b981;font-family:monospace;margin:7px 0 4px;letter-spacing:.5px">AFTER — OPTIMIZED</div>
        <div class="jmai-rewrite-after">${esc(s.after||'')}</div>
        <div class="jmai-rewrite-why">💡 ${esc(s.why||'')}</div>
      </div>`).join('');

    panel('rewrite').innerHTML = `
      <div class="jmai-card">
        <div class="jmai-card-hd blue">📈 ATS Score Projection</div>
        <div style="display:flex;align-items:center;gap:12px;padding:8px 0">
          <div style="text-align:center;flex:1">
            <div style="font-size:28px;font-weight:900;color:#ef4444;font-family:monospace">${before}%</div>
            <div style="font-size:9px;color:#505080;font-family:monospace;text-transform:uppercase">Current</div>
          </div>
          <div style="font-size:20px;color:#505080">→</div>
          <div style="text-align:center;flex:1">
            <div style="font-size:28px;font-weight:900;color:#10b981;font-family:monospace">${after}%</div>
            <div style="font-size:9px;color:#505080;font-family:monospace;text-transform:uppercase">After Tailoring</div>
          </div>
          <div style="text-align:center;flex:1">
            <div style="font-size:28px;font-weight:900;color:#06b6d4;font-family:monospace">+${Math.max(0,after-before)}%</div>
            <div style="font-size:9px;color:#505080;font-family:monospace;text-transform:uppercase">Improvement</div>
          </div>
        </div>
      </div>

      ${kwTags?`<div class="jmai-card"><div class="jmai-card-hd cyan">🔑 Keywords to Add</div><div class="jmai-tags">${kwTags}</div></div>`:''}

      <div class="jmai-card">
        <div class="jmai-card-hd green">✍️ Bullet Point Rewrites</div>
        ${suggestions}
      </div>

      <button class="jmai-btn primary" id="jmai-goto-cover2">✉️ Now Generate Cover Letter</button>`;

    document.getElementById('jmai-goto-cover2').onclick = () => { openSidebar('cover'); maybeRenderCover(); };
  }

  // ── Render: Cover Letter tab ──────────────────────────────────────────────
  function maybeRenderCover() {
    if (!currentJob) return;
    const cached = coverCache.get(currentJob.id);
    const analysis = matchCache.get(currentJob.id);
    if (cached) { renderCover(cached); return; }
    if (!analysis) { panel('cover').innerHTML = `<div class="jmai-empty"><div class="jmai-empty-icon">📊</div>Go to Match tab first</div>`; return; }
    showLoading('cover', 'Writing your personalized cover letter…');
    runCoverLetter(currentJob, analysis).then(t => { coverCache.set(currentJob.id, t); renderCover(t); }).catch(e => { panel('cover').innerHTML = `<div class="jmai-empty"><div class="jmai-empty-icon">⚠️</div>${esc(e.message)}</div>`; });
  }

  function renderCover(text) {
    panel('cover').innerHTML = `
      <div style="font-size:10px;color:#505080;font-family:monospace;margin-bottom:10px;padding-bottom:10px;border-bottom:1px solid #191928">
        Tailored for: <strong style="color:#a0a0c0">${esc(currentJob?.title||'')} @ ${esc(currentJob?.company||'')}</strong>
      </div>
      <div class="jmai-cl-box" id="jmai-cl-text">${esc(text)}</div>
      <div class="jmai-btn-row" style="margin-top:10px">
        <button class="jmai-btn primary" id="jmai-copy-cl">📋 Copy Letter</button>
        <button class="jmai-btn secondary" id="jmai-regen-cl">🔄 Regenerate</button>
      </div>`;

    document.getElementById('jmai-copy-cl').onclick = () => {
      navigator.clipboard.writeText(text).then(() => {
        const b = document.getElementById('jmai-copy-cl');
        b.textContent = '✅ Copied!';
        setTimeout(() => { if(b) b.textContent = '📋 Copy Letter'; }, 2000);
      });
    };
    document.getElementById('jmai-regen-cl').onclick = () => {
      coverCache.delete(currentJob?.id);
      maybeRenderCover();
    };
  }

  // ── Render: Tracker tab ───────────────────────────────────────────────────
  function renderTracker() {
    const p = panel('tracker'); if (!p) return;
    if (!trackedJobs.length) { p.innerHTML = `<div class="jmai-empty"><div class="jmai-empty-icon">📋</div>No saved jobs yet.<br/>Click 🔖 Save on any job listing.</div>`; return; }

    const counts = {Saved:0,Applied:0,Interview:0,Offer:0,Rejected:0};
    trackedJobs.forEach(j => { if(counts[j.status]!==undefined) counts[j.status]++; });

    const stats = Object.entries(counts).map(([k,v])=>`<div class="jmai-tstat"><div class="jmai-tstat-val">${v}</div><div class="jmai-tstat-lbl">${k}</div></div>`).join('');
    const STATUSES = ['Saved','Applied','Interview','Offer','Rejected'];

    const cards = trackedJobs.map(j=>`
      <div class="jmai-job-card status-${(j.status||'saved').toLowerCase()}" data-id="${esc(j.id)}">
        <div class="jmai-job-title">${esc(j.title)}</div>
        <div class="jmai-job-company">${esc(j.company||'')}</div>
        ${j.score?`<div class="jmai-job-score">⚡ ${j.score}% match</div>`:''}
        <div class="jmai-status-pills">
          ${STATUSES.map(s=>`<button class="jmai-spill ${j.status===s?'active':''}" data-jid="${esc(j.id)}" data-s="${s}">${s}</button>`).join('')}
        </div>
      </div>`).join('');

    p.innerHTML = `<div style="padding:14px"><div class="jmai-tracker-stats">${stats}</div>${cards}</div>`;

    p.querySelectorAll('.jmai-spill').forEach(btn => {
      btn.onclick = async () => {
        const id = btn.dataset.jid, status = btn.dataset.s;
        await chrome.runtime.sendMessage({ type: 'UPDATE_JOB_STATUS', id, status });
        trackedJobs = trackedJobs.map(j => j.id===id?{...j,status}:j);
        renderTracker();
      };
    });
  }

  // ── Save job ──────────────────────────────────────────────────────────────
  async function saveCurrentJob() {
    if (!currentJob) return;
    const a = matchCache.get(currentJob.id);
    const res = await chrome.runtime.sendMessage({ type: 'TRACK_JOB', job: { ...currentJob, score: a?.overallScore||null, url: location.href } });
    if (res?.ok) {
      const b = sidebar.querySelector('#jmai-save');
      b.textContent = '✅ Saved';
      setTimeout(() => { b.textContent = '🔖 Save'; }, 2000);
    }
  }

  // ── Keyword highlighting ──────────────────────────────────────────────────
  function highlightKW(a) {
    const el = getDescEl(); if (!el) return;
    el.querySelectorAll('.jmai-kw-match,.jmai-kw-missing').forEach(n => n.replaceWith(n.textContent));
    const matched = (a.matchedSkills||[]).map(s=>s.toLowerCase());
    const missing = (a.missingSkills||[]).map(s=>s.toLowerCase());
    walkText(el, node => {
      let txt = node.textContent, changed = false, result = txt;
      for(const kw of matched){ const re=new RegExp(`\\b(${escRe(kw)})\\b`,'gi'); if(re.test(result)){result=result.replace(re,'<mark class="jmai-kw-match">$1</mark>');changed=true;} }
      for(const kw of missing){ const re=new RegExp(`\\b(${escRe(kw)})\\b`,'gi'); if(re.test(result)){result=result.replace(re,'<mark class="jmai-kw-missing">$1</mark>');changed=true;} }
      if(changed){ const span=document.createElement('span'); span.innerHTML=result; node.parentNode.replaceChild(span,node); }
    });
  }
  function walkText(el, fn) {
    const nodes=[];
    const w=document.createTreeWalker(el,NodeFilter.SHOW_TEXT,{acceptNode:n=>{
      if(!n.textContent.trim())return NodeFilter.FILTER_REJECT;
      if(['SCRIPT','STYLE','MARK'].includes(n.parentNode?.tagName))return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    }});
    while(w.nextNode())nodes.push(w.currentNode);
    nodes.forEach(fn);
  }

  // ── Observer ──────────────────────────────────────────────────────────────
  function observe() {
    new MutationObserver(()=>badgeAll()).observe(document.body,{childList:true,subtree:true});
    let lastUrl=location.href;
    setInterval(()=>{ if(location.href!==lastUrl){lastUrl=location.href;setTimeout(badgeAll,800);} },500);
  }

  // ── Utils ─────────────────────────────────────────────────────────────────
  const sleep  = ms => new Promise(r=>setTimeout(r,ms));
  const esc    = s  => String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  const escRe  = s  => s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');

  init();
})();
