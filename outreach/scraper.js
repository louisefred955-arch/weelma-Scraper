const puppeteer = require('puppeteer-extra');
const StealthPlugin = require('puppeteer-extra-plugin-stealth');
puppeteer.use(StealthPlugin());

const WEELMA_URL = 'https://weelma.us.ci';
const INGEST_SECRET = 'weelma_cron_9x7k2m4n6p7q8r3s5t1u';

const randomDelay = (min, max) => new Promise(r => setTimeout(r, Math.floor(Math.random() * (max - min + 1) + min) * 1000));

// THE FRANCHISE BLOCKLIST
const FRANCHISE_KEYWORDS = [
  "planet fitness", "equinox", "crunch", "anytime fitness", "la fitness", 
  "24 hour fitness", "gold's gym", "ymca", "new york sports club", "boston sports club",
  "mcdonald's", "starbucks", "subway", "burger king", "wendy's", "dunkin", 
  "domino's", "pizza hut", "kfc", "taco bell", "walmart", "target", "costco", 
  "marriott", "hilton", "holiday inn", "best western", "shell", "chevron", "7-eleven"
];

(async () => {
  let inputKeyword = process.argv[2];
  let targetsForToday = [];

  if (inputKeyword) {
    targetsForToday = inputKeyword.split(',').map(t => t.trim()).filter(t => t);
  } else {
    const now = new Date();
    const kenyaTime = new Date(now.getTime() + (3 * 60 * 60 * 1000));
    const dayOfWeek = kenyaTime.getUTCDay();

    console.log(`Fetching schedule for the last 3 days from Weelma...`);
    try {
      const res = await fetch(`${WEELMA_URL}/api/admin/scraper-schedule/active`, { headers: { 'Authorization': `Bearer ${INGEST_SECRET}` } });
      const data = await res.json();

      if (data.allSchedules) {
        const today = dayOfWeek;
        const yesterday = (today - 1 + 7) % 7;
        const twoDaysAgo = (today - 2 + 7) % 7;

        const catchUpTargets = data.allSchedules
          .filter(s => [today, yesterday, twoDaysAgo].includes(s.day_of_week))
          .map(s => s.targets)
          .join(',');

        if (catchUpTargets) {
           targetsForToday = catchUpTargets.split(',').map(t => t.trim()).filter(t => t);
        }
      }
    } catch (e) {
      console.error("Failed to fetch schedule:", e.message);
    }
  }

  if (targetsForToday.length === 0) {
    console.log("No targets scheduled for today. Exiting.");
    process.exit(0);
  }

  console.log(`🤖 Today's targets: ${targetsForToday.join(' | ')}`);
  
  const browser = await puppeteer.launch({ 
    headless: 'new', 
    executablePath: process.env.GITHUB_ACTIONS ? undefined : '/data/data/com.termux/files/usr/bin/chromium-browser',
    args: ['--no-sandbox', '--disable-setuid-sandbox'] 
  });
  
  let allLeadsToSend = [];

  for (const keyword of targetsForToday) {
    console.log(`\n🔍 Scraping: ${keyword}`);
    const page = await browser.newPage();
    await page.goto(`https://www.google.com/maps/search/${encodeURIComponent(keyword)}`, { waitUntil: 'networkidle2' });

    for (let i = 0; i < 45; i++) {
      await page.evaluate(() => {
        const elements = document.querySelectorAll('div[role="feed"] > div');
        if (elements.length > 0) elements[elements.length - 1].scrollIntoView();
      });
      await randomDelay(1, 3);
    }

    const basicResults = await page.evaluate(() => {
      const items = Array.from(document.querySelectorAll('div[role="feed"] > div'));
      return items.map(el => {
        const name = el.querySelector('.fontHeadlineSmall')?.textContent;
        const link = el.querySelector('a.hfpxzc')?.getAttribute('href');
        return { name, link };
      }).filter(x => x.name && x.link);
    });

    console.log(`✅ Found ${basicResults.length} businesses. Digging in...`);

    for (const biz of basicResults.slice(0, 200)) {
      try {
        // CHECK IF IT'S A FRANCHISE BEFORE SCRAPING
        const isFranchise = FRANCHISE_KEYWORDS.some(kw => biz.name.toLowerCase().includes(kw));
        if (isFranchise) {
          console.log(`   ⏭️ Skipped Franchise: ${biz.name}`);
          continue;
        }

        await page.goto(biz.link, { waitUntil: 'networkidle2', timeout: 15000 });
        await randomDelay(1, 3); // reduced delay to save time

        const details = await page.evaluate(() => {
          const ratingEl = document.querySelector('div.F7nice span[aria-hidden="true"]');
          const rating = ratingEl ? parseFloat(ratingEl.textContent) : null;
          const reviewsEl = document.querySelector('div.F7nice span[aria-label*="reviews"]');
          let reviews = 0;
          if (reviewsEl) reviews = parseInt(reviewsEl.getAttribute('aria-label').replace(/[^0-9]/g, ''));
          const phoneEl = document.querySelector('button[data-item-id^="phone:tel:"]');
          const phone = phoneEl ? phoneEl.getAttribute('data-item-id').replace('phone:tel:', '') : null;
          const websiteEl = document.querySelector('a[data-item-id="authority"]');
          const website = websiteEl ? websiteEl.getAttribute('href') : null;
          return { rating, reviews, phone, website };
        });

        if (details.rating >= 2.0 && details.rating <= 4.2) {
          allLeadsToSend.push({
            business_name: biz.name,
            rating: details.rating,
            reviews_count: details.reviews,
            phone: details.phone,
            website: details.website,
            location: keyword.split(' in ')[1] || 'Unknown',
            category: keyword.split(' in ')[0] || 'Unknown'
          });
          console.log(`   🎯 Added: ${biz.name} (${details.rating}⭐)`);
        }
      } catch (err) {
        // skip errors
      }
    }
    await page.close();
  }

  await browser.close();

  if (allLeadsToSend.length === 0) {
    console.log("No qualified leads found.");
    return;
  }

  console.log(`\n📤 Sending ${allLeadsToSend.length} total leads to Weelma...`);
  await fetch(`${WEELMA_URL}/api/admin/outreach/ingest`, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${INGEST_SECRET}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ leads: allLeadsToSend })
  });
  console.log(`🎉 Done!`);
})();
