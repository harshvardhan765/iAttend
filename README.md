# iAttend — Executive Attendance Intelligence

A smart attendance tracker and scraper for college student portals. Logs into the real institutional ERP automatically, cleanses records, and serves live interactive insights with professional grade visuals and responsive mobile dashboard styling.

---

## 🌟 Premium Features

- **Live Login Authentication** — Logs in using secure Admission ID + Password directly to the ERP endpoint.
- **Session Caching Optimization** — Automatically caches session cookies for 5 minutes in memory, making refresh and multi-tab calls instant (<500ms).
- **Executive Overview Dashboard** — Interactive animated radial attendance ring, compliance indicator tags (Safe, At Risk, Critical), and status logs.
- **Smart Predictive Insights** — Computes exact allowable bunk counts, target classes needed for 75% compliance, and target classes needed for 60% compliance.
- **Scenario Simulator** — Dynamically adjust classes to simulate future attendance outcomes in real-time.
- **Interactive Calendar View** — Displays the current month with green (present) and red (absent) dots indicating detailed day logs.
- **Blazing Fast Async Background Fetching** — Fetches monthly historical data concurrently using 3 background worker channels with caching, reducing load times to under 2 seconds.
- **Data Log Exporter** — Generates complete corporate-style PDF reports of date logs using the integrated jsPDF library.
- **State Purge Security** — Deeply cleanses and resets all user credentials, memory states, DOM texts, charts, and calendars on logout.
- **Mobile First Compliance** — Layout automatically adapts to small screens with a tailored sticky mobile navigation bar and keyboard form submissions.

---

## 🛠️ Project Structure

```text
iAttend/
├── frontend/
│   ├── index.html        ← Beautiful Responsive App HTML
│   ├── style.css         ← Glassmorphic Indigo Cyber Styling
│   └── app.js            ← Client State Machine & Calendar Logic
├── backend/
│   ├── server.js         ← Scraper Express API Server (Optimized)
│   └── package.json      ← Dependencies & scripts
└── README.md
```

---

## 🚀 Setup & Launch (Local Dev)

### Requirements
*   Node.js (v18 or higher)
*   Web Browser

### Quick Startup (Batch File)
1. Open the project root folder.
2. Double-click the `start_iAttend.bat` file.
3. This launcher automatically installs packages, starts the server on port `3001`, and opens `http://localhost:3001` in your default browser.

### Manual Developer Startup
If you prefer running commands manually:
1. Open terminal at `iAttend/backend`:
   ```bash
   npm install
   npm start
   ```
2. Navigate your browser to:
   👉 **[http://localhost:3001](http://localhost:3001)**

---

## 🔐 Security & Compliance

*   **Zero Storage:** Credentials are held purely in ephemeral state variables and memory session cookies. They are never recorded or stored in a persistent remote database.
*   **Encrypted Channels:** All outgoing scrapes utilize TLS 1.3 protocol.
*   **Total Cleanse:** Logging out fully purges all browser caches, session states, local storages, and DOM nodes, preventing cross-session data leakage on shared systems.
