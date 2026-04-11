// API Protection: Relative paths are used here so Netlify's _redirects or netlify.toml handles the proxying secretly.
// For local testing, ensure your live server/VS Code server runs on a port, and you have the Node backend running.
const API_BASE = window.location.origin.includes('localhost') || window.location.origin.includes('127.0.0.1') 
  ? 'http://localhost:3001'  // Local dev backend
  : ''; // Production Netlify (proxied via netlify.toml)

const SUPABASE_URL = window.ENV?.SUPABASE_URL || 'YOUR_SUPABASE_URL';
const SUPABASE_ANON_KEY = window.ENV?.SUPABASE_ANON_KEY || 'YOUR_SUPABASE_ANON_KEY';
let supabaseClient = null;
if (window.supabase && SUPABASE_URL.startsWith('http')) {
  supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
}

let savedCreds = null;
let appData    = null;
let isCloudSynced = false;

// ── Helpers ───────────────────────────────────────────────────────────────────
function pct(p,t) { return t ? Math.round((p/t)*100) : 0; }
function colorForPct(p) { return p>=75?'var(--green)':p>=60?'var(--yellow)':'var(--red)'; }

function setLoading(on, txt) {
  document.getElementById('loadingOverlay').classList.toggle('show', on);
  if (txt) document.getElementById('loadingTxt').textContent = txt;
}
function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(id).classList.add('active');
}
function showTab(name) {
  document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-tab').forEach(b => b.classList.remove('active'));
  document.getElementById('tab-' + name).classList.add('active');
  document.querySelector('[data-tab="' + name + '"]').classList.add('active');
}
function showErr(msg) {
  const e = document.getElementById('errMsg');
  e.textContent = '⚠ ' + msg;
  e.classList.add('show');
}
function hideErr() {
  document.getElementById('errMsg').classList.remove('show');
}

// ── PWA Install Banner ────────────────────────────────────────────────────────
let deferredPrompt = null;

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
  document.getElementById('installBanner').classList.add('show');
});

document.getElementById('installBtn').onclick = async () => {
  if (!deferredPrompt) return;
  deferredPrompt.prompt();
  const { outcome } = await deferredPrompt.userChoice;
  deferredPrompt = null;
  document.getElementById('installBanner').classList.remove('show');
};

document.getElementById('installDismiss').onclick = () => {
  document.getElementById('installBanner').classList.remove('show');
};

window.addEventListener('appinstalled', () => {
  document.getElementById('installBanner').classList.remove('show');
});

// ── Terms & Conditions ────────────────────────────────────────────────────────
function showTnc() {
  const overlay = document.getElementById('tncOverlay');
  overlay.classList.add('show');
  document.getElementById('tncClose').onclick = () => {
    overlay.classList.remove('show');
  };
}

document.getElementById('tncLink').onclick        = () => showTnc();
document.getElementById('tncBtnSettings').onclick = () => showTnc();

// ── Nav ───────────────────────────────────────────────────────────────────────
document.querySelectorAll('.nav-tab, .m-nav-item').forEach(btn =>
  btn.addEventListener('click', () => {
    if(btn.dataset.tab) showTab(btn.dataset.tab);
  })
);

// ── Topbar Actions ────────────────────────────────────────────────────────────
const topSettingsBtn = document.getElementById('topSettingsBtn');
const topProfileBtn  = document.getElementById('topProfileBtn');
if(topSettingsBtn) topSettingsBtn.onclick = () => showTab('settings');
if(topProfileBtn)  topProfileBtn.onclick  = () => showTab('settings');

const notifBtn    = document.getElementById('notifBtn');
const notifTray   = document.getElementById('notifTray');
const markReadBtn = document.getElementById('markReadBtn');

if(notifBtn) {
  notifBtn.onclick = () => {
    notifTray.classList.toggle('show');
  };
}
if(markReadBtn) {
  markReadBtn.onclick = () => {
    notifTray.innerHTML = '<div style="padding:16px;color:var(--text-muted);text-align:center;font-size:12px;">No new alerts.</div>';
    const dot = notifBtn.querySelector('div');
    if(dot) dot.style.display = 'none';
  };
}

