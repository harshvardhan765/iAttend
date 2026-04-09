# 🚀 iAttend Master Run Guide

This guide explains EXACTLY how to get your entire application—both the frontend UI and the backend data scraper—running locally on your computer with zero issues.

---

## ⭐️ The Quickest Way (One-Click Start)
I have built the backend so that it **automatically serves your frontend website**. You do not need confusing separate servers!

1. Open your `iAttend` folder in File Explorer.
2. Double-click the **`start_iAttend.bat`** file.
3. This single file does everything for you:
   - It installs required packages
   - It runs the backend on port 3001
   - It automatically opens your web browser to `http://localhost:3001`

**That's it! As long as that black command window is open, your site is fully operational.**

---

## 🛠️ The Manual Way (For Developers)

If you are inside an editor like VSCode and want to run it through standard prompts instead of the batch file, simply do this:

### 1. Start the Unified Server
Open your terminal at the root `iAttend` directory (where this file is located) and type these commands:

```bash
cd backend
npm install
npm start
```
*(Note: If your terminal is already inside `backend`, just run `npm start`.)*

### 2. View the App
Once the terminal says **`iAttend server running on http://localhost:3001`**, simply open your web browser and go to:

👉 **[http://localhost:3001](http://localhost:3001)**

Because we configured the server.js to merge the two layers, visiting this local link gives you the fully functional frontend communicating seamlessly with the running backend. No more CORS errors, no more timeouts!
