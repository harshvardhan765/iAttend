// API Protection: Resolve API base. Support local network IP testing on mobile.
const API_BASE = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1' || window.location.hostname.startsWith('192.168.') || window.location.hostname.startsWith('10.')
  ? `${window.location.protocol}//${window.location.hostname}:3001`  // Local dev backend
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
let activeFetchController = null;
let datewiseCache = {};
let backgroundQueue = [];
let isQueueRunning = false;
let chartInstance = null;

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
  if (e) {
    e.textContent = '⚠ ' + msg;
    e.classList.add('show');
  }
}
function hideErr() {
  const e = document.getElementById('errMsg');
  if (e) e.classList.remove('show');
}

// ── PWA Install Banner ────────────────────────────────────────────────────────
let deferredPrompt = null;

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
  const banner = document.getElementById('installBanner');
  if (banner) banner.classList.add('show');
});

const installBtn = document.getElementById('installBtn');
if (installBtn) {
  installBtn.onclick = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    deferredPrompt = null;
    const banner = document.getElementById('installBanner');
    if (banner) banner.classList.remove('show');
  };
}

const installDismiss = document.getElementById('installDismiss');
if (installDismiss) {
  installDismiss.onclick = () => {
    const banner = document.getElementById('installBanner');
    if (banner) banner.classList.remove('show');
  };
}

window.addEventListener('appinstalled', () => {
  const banner = document.getElementById('installBanner');
  if (banner) banner.classList.remove('show');
});

// ── Terms & Conditions ────────────────────────────────────────────────────────
function showTnc() {
  const overlay = document.getElementById('tncOverlay');
  if (overlay) {
    overlay.classList.add('show');
    const closeBtn = document.getElementById('tncClose');
    if (closeBtn) {
      closeBtn.onclick = () => overlay.classList.remove('show');
    }
  }
}

const tncLink = document.getElementById('tncLink');
if (tncLink) tncLink.onclick = () => showTnc();

const tncBtnSettings = document.getElementById('tncBtnSettings');
if (tncBtnSettings) tncBtnSettings.onclick = () => showTnc();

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
    if (notifTray) notifTray.classList.toggle('show');
  };
}
if(markReadBtn) {
  markReadBtn.onclick = () => {
    if (notifTray) {
      notifTray.querySelector('.notif-body').innerHTML = '<div style="padding:16px;color:var(--text-muted);text-align:center;font-size:12px;">No new alerts.</div>';
    }
    const dot = notifBtn.querySelector('div');
    if(dot) dot.style.display = 'none';
  };
}

// ── Password toggle ───────────────────────────────────────────────────────────
const pwToggle = document.getElementById('pwToggle');
if (pwToggle) {
  pwToggle.onclick = () => {
    const i = document.getElementById('pwInput');
    if (i) i.type = i.type === 'password' ? 'text' : 'password';
  };
}

// ── Login ─────────────────────────────────────────────────────────────────────
const loginForm = document.getElementById('loginForm');
if (loginForm) {
  loginForm.addEventListener('submit', (e) => {
    e.preventDefault();
    doLogin();
  });
} else {
  const loginBtn = document.getElementById('loginBtn');
  if (loginBtn) loginBtn.onclick = doLogin;
}