// ── Password toggle ───────────────────────────────────────────────────────────
document.getElementById('pwToggle').onclick = () => {
  const i = document.getElementById('pwInput');
  i.type = i.type === 'password' ? 'text' : 'password';
};

// ── Login ─────────────────────────────────────────────────────────────────────
document.getElementById('loginBtn').onclick = doLogin;
['admInput','pwInput'].forEach(id =>
  document.getElementById(id).addEventListener('keydown', e => e.key === 'Enter' && doLogin())
);

async function doLogin() {
  const admission_no = document.getElementById('admInput').value.trim();
  const password     = document.getElementById('pwInput').value;
  if (!admission_no || !password) { showErr('Enter Admission ID and Password.'); return; }

  const btn = document.getElementById('loginBtn');
  btn.disabled    = true;
  btn.textContent = 'Logging in...';
  setLoading(true, 'Fetching data, please wait...');
  hideErr();

  try {
    let data;
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 60000); // 60s timeout (Render takes up to 50s to wake up)
      const res = await fetch(`${API_BASE}/api/login`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ admission_no, password }),
        signal:  controller.signal
      });
      clearTimeout(timeoutId);
      
      let resJson;
      try { resJson = await res.json(); } catch(e) {}
      
      if (!res.ok) throw new Error(resJson?.error || 'Server connection error');
      if (!resJson || !resJson.success) throw new Error(resJson?.error || 'Login failed.');
      data = resJson;
    } catch (err) {
      throw new Error('Connection to backend failed. Make sure the Node server is running: ' + err.message);
    }

    savedCreds = { admission_no, password };
    localStorage.setItem('iAttendSession', JSON.stringify(savedCreds));
    appData    = data;
    
    // Sync to Cloud DB
    if (supabaseClient && SUPABASE_URL !== 'YOUR_SUPABASE_URL') {
      try {
        const { error } = await supabaseClient.from('attendance_logs').upsert({
          admission_no: savedCreds.admission_no,
          data: data,
          updated_at: new Date().toISOString()
        });
        if (!error) isCloudSynced = true;
      } catch (err) { console.warn("Supabase Sync Failed", err); }
    }

    buildDashboard(data);
    showScreen('dashScreen');

    const today = new Date().toISOString().split('T')[0];
    document.getElementById('dateFrom').value = today;
    filterDates();
  } catch(e) {
    showErr(e.message);
  } finally {
    btn.disabled    = false;
    btn.textContent = 'Login';
    setLoading(false);
  }
}

// ── Component Mount / Auto Fetch Logic ────────────────────────────────────────
window.addEventListener('DOMContentLoaded', async () => {
  const sess = localStorage.getItem('iAttendSession');
  if (sess) {
    try {
      savedCreds = JSON.parse(sess);
      if (supabaseClient && SUPABASE_URL !== 'YOUR_SUPABASE_URL') {
        const { data, error } = await supabaseClient
          .from('attendance_logs')
          .select('data')
          .eq('admission_no', savedCreds.admission_no)
          .single();
          
        if (data && data.data && !error) {
           appData = data.data;
           appData.isOffline = true; // Local load flag
           isCloudSynced = true; // DB connected
           buildDashboard(appData);
           showScreen('dashScreen');
           const today = new Date().toISOString().split('T')[0];
           document.getElementById('dateFrom').value = today;
           filterDates();
        } else {
           // Database missed, silently show login
           showScreen('loginScreen');
        }
      } else {
        // Without DB integration, simply use API directly
        document.getElementById('admInput').value = savedCreds.admission_no;
        document.getElementById('pwInput').value = savedCreds.password;
        doLogin(); 
      }
    } catch(e) { console.warn(e); }
  }
});

