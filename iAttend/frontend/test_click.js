const puppeteer = require('puppeteer');

(async () => {
  try {
    const browser = await puppeteer.launch();
    const page = await browser.newPage();
    
    page.on('console', msg => console.log('PAGE LOG:', msg.text()));
    page.on('pageerror', err => console.log('PAGE ERROR:', err.toString()));
    
    const htmlPath = 'file:///' + require('path').resolve('index.html').replace(/\\/g, '/');
    await page.goto(htmlPath, { waitUntil: 'load' });
    
    console.log("Clicking button...");
    await page.click('#loginBtn');
    
    // Wait a bit
    await new Promise(r => setTimeout(r, 1000));
    
    await browser.close();
  } catch (err) {
    console.error(err);
  }
})();