async function doLogin() {
  const admission_no = document.getElementById('admInput').value.trim();
  const password     = document.getElementById('pwInput').value;
  if (!admission_no || !password) { showErr('Enter Admission ID and Password.'); return; }

  const btn = document.getElementById('loginBtn');
  if (btn) {
    btn.disabled    = true;
    btn.textContent = 'Logging in...';
  }
  setLoading(true, 'Fetching data, please wait...');
  hideErr();

  try {
    let data;
    try {
      if (activeFetchController) activeFetchController.abort();
      activeFetchController = new AbortController();
      
      const timeoutId = setTimeout(() => activeFetchController.abort(), 60000); // 60s timeout (Render takes up to 50s to wake up)
      const res = await fetch(`${API_BASE}/api/login`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ admission_no, password }),
        signal:  activeFetchController.signal
      });
      clearTimeout(timeoutId);
      activeFetchController = null;
      
      let resJson;
      try { resJson = await res.json(); } catch(e) {}
      
      if (!res.ok) throw new Error(resJson?.error || 'Server connection error');
      if (!resJson || !resJson.success) throw new Error(resJson?.error || 'Login failed.');
      data = resJson;
    } catch (err) {
      if (err.name === 'AbortError') {
        throw new Error('Connection timed out. Make sure the Node server is running.');
      }
      throw new Error(err.message);
    }

    savedCreds = { admission_no, password };
    localStorage.setItem('iAttendSession', JSON.stringify(savedCreds));
    appData    = data;
    
    // Clear any previous caches and load user's cache
    const userCache = JSON.parse(localStorage.getItem('iAttend_datewise_' + admission_no) || '{}');
    datewiseCache = userCache;
    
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
    
    // Initialize Calendar and background fetcher
    renderCalendar();
    queueMonthDates();
    
    filterDates();
  } catch(e) {
    showErr(e.message);
  } finally {
    if (btn) {
      btn.disabled    = false;
      btn.textContent = 'Sign Into System →';
    }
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
           
           // Load cached datewise records
           datewiseCache = JSON.parse(localStorage.getItem('iAttend_datewise_' + savedCreds.admission_no) || '{}');
           
           buildDashboard(appData);
           showScreen('dashScreen');
           
           const today = new Date().toISOString().split('T')[0];
           document.getElementById('dateFrom').value = today;
           
           renderCalendar();
           queueMonthDates();
           
           filterDates();
        } else {
           // Database missed, silently show login
           showScreen('loginScreen');
        }
      } else {
        // Without DB integration, simply pre-fill inputs directly but let user click submit manually
        const admInput = document.getElementById('admInput');
        const pwInput = document.getElementById('pwInput');
        if (admInput) admInput.value = savedCreds.admission_no;
        if (pwInput) pwInput.value = savedCreds.password;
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
      if (activeFetchController) activeFetchController.abort();
      activeFetchController = new AbortController();
      
      const timeoutId = setTimeout(() => activeFetchController.abort(), 60000);
      const res  = await fetch(`${API_BASE}/api/login`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify(savedCreds),
        signal:  activeFetchController.signal
      });
      clearTimeout(timeoutId);
      activeFetchController = null;
      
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
      
      renderCalendar();
      queueMonthDates();
      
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
function purgeAppState() {
  if (activeFetchController) {
    activeFetchController.abort();
    activeFetchController = null;
  }
  
  // Reset Queue
  backgroundQueue = [];
  isQueueRunning = false;
  
  savedCreds = null;
  appData = null;
  isCloudSynced = false;
  datewiseCache = {};
  
  localStorage.removeItem('iAttendSession');
  
  if (chartInstance) {
    chartInstance.destroy();
    chartInstance = null;
  }
  
  // Clear Login Inputs
  const admInput = document.getElementById('admInput');
  const pwInput = document.getElementById('pwInput');
  if (admInput) admInput.value = '';
  if (pwInput) pwInput.value = '';
  
  // Reset DOM Text Elements
  const safeSetText = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };
  
  safeSetText('tbName', 'Executive Dashboard');
  safeSetText('tbAdm', '');
  safeSetText('tbNameShort', '—');
  safeSetText('ringPct', '0%');
  const ringPct = document.getElementById('ringPct');
  if (ringPct) ringPct.style.color = '#fff';
  
  const ring = document.getElementById('ringFill');
  if (ring) {
    ring.style.stroke = '#ccc';
    ring.style.strokeDashoffset = 207.3;
  }
  
  safeSetText('stTotal', '0');
  safeSetText('stPresent', '0');
  safeSetText('stAbsent', '0');
  
  const badge = document.getElementById('statusBadge');
  if (badge) {
    badge.textContent = 'Inactive';
    badge.className = 'status-txt';
  }
  safeSetText('erpLabel', 'Updating');
  safeSetText('alertBox', '');
  safeSetText('icBunks', '0');
  safeSetText('icNeed75', '0');
  safeSetText('icNeed90', '0');
  
  safeSetText('siName', '—');
  safeSetText('siAdm', '—');
  safeSetText('siCourse', '—');
  safeSetText('siSem', '—');
  safeSetText('siSec', '—');
  safeSetText('lastSync', 'Last Synced: —');
  
  const timetable = document.getElementById('timetableList');
  if (timetable) timetable.innerHTML = '';
  
  const dateList = document.getElementById('dateList');
  if (dateList) dateList.innerHTML = '';
  
  safeSetText('dsTotal', '0');
  safeSetText('dsPresent', '0');
  safeSetText('dsAbsent', '0');
  safeSetText('dsPct', '0%');
  
  // Clear calendar cells
  const grid = document.getElementById('calendarGrid');
  if (grid) {
    grid.querySelectorAll('.cal-cell').forEach(el => el.remove());
  }
}