// ── Refresh ───────────────────────────────────────────────────────────────────
async function doRefresh() {
  if (!savedCreds) return;
  setLoading(true, 'Refreshing...');
  try {
    let data;
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 60000);
      const res  = await fetch(`${API_BASE}/api/login`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify(savedCreds),
        signal:  controller.signal
      });
      clearTimeout(timeoutId);
      if (!res.ok) throw new Error('Network error');
      data = await res.json();
    } catch(err) {
      console.error('[REFRESH ERROR]', err.message);
      throw new Error('Could not refresh data: Connection failed.');
    }
    if (data.success) {
      appData = data;
      
      // Update DB on Refresh (Sync)
      if (supabaseClient && SUPABASE_URL !== 'YOUR_SUPABASE_URL') {
        const { error } = await supabaseClient.from('attendance_logs').upsert({
          admission_no: savedCreds.admission_no,
          data: data,
          updated_at: new Date().toISOString()
        });
        if (!error) isCloudSynced = true;
      }

      buildDashboard(data);
      const today = new Date().toISOString().split('T')[0];
      document.getElementById('dateFrom').value = today;
      filterDates();
    } else {
      console.warn('[REFRESH]', data.error);
    }
  } catch(e) {
    console.error('[REFRESH ERROR]', e.message);
  } finally {
    setLoading(false);
  }
}
document.getElementById('refreshBtn').onclick  = doRefresh;
document.getElementById('refreshBtnS').onclick = doRefresh;

// ── Logout ────────────────────────────────────────────────────────────────────
document.getElementById('logoutBtn').onclick = () => {
  savedCreds = null;
  appData    = null;
  isCloudSynced = false;
  localStorage.removeItem('iAttendSession');
  document.getElementById('admInput').value = '';
  document.getElementById('pwInput').value  = '';
  showScreen('loginScreen');
};

// ── Build Dashboard ───────────────────────────────────────────────────────────
function buildDashboard(data) {
  const s   = data.student    || {};
  const att = data.attendance || {};
  const total   = att.total   || 0;
  const present = att.present || 0;
  const absent  = att.absent  || (total - present);
  const p       = att.percentage || pct(present, total);

  let displayName = s.name || '—';
  if (isCloudSynced) {
    displayName += ' (Online Synced)';
  } else if (appData.isOffline) {
    displayName += ' (Offline Sync)';
  }
  
  document.getElementById('tbName').textContent = displayName;
  document.getElementById('tbAdm').textContent  = s.admission_no || '—';
  
  if (s.name) {
    const parts = s.name.split(' ').map(str => str.charAt(0).toUpperCase());
    document.getElementById('tbNameShort').textContent = parts.slice(0, 2).join('');
  } else {
    document.getElementById('tbNameShort').textContent = '—';
  }

  const circ  = 207.3;
  const color = colorForPct(p);
  const ring  = document.getElementById('ringFill');
  ring.style.stroke = color;
  setTimeout(() => {
    ring.style.strokeDashoffset = circ - (circ * Math.min(p, 100) / 100);
  }, 150);
  document.getElementById('ringPct').textContent  = p + '%';
  document.getElementById('ringPct').style.color  = color;
  document.getElementById('stTotal').textContent   = total;
  document.getElementById('stPresent').textContent = present;
  document.getElementById('stAbsent').textContent  = absent;

  const badge = document.getElementById('statusBadge');
  if (p >= 75)      { badge.textContent = '✓ SAFE';     badge.className = 'badge badge-safe'; }
  else if (p >= 60) { badge.textContent = '⚠ AT RISK';  badge.className = 'badge badge-risk'; }
  else              { badge.textContent = '✕ CRITICAL'; badge.className = 'badge badge-critical'; }
  document.getElementById('erpLabel').textContent = att.label || '';

  const bunks  = p >= 75 ? Math.max(0, Math.floor(present / 0.75 - total)) : 0;
  const need75 = p < 75  ? Math.ceil((0.75 * total - present) / 0.25) : 0;
  const al     = document.getElementById('alertBox');

  if      (p >= 85) al.textContent = `Great! You can skip ${bunks} more class${bunks!==1?'es':''} and stay above 75%.`;
  else if (p >= 75) al.textContent = `Safe zone. You have ${bunks} safe bunk${bunks!==1?'s':''} remaining.`;
  else if (p >= 60) al.textContent = `Caution! Attend ${need75} more class${need75!==1?'es':''} to reach 75%.`;
  else              al.textContent = `Critical! You need ${need75} consecutive classes to reach 75%.`;
  al.style.borderLeftColor = color;

  const need60 = p < 60 ? Math.ceil((0.60 * total - present) / 0.40) : 0;

  document.getElementById('icBunks').textContent     = p >= 75 ? bunks : 0;
  document.getElementById('icBunks').style.color     = p >= 75 ? 'var(--green)' : 'var(--red)';
  document.getElementById('icBunksDesc').textContent = p >= 75 ? 'Skip & stay ≥75%' : 'Below 75%, no bunks';

  document.getElementById('icNeed75').textContent     = p >= 75 ? '✓' : need75;
  document.getElementById('icNeed75').style.color     = p >= 75 ? 'var(--green)' : 'var(--yellow)';
  document.getElementById('icNeed75Desc').textContent = p >= 75 ? 'Already above 75%' : `${need75} classes needed`;

  document.getElementById('icNeed90').textContent     = p >= 60 ? '✓' : need60;
  document.getElementById('icNeed90').style.color     = p >= 60 ? 'var(--green)' : 'var(--blue)';
  document.getElementById('icNeed90Desc').textContent = p >= 60 ? 'Already above 60%' : `${need60} classes needed`;

  initSim(total, present, p);

  document.getElementById('siName').textContent   = s.name         || '—';
  document.getElementById('siAdm').textContent    = s.admission_no || '—';
  document.getElementById('siCourse').textContent = s.course       || '—';
  document.getElementById('siSem').textContent    = s.semester ? 'Sem ' + s.semester : '—';
  document.getElementById('siSec').textContent    = s.section      || '—';
  document.getElementById('lastSync').textContent = 'Last synced: ' + new Date(data.fetchedAt).toLocaleString('en-IN');
  
  // Init IMS features
  initNewFeatures();
}

