<div align="center">

# ⚡ JobMatch AI PRO

**AI-powered Chrome extension that matches your resume to any job on LinkedIn & Glassdoor**

![Version](https://img.shields.io/badge/version-2.0.0-6366f1?style=flat-square)
![Manifest](https://img.shields.io/badge/manifest-v3-06b6d4?style=flat-square)
![License](https://img.shields.io/badge/license-MIT-10b981?style=flat-square)
![Platform](https://img.shields.io/badge/platform-Chrome%20%7C%20Edge-f59e0b?style=flat-square)

[Features](#features) · [Install](#installation) · [Setup](#setup) · [How It Works](#how-it-works) · [Cost](#cost)

</div>

---

## Features

| Feature | Description |
|---|---|
| **📊 Match Score** | AI-powered % match badge on every job card automatically |
| **🎯 Recruiter View** | Honest recruiter assessment of your candidacy for each role |
| **🤖 ATS Score** | How well your resume beats Applicant Tracking Systems |
| **✏️ Resume Tailor** | Before/after bullet rewrites + ATS score projection per job |
| **✉️ Cover Letter** | Personalized cover letter generated in seconds |
| **🎤 Interview Prep** | Likely interview topics based on the job description |
| **🔑 Keyword Gap** | Top missing keywords to add to beat ATS |
| **🟢 Keyword Highlight** | Visual highlighting of matched/missing skills in job descriptions |
| **📋 Job Tracker** | Save jobs and track: Saved → Applied → Interview → Offer → Rejected |

Works on **LinkedIn** and **Glassdoor**.

---

## Screenshots

> Add screenshots here after install — sidebar showing match score, tailor tab, cover letter

---

## Installation

### Step 1 — Download
```bash
git clone https://github.com/YOUR_USERNAME/jobmatch-ai-extension.git
```
Or download the ZIP from the [Releases](../../releases) page.

### Step 2 — Load in Chrome
1. Open Chrome and go to `chrome://extensions`
2. Enable **Developer Mode** (toggle in top-right)
3. Click **"Load unpacked"**
4. Select the `jobmatch-ai-extension` folder

The ⚡ icon will appear in your Chrome toolbar.

---

## Setup

### Get an Anthropic API Key (free)
1. Go to [console.anthropic.com](https://console.anthropic.com)
2. Sign up and verify your email
3. Go to **API Keys** → **Create Key**
4. Copy the key (starts with `sk-ant-...`)
5. Go to **Settings → Billing** → add $5 credit

> 💡 $5 = ~1,000 job analyses at ~$0.005 each

### Configure the Extension
1. Click the ⚡ icon in Chrome toolbar
2. Paste your **Anthropic API key**
3. Select your **target role** (or type a custom one)
4. **Paste your resume text** (recommended) or upload PDF
   - Open your resume in Word/Google Docs → Cmd+A → Cmd+C → paste
5. Click **"⚡ Analyze Resume →"**

That's it. Navigate to LinkedIn Jobs or Glassdoor and start seeing match scores.

---

## How It Works

```
Resume Text + Target Role
        ↓
   Claude AI (Haiku)
        ↓
  Structured Profile
  - Skills extracted
  - Years per tech
  - Certifications
  - Job history
        ↓
   You browse jobs
        ↓
  Click any listing
        ↓
  Claude AI matches
  job description vs
  your profile
        ↓
  4-tab sidebar opens:
  📊 Match  ✏️ Tailor  ✉️ Cover  📋 Tracker
```

### Tech Alias Intelligence
The AI understands that these are equivalent:
- `k8s` = `Kubernetes` = `EKS` = `GKE` = `AKS`
- `GCP` = `Google Cloud Platform` = `Google Cloud`
- `GitHub Actions` = `Jenkins` = `GitLab CI` = `CircleCI` (CI/CD tools)
- `Terraform` = `Pulumi` = `CDK` = `CloudFormation` (IaC)
- `Prometheus` = `Grafana` = `Datadog` = `CloudWatch` (Monitoring)

---

## Project Structure

```
jobmatch-ai-extension/
├── manifest.json          # Chrome Extension Manifest v3
├── background.js          # Service worker — Anthropic API proxy
├── content.js             # Injected into LinkedIn/Glassdoor pages
├── popup.html             # Extension popup UI
├── popup.js               # Popup logic — resume input & analysis
├── styles/
│   └── content.css        # Sidebar & badge styles
├── lib/
│   └── pdfparser.js       # Lightweight PDF text extractor (no CDN)
└── icons/
    ├── icon16.png
    ├── icon48.png
    └── icon128.png
```

---

## Cost

All AI calls go through **your own Anthropic API key** — no subscription, no middleman.

| Action | Approx. Cost |
|---|---|
| Analyze resume (one-time) | ~$0.003 |
| Per job match score | ~$0.004 |
| Resume tailoring suggestions | ~$0.003 |
| Cover letter generation | ~$0.002 |
| **100 full analyses** | **~$0.40** |

Uses `claude-haiku-4-5` for speed and cost efficiency.

---

## Privacy

- Your resume and API key are stored **locally in Chrome only** (`chrome.storage.local`)
- The only external call is to `api.anthropic.com` using **your own API key**
- No data is collected, logged, or sent anywhere else
- You can clear all data from `chrome://extensions` → JobMatch AI → Clear Storage

---

## Contributing

Pull requests welcome! Some ideas:
- [ ] Indeed.com support
- [ ] Salary range display
- [ ] LinkedIn Easy Apply autofill
- [ ] Export tracker as CSV
- [ ] Resume score history chart

```bash
git clone https://github.com/YOUR_USERNAME/jobmatch-ai-extension.git
cd jobmatch-ai-extension
# Load unpacked in chrome://extensions
# Make changes → reload extension
```

---

## License

MIT — see [LICENSE](LICENSE)

---

<div align="center">
Built with Claude AI · For job hunters who want an edge
</div>