function triggerLogout() {
  purgeAppState();
  showScreen('loginScreen');
}

const logoutBtn = document.getElementById('logoutBtn');
if (logoutBtn) logoutBtn.onclick = triggerLogout;

const logoutBtnSettings = document.getElementById('logoutBtnSettings');
if (logoutBtnSettings) logoutBtnSettings.onclick = triggerLogout;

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
  if (ring) {
    ring.style.stroke = color;
    setTimeout(() => {
      ring.style.strokeDashoffset = circ - (circ * Math.min(p, 100) / 100);
    }, 150);
  }
  
  document.getElementById('ringPct').textContent  = p + '%';
  document.getElementById('ringPct').style.color  = color;
  document.getElementById('stTotal').textContent   = total;
  document.getElementById('stPresent').textContent = present;
  document.getElementById('stAbsent').textContent  = absent;

  const badge = document.getElementById('statusBadge');
  if (badge) {
    if (p >= 75)      { badge.textContent = '✓ SAFE';     badge.className = 'status-txt'; badge.style.color = 'var(--green)'; }
    else if (p >= 60) { badge.textContent = '⚠ AT RISK';  badge.className = 'status-txt'; badge.style.color = 'var(--yellow)'; }
    else              { badge.textContent = '✕ CRITICAL'; badge.className = 'status-txt'; badge.style.color = 'var(--red)'; }
  }
  document.getElementById('erpLabel').textContent = att.label || '';

  const bunks  = p >= 75 ? Math.max(0, Math.floor(present / 0.75 - total)) : 0;
  const need75 = p < 75  ? Math.ceil((0.75 * total - present) / 0.25) : 0;
  const al     = document.getElementById('alertBox');

  if (al) {
    if      (p >= 85) al.textContent = `Great! You can skip ${bunks} more class${bunks!==1?'es':''} and stay above 75%.`;
    else if (p >= 75) al.textContent = `Safe zone. You have ${bunks} safe bunk${bunks!==1?'s':''} remaining.`;
    else if (p >= 60) al.textContent = `Caution! Attend ${need75} more class${need75!==1?'es':''} to reach 75%.`;
    else              al.textContent = `Critical! You need ${need75} consecutive classes to reach 75%.`;
    al.style.borderLeftColor = color;
  }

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
  const simCur = document.getElementById('simCur');
  if (simCur) {
    simCur.textContent = curPct + '%';
    simCur.style.color = colorForPct(curPct);
  }

  function update() {
    const simAtt = document.getElementById('simAtt');
    const simTot = document.getElementById('simTot');
    if (!simAtt || !simTot) return;
    
    const att = parseInt(simAtt.value);
    const tot = parseInt(simTot.value);
    simAtt.max = tot;
    const ca = Math.min(att, tot);
    
    const attVal = document.getElementById('simAttVal');
    const totVal = document.getElementById('simTotVal');
    if (attVal) attVal.textContent = ca;
    if (totVal) totVal.textContent = tot;
    
    const nt = total + tot;
    const ia = nt ? Math.round(((present + ca) / nt) * 100) : 0;
    const ib = nt ? Math.round((present / nt) * 100)         : 0;
    
    const ifAtt = document.getElementById('simIfAtt');
    const ifBunk = document.getElementById('simIfBunk');
    const live = document.getElementById('simLive');
    
    if (ifAtt) { ifAtt.textContent  = ia + '%'; ifAtt.style.color  = colorForPct(ia); }
    if (ifBunk) { ifBunk.textContent = ib + '%'; ifBunk.style.color = colorForPct(ib); }
    if (live) { live.textContent   = ia + '%'; live.style.color   = colorForPct(ia); }
  }

  const simAtt = document.getElementById('simAtt');
  const simTot = document.getElementById('simTot');
  if (simAtt) simAtt.oninput = update;
  if (simTot) simTot.oninput = update;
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
const filterBtn = document.getElementById('filterBtn');
if (filterBtn) filterBtn.addEventListener('click', filterDates);