// ── Scenario Simulator ────────────────────────────────────────────────────────
function initSim(total, present, curPct) {
  document.getElementById('simCur').textContent = curPct + '%';
  document.getElementById('simCur').style.color = colorForPct(curPct);

  function update() {
    const att = parseInt(document.getElementById('simAtt').value);
    const tot = parseInt(document.getElementById('simTot').value);
    document.getElementById('simAtt').max = tot;
    const ca = Math.min(att, tot);
    document.getElementById('simAttVal').textContent = ca;
    document.getElementById('simTotVal').textContent = tot;
    const nt = total + tot;
    const ia = nt ? Math.round(((present + ca) / nt) * 100) : 0;
    const ib = nt ? Math.round((present / nt) * 100)         : 0;
    document.getElementById('simIfAtt').textContent  = ia + '%';
    document.getElementById('simIfAtt').style.color  = colorForPct(ia);
    document.getElementById('simIfBunk').textContent = ib + '%';
    document.getElementById('simIfBunk').style.color = colorForPct(ib);
    document.getElementById('simLive').textContent   = ia + '%';
    document.getElementById('simLive').style.color   = colorForPct(ia);
  }

  document.getElementById('simAtt').oninput = update;
  document.getElementById('simTot').oninput = update;
  update();
}

// ── Date helpers ──────────────────────────────────────────────────────────────
function toERPDate(iso)     { const [y,m,d] = iso.split('-'); return `${d}-${m}-${y}`; }
function toDisplayDate(iso) {
  return new Date(iso + 'T00:00:00').toLocaleDateString('en-IN', {
    weekday: 'long', day: '2-digit', month: 'short', year: 'numeric',
  });
}

// ── Date-wise Attendance ──────────────────────────────────────────────────────
document.getElementById('filterBtn').addEventListener('click', filterDates);

