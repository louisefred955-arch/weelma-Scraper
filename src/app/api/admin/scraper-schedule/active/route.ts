import { NextResponse } from 'next/server';
import { executeQuery } from '@/lib/db';

export async function GET(request: Request) {
  try {
    const authHeader = request.headers.get('Authorization');
    if (authHeader !== `Bearer weelma_cron_9x7k2m4n6p7q8r3s5t1u`) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const res = await executeQuery('SELECT * FROM scraper_plan ORDER BY id ASC');
    
    return NextResponse.json({ allSchedules: res.rows });
  } catch (error: any) {
    console.error("Schedule API Error:", error.message);
    return NextResponse.json({ error: error.message, allSchedules: [] }, { status: 500 });
  }
}
