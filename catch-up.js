const { execSync } = require('child_process');
const fs = require('fs');

const WEELMA_URL = 'https://weelma.us.ci';
const INGEST_SECRET = 'weelma_cron_9x7k2m4n6p7q8r3s5t1u';

const startId = parseInt(process.argv[2]) || 5;
const endId = parseInt(process.argv[3]) || 21;

async function run() {
  console.log(`🚀 RUNNING SAFE MODE CATCH-UP: Days ${startId} to ${endId}`);
  
  // Fetch all schedules from the API
  const res = await fetch(`${WEELMA_URL}/api/admin/scraper-schedule/active`, { 
    headers: { 'Authorization': `Bearer ${INGEST_SECRET}` } 
  });
  const data = await res.json();
  
  if (!data.allSchedules) {
      console.log("Failed to fetch schedule.");
      return;
  }

  const daysToScrape = data.allSchedules.filter(s => s.id >= startId && s.id <= endId);
  console.log(`Found ${daysToScrape.length} days to scrape.`);

  for (const row of daysToScrape) {
    console.log(`\n========================================`);
    console.log(`🔥 SCRAPING DAY ID: ${row.id}`);
    console.log(`Targets: ${row.targets}`);
    console.log(`========================================\n`);
    
    try {
      // Pass the targets directly to the scraper
      execSync(`node outreach/scraper.js "${row.targets}"`, { stdio: 'inherit' });
      
      console.log("😴 Sleeping for 20 seconds...");
      await new Promise(r => setTimeout(r, 20000));
      
    } catch (e) {
      console.error(`❌ Failed day ${row.id}: ${e.message}`);
    }
  }
  console.log('\n✅ CHUNK COMPLETE.');
}
run();