async function filterDates() {
  const dateVal = document.getElementById('dateFrom').value;
  if (!dateVal)    { alert('Please select a date.'); return; }
  if (!savedCreds) return;

  const list = document.getElementById('dateList');
  list.innerHTML = '<div class="ds-note">Fetching data...</div>';
  document.getElementById('dateSummary').style.display = 'none';

  try {
    let data;
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 60000);
      const resp = await fetch(
        `${API_BASE}/api/datewise?date=${toERPDate(dateVal)}&admission_no=${encodeURIComponent(savedCreds.admission_no)}&password=${encodeURIComponent(savedCreds.password)}`,
        { signal: controller.signal }
      );
      clearTimeout(timeoutId);
      if (!resp.ok) throw new Error('Network error');
      data = await resp.json();
    } catch(err) {
      throw new Error('Failed to fetch records: Connection failed.');
    }

    if (!data.success || !data.records || !data.records.length) {
      list.innerHTML = '<div class="ds-note">No classes found for ' + toDisplayDate(dateVal) + '</div>';
      return;
    }

    const records  = data.records;
    const p        = records.filter(r => r.status === 'present').length;
    const a        = records.filter(r => r.status === 'absent').length;
    const eligible = p + a;
    const pv       = eligible > 0 ? Math.round((p / eligible) * 100) : 0;

    document.getElementById('dateSummary').style.display = 'flex';
    document.getElementById('dsTotal').textContent   = records.length;
    document.getElementById('dsPresent').textContent = p;
    document.getElementById('dsAbsent').textContent  = a;
    document.getElementById('dsPct').textContent     = eligible > 0 ? pv + '%' : '—';
    document.getElementById('dsPct').style.color     = eligible > 0 ? colorForPct(pv) : 'var(--muted)';

    list.innerHTML =
      `<div class="date-header">${toDisplayDate(dateVal)}</div>` +
      records.map(r => {
        const pillCls = r.status === 'present' ? 'ds-present' : r.status === 'absent' ? 'ds-absent' : 'ds-pending';
        const pillTxt = r.status === 'present' ? 'Present'    : r.status === 'absent' ? 'Absent'    : (r.attendence || 'Not Taken');
        return `<div class="date-item">
          <div class="date-left">
            <div class="date-day">${r.subject || '—'}</div>
            <div class="date-subj">${r.faculty || ''}${r.room ? ' · Room ' + r.room : ''}</div>
            ${r.code ? `<div class="date-subj" style="color:var(--accent);font-size:10px">${r.code}</div>` : ''}
          </div>
          <div class="date-status ${pillCls}">${pillTxt}</div>
        </div>`;
      }).join('');

  } catch(e) {
    list.innerHTML = '<div class="ds-note">Error: ' + e.message + '</div>';
  }
}