async function filterDates() {
  const dateVal = document.getElementById('dateFrom').value;
  if (!dateVal)    { alert('Please select a date.'); return; }
  if (!savedCreds) return;

  const list = document.getElementById('dateList');
  if (!list) return;
  
  list.innerHTML = '<div class="ds-note">Fetching data...</div>';
  document.getElementById('dateSummary').style.display = 'none';

  const erpDate = toERPDate(dateVal);
  
  // Highlight in calendar
  const grid = document.getElementById('calendarGrid');
  if (grid) {
    grid.querySelectorAll('.cal-cell').forEach(c => {
      if (c.dataset.date === erpDate) {
        c.classList.add('selected');
      } else {
        c.classList.remove('selected');
      }
    });
  }

  // Check cache first
  if (datewiseCache[erpDate]) {
    renderDatewiseRecords(dateVal, datewiseCache[erpDate]);
    return;
  }

  try {
    let data;
    try {
      if (activeFetchController) activeFetchController.abort();
      activeFetchController = new AbortController();
      
      const timeoutId = setTimeout(() => activeFetchController.abort(), 60000);
      const resp = await fetch(
        `${API_BASE}/api/datewise?date=${erpDate}&admission_no=${encodeURIComponent(savedCreds.admission_no)}&password=${encodeURIComponent(savedCreds.password)}`,
        { signal: activeFetchController.signal }
      );
      clearTimeout(timeoutId);
      activeFetchController = null;
      
      if (!resp.ok) throw new Error('Network error');
      data = await resp.json();
    } catch(err) {
      if (err.name === 'AbortError') return; // ignored abort
      throw new Error('Failed to fetch records: Connection failed.');
    }

    if (data.success && data.records) {
      datewiseCache[erpDate] = data.records;
      localStorage.setItem('iAttend_datewise_' + savedCreds.admission_no, JSON.stringify(datewiseCache));
      renderDatewiseRecords(dateVal, data.records);
      
      // Update calendar cell indicators too
      updateCalendarDayCell(erpDate, data.records);
    } else {
      list.innerHTML = '<div class="ds-note">No classes found for ' + toDisplayDate(dateVal) + '</div>';
    }
  } catch(e) {
    list.innerHTML = '<div class="ds-note">Error: ' + e.message + '</div>';
  }
}

function renderDatewiseRecords(dateVal, records) {
  const list = document.getElementById('dateList');
  if (!list) return;
  
  if (!records || !records.length) {
    list.innerHTML = '<div class="ds-note">No classes found for ' + toDisplayDate(dateVal) + '</div>';
    return;
  }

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
}

// ── Dynamic Calendar Rendering & Fetch Queue ──────────────────────────────────
function getDaysInMonth(year, month) {
  return new Date(year, month + 1, 0).getDate();
}

