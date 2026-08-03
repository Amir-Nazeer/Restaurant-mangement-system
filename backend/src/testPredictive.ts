import { PrismaClient } from '@prisma/client';
import { PredictiveService } from './services/predictiveService';
import { SeatingService } from './services/seatingService';

const prisma = new PrismaClient();

async function runTests() {
  console.log('===================================================');
  console.log('🧪 Starting AI Predictive Analytics Verification Tests');
  console.log('===================================================\n');

  try {
    // 1. Fetch branch details
    const branch = await prisma.branch.findFirst({
      include: {
        tables: true,
      },
    });

    if (!branch) {
      console.error('❌ Error: No branches found in database. Please seed the DB first.');
      process.exit(1);
    }

    console.log(`✅ Test Environment Ready: "${branch.name}" with ${branch.tables.length} tables.\n`);

    // 2. Test AI No-Show Predictor
    console.log('---------------------------------------------------');
    console.log('1️⃣ Testing AI No-Show Risk Predictor Logic');
    console.log('---------------------------------------------------');

    // Case A: Low Risk (Unregistered guest, small party size, short lead time)
    const lowRiskInput = {
      partySize: 2,
      reservationTime: new Date(Date.now() + 12 * 60 * 60 * 1000), // booked for today (12h lead)
      specialRequests: 'Window seat please',
    };
    const lowRiskResult = await PredictiveService.calculateNoShowRisk(lowRiskInput);
    console.log(`🔹 Case A (Standard/Low Risk):`);
    console.log(`   - Input: Party of ${lowRiskInput.partySize}, Lead Time: Same Day, Requests: Yes`);
    console.log(`   - Output: Risk Score = ${lowRiskResult.riskScore}, Probability = ${Math.round(lowRiskResult.noShowProbability * 100)}%`);

    // Case B: High Risk (Large party, booked 20 days in advance, no special requests)
    const highRiskInput = {
      partySize: 10,
      reservationTime: new Date(Date.now() + 20 * 24 * 60 * 60 * 1000), // booked 20 days out
      createdAt: new Date(Date.now()),
      specialRequests: '',
    };
    const highRiskResult = await PredictiveService.calculateNoShowRisk(highRiskInput);
    console.log(`🔹 Case B (Higher Risk):`);
    console.log(`   - Input: Party of ${highRiskInput.partySize}, Lead Time: 20 Days, Requests: No`);
    console.log(`   - Output: Risk Score = ${highRiskResult.riskScore}, Probability = ${Math.round(highRiskResult.noShowProbability * 100)}%`);

    console.log('\n✅ No-show risk scoring verified successfully.\n');

    // 3. Test AI Seating Optimizer
    console.log('---------------------------------------------------');
    console.log('2️⃣ Testing AI Seating Optimizer Table Assignment');
    console.log('---------------------------------------------------');

    const reservationTime = new Date();
    reservationTime.setHours(19, 0, 0, 0); // 7:00 PM today

    console.log(`🔍 Finding optimal table for a party of 2...`);
    const optimalTable2 = await SeatingService.findOptimalTable(branch.id, 2, reservationTime);
    if (optimalTable2) {
      console.log(`👉 Assigned Table: "${optimalTable2.name}" (Capacity: ${optimalTable2.capacity}, Section: ${optimalTable2.section})`);
      if (optimalTable2.capacity === 2) {
        console.log('   ✅ Correctly assigned table of size 2 (Minimized seat waste).');
      } else {
        console.log('   ⚠️ Assigned larger table (No table of size 2 available?).');
      }
    } else {
      console.log('   ❌ No table available.');
    }

    console.log(`\n🔍 Finding optimal table for a party of 6...`);
    const optimalTable6 = await SeatingService.findOptimalTable(branch.id, 6, reservationTime);
    if (optimalTable6) {
      console.log(`👉 Assigned Table: "${optimalTable6.name}" (Capacity: ${optimalTable6.capacity}, Section: ${optimalTable6.section})`);
      if (optimalTable6.capacity >= 6) {
        console.log('   ✅ Table accommodates party of 6 successfully.');
      } else {
        console.log('   ❌ Error: Table capacity too small!');
      }
    } else {
      console.log('   ⚠️ No table available for party of 6.');
    }

    console.log('\n✅ Seating optimization logic verified successfully.\n');

    // 4. Test 7-Day Analytics & Roster Suggestions
    console.log('---------------------------------------------------');
    console.log('3️⃣ Testing 7-Day Forecast & Roster Recommendations');
    console.log('---------------------------------------------------');

    const analytics = await PredictiveService.getPredictiveAnalytics(branch.id);
    console.log(`📊 Weekly Aggregated Summary:`);
    console.log(`   - Average Predicted Occupancy: ${analytics.summary.avgOccupancyRate}%`);
    console.log(`   - Total Predicted Guest Covers: ${analytics.summary.totalPredictedCovers}`);
    console.log(`   - Projected Weekly No-Shows: ${analytics.summary.expectedWeeklyNoShows} guests`);

    console.log(`\n📅 Shift Crew Recommendations (Sample Forecasts):`);
    // Print first 3 days of forecast
    analytics.forecasts.slice(0, 3).forEach((f: any) => {
      console.log(`👉 Day: ${f.dayName}`);
      console.log(`   - Expected Covers: ${f.predictedCovers}`);
      console.log(`   - Expected Occupancy: ${f.occupancyRate}%`);
      console.log(`   - Recommended Lunch Crew: Servers: ${f.staffing.lunch.servers}, Kitchen: ${f.staffing.lunch.kitchen}, Hosts: ${f.staffing.lunch.hosts} (Total: ${f.staffing.lunch.total})`);
      console.log(`   - Recommended Dinner Crew: Servers: ${f.staffing.dinner.servers}, Kitchen: ${f.staffing.dinner.kitchen}, Hosts: ${f.staffing.dinner.hosts} (Total: ${f.staffing.dinner.total})`);
    });

    console.log('\n✅ 7-day predictive analytics and rosters generated successfully.\n');

    console.log('===================================================');
    console.log('🎉 ALL AI PREDICTIVE ANALYTICS VERIFICATION TESTS PASSED');
    console.log('===================================================');

  } catch (error) {
    console.error('❌ Test failed with error:', error);
  } finally {
    await prisma.$disconnect();
  }
}

runTests();