// ── IMS UI New Features ───────────────────────────────────────────────────────
let chartInstance = null;
function initNewFeatures() {
  // 1. Timetable 
  const tt = document.getElementById('timetableList');
  if(tt) {
    const mockLectures = [
      { time: '09:00 AM', subj: 'Data Structures', room: 'CS-201' },
      { time: '11:15 AM', subj: 'Machine Learning', room: 'Lab-3' },
      { time: '02:00 PM', subj: 'Software Engg', room: 'CS-104' }
    ];
    tt.innerHTML = mockLectures.map(l => `
      <tr>
        <td class="emp-cell">
          <div class="emp-avatar" style="border-radius:6px;width:32px;height:32px;background:var(--accent);display:flex;align-items:center;justify-content:center;color:#fff;font-weight:600;">${l.subj.charAt(0)}</div>
          <span class="emp-name">${l.subj}</span>
        </td>
        <td>${l.time}</td>
        <td>${l.room}</td>
        <td><span class="status-badge ontime">Verified</span></td>
      </tr>
    `).join('');
  }

  // 2. Check-In Button
  const btn = document.getElementById('checkinBtn');
  if(btn) {
    btn.onclick = () => {
      if(btn.classList.contains('success')) return;
      btn.innerHTML = `<div class="ci-icon">⌛</div><div class="ci-text">VERIFYING</div>`;
      setTimeout(() => {
        btn.classList.add('success');
        btn.innerHTML = `<div class="ci-icon">✅</div><div class="ci-text">SUCCESS</div>`;
        const al = document.getElementById('alertBox');
        if(al) {
          al.textContent = 'Smart Check-In Successful! Location verified.';
          al.style.borderLeftColor = 'var(--green)';
        }
      }, 1500);
    };
  }

  // 3. Analytics Chart (7-day trend)
  const ctxObj = document.getElementById('trendChart');
  if(ctxObj && window.Chart) {
    const ctx = ctxObj.getContext('2d');
    if(chartInstance) chartInstance.destroy(); // cleanup old

    const gradient = ctx.createLinearGradient(0, 0, 0, 200);
    gradient.addColorStop(0, 'rgba(29, 78, 216, 0.4)'); // IMS Blue fade
    gradient.addColorStop(1, 'rgba(29, 78, 216, 0.0)');

    chartInstance = new Chart(ctx, {
      type: 'line',
      data: {
        labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
        datasets: [{
          label: 'Attendance %',
          data: [65, 72, 80, 85, 90, 88, Math.min(100, Math.max(60, (appData.attendance?.percentage||80)))],
          borderColor: '#1D4ED8', /* IMS Blue */
          backgroundColor: gradient,
          borderWidth: 3,
          tension: 0.4,
          pointBackgroundColor: '#D4AF37', /* Royal Gold dots */
          pointBorderColor: '#000',
          pointRadius: 5,
          fill: true
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          y: { min: 0, max: 100, ticks: { padding: 10 }, grid: { color: 'rgba(255,255,255,0.05)' } },
          x: { grid: { display: false } }
        }
      }
    });
  }

}

// ── Developer Portal Logic ────────────────────────────────────────────────────
const devTriggerBtn = document.getElementById('devTriggerBtn');
const devOverlay    = document.getElementById('devOverlay');
const devAuthBox    = document.getElementById('devAuthBox');
const devContent    = document.getElementById('devContent');
const devPwInput    = document.getElementById('devPwInput');
const devLoginBtn   = document.getElementById('devLoginBtn');
const devCancelBtn  = document.getElementById('devCancelBtn');
const devExitBtn    = document.getElementById('devExitBtn');

if(devTriggerBtn) {
  devTriggerBtn.onclick = () => {
    requestAnimationFrame(() => {
      devOverlay.classList.add('show');
      devAuthBox.style.display = 'block';
      devContent.classList.remove('show');
      devPwInput.value = '';
    });
  };
}

if(devLoginBtn) {
  devLoginBtn.onclick = () => {
    if(devPwInput.value === 'helloIMS') {
      requestAnimationFrame(() => {
        devAuthBox.style.display = 'none';
        devContent.classList.add('show');
      });
    } else {
      alert("Unauthorized Access");
    }
  };
}

if(devCancelBtn) devCancelBtn.onclick = () => devOverlay.classList.remove('show');
if(devExitBtn)   devExitBtn.onclick   = () => devOverlay.classList.remove('show');

// ── Extra Tools Logic ─────────────────────────────────────────────────────────
// Shift planner and Analytics have been removed for a cleaner interface.

// ── PDF Export Logic ──────────────────────────────────────────────────────────
const exportPdfBtn = document.getElementById('exportPdfBtn');
if(exportPdfBtn) {
  exportPdfBtn.onclick = () => {
      if(typeof window.jspdf === 'undefined') {
        alert("Error: jsPDF library not loaded.");
        return;
      }
      try {
        const { jsPDF } = window.jspdf;
        const doc = new jsPDF();
        
        doc.setFont("helvetica", "bold");
        doc.setFontSize(18);
        doc.text("iAttend Logs Export", 20, 20);
        
        doc.setFont("helvetica", "normal");
        doc.setFontSize(12);
        doc.text(`Employee Name: ${appData?.student?.name || 'Unknown'}`, 20, 30);
        doc.text(`Export Date: ${new Date().toLocaleString()}`, 20, 40);

        // Grab mocked records from current UI state
        const records = document.querySelectorAll('.date-item');
        if(records.length === 0) {
            doc.text("No records found for the selected date.", 20, 50);
        } else {
            let yPos = 60;
            records.forEach((r, idx) => {
                const subjName = r.querySelector('.date-day')?.textContent || 'N/A';
                const status   = r.querySelector('.date-status')?.textContent || 'N/A';
                doc.text(`${idx+1}. ${subjName} - Status: ${status}`, 20, yPos);
                yPos += 10;
                // Add page break if running out of space
                if (yPos > 280) {
                  doc.addPage();
                  yPos = 20;
                }
            });
        }

        // Mobile fallback strategy
        const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
        if(isIOS) {
          window.open(doc.output('bloburl'), '_blank');
        } else {
          doc.save('iAttend_Report.pdf');
        }
      } catch (err) {
        alert("Failed to generate PDF: " + err.message);
      }
    };
}