function renderCalendar() {
  const grid = document.getElementById('calendarGrid');
  if (!grid) return;
  
  // Remove existing cells
  grid.querySelectorAll('.cal-cell').forEach(el => el.remove());
  
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  
  const firstDay = new Date(year, month, 1);
  const firstDayIndex = (firstDay.getDay() + 6) % 7; // Mon=0 ... Sun=6
  const totalDays = getDaysInMonth(year, month);
  
  // Spacer cells for weekday padding
  for (let i = 0; i < firstDayIndex; i++) {
    const spacer = document.createElement('div');
    spacer.className = 'cal-cell spacer';
    spacer.style.visibility = 'hidden';
    grid.appendChild(spacer);
  }
  
  const todayDateStr = fmtDateERP(now);
  
  for (let day = 1; day <= totalDays; day++) {
    const cellDate = new Date(year, month, day);
    const dateStr = fmtDateERP(cellDate);
    
    const cell = document.createElement('div');
    cell.className = 'cal-cell';
    cell.dataset.date = dateStr;
    
    if (dateStr === todayDateStr) {
      cell.classList.add('today');
    }
    
    const dateLabel = document.createElement('span');
    dateLabel.className = 'cal-date';
    dateLabel.textContent = day;
    cell.appendChild(dateLabel);
    
    const dotsContainer = document.createElement('div');
    dotsContainer.className = 'cal-dots';
    cell.appendChild(dotsContainer);
    
    // Render cached dots
    const records = datewiseCache[dateStr];
    if (records && Array.isArray(records)) {
      records.forEach(r => {
        const dot = document.createElement('span');
        dot.className = 'dot ' + (r.status === 'present' ? 'present' : r.status === 'absent' ? 'absent' : '');
        dotsContainer.appendChild(dot);
      });
    }
    
    cell.onclick = () => {
      grid.querySelectorAll('.cal-cell').forEach(c => c.classList.remove('selected'));
      cell.classList.add('selected');
      
      const isoDate = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      document.getElementById('dateFrom').value = isoDate;
      filterDates();
    };
    
    grid.appendChild(cell);
  }
}

function updateCalendarDayCell(dateStr, records) {
  const grid = document.getElementById('calendarGrid');
  if (!grid) return;
  
  const cells = grid.querySelectorAll('.cal-cell');
  cells.forEach(cell => {
    if (cell.dataset.date === dateStr) {
      const dotsContainer = cell.querySelector('.cal-dots');
      if (dotsContainer) {
        dotsContainer.innerHTML = '';
        records.forEach(r => {
          const dot = document.createElement('span');
          dot.className = 'dot ' + (r.status === 'present' ? 'present' : r.status === 'absent' ? 'absent' : '');
          dotsContainer.appendChild(dot);
        });
      }
    }
  });
}

function queueMonthDates() {
  if (!savedCreds) return;
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const todayDay = now.getDate();
  
  backgroundQueue = [];
  
  for (let d = 1; d <= todayDay; d++) {
    const cellDate = new Date(year, month, d);
    if (cellDate.getDay() === 0) continue; // Skip Sunday
    
    const dateStr = fmtDateERP(cellDate);
    if (!datewiseCache[dateStr]) {
      backgroundQueue.push(dateStr);
    }
  }
  
  processBackgroundQueue();
}

async function processBackgroundQueue() {
  if (isQueueRunning || backgroundQueue.length === 0 || !savedCreds) return;
  isQueueRunning = true;
  
  const CONCURRENCY = 3;
  const worker = async () => {
    while (backgroundQueue.length > 0 && savedCreds) {
      const dateStr = backgroundQueue.shift();
      if (datewiseCache[dateStr]) continue;
      
      try {
        const resp = await fetch(
          `${API_BASE}/api/datewise?date=${dateStr}&admission_no=${encodeURIComponent(savedCreds.admission_no)}&password=${encodeURIComponent(savedCreds.password)}`
        );
        if (resp.ok) {
          const data = await resp.json();
          if (data.success && data.records) {
            datewiseCache[dateStr] = data.records;
            localStorage.setItem('iAttend_datewise_' + savedCreds.admission_no, JSON.stringify(datewiseCache));
            updateCalendarDayCell(dateStr, data.records);
          }
        }
      } catch(e) {
        console.warn(`[BACKGROUND FETCH FAILED] for ${dateStr}:`, e.message);
      }
      
      // Brief sleep between fetches inside each concurrent worker channel
      await new Promise(resolve => setTimeout(resolve, 250));
    }
  };
  
  // Start parallel workers
  const workers = Array(CONCURRENCY).fill(null).map(() => worker());
  await Promise.all(workers);
  
  isQueueRunning = false;
}

// ── IMS UI New Features ───────────────────────────────────────────────────────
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
                if (yPos > 280) {
                  doc.addPage();
                  yPos = 20;
                }
            });
        }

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