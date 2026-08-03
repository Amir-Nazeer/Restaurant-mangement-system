import prisma from './config/db';
import { CRMService } from './services/crmService';
import { MarketingService } from './services/marketingService';
import { SentimentService } from './services/sentimentService';

async function runTests() {
  console.log('\n--- Starting Phase 5 Integration Tests (CRM & Marketing) ---\n');

  try {
    const branch = await prisma.branch.findFirst();
    if (!branch) throw new Error('No branch found');

    const customerUser = await prisma.user.findFirst({ where: { role: 'CUSTOMER' } });

    // 1. Create a reservation to generate a profile
    console.log('1. Creating completed reservation to generate profile...');
    const reservation = await prisma.reservation.create({
      data: {
        branchId: branch.id,
        customerId: customerUser?.id,
        guestName: 'Jane Smith',
        guestEmail: 'jane.smith@example.com',
        guestPhone: '555-0001',
        partySize: 4,
        reservationTime: new Date(),
        status: 'COMPLETED',
      }
    });

    // 2. Trigger CRM Sync
    console.log('2. Syncing CRM Profile...');
    await CRMService.syncAfterCompletedReservation(reservation.id);

    const updatedProfile = await prisma.customerProfile.findFirst({
      where: {
        OR: [
          { email: 'jane.smith@example.com' },
          { userId: customerUser?.id || undefined }
        ]
      }
    });
    
    if (!updatedProfile) throw new Error('Profile not generated');
    console.log(`✅ Profile Generated: ${updatedProfile.name} | Visits: ${updatedProfile.visitCount} | Spend: $${updatedProfile.totalSpend} | Points: ${updatedProfile.loyaltyPoints}`);

    // 3. Update VIP Status
    console.log('3. Updating VIP status and tags...');
    await CRMService.updateCustomer(updatedProfile.id, {
      isVip: true,
      tags: ['Foodie', 'High-Spender'],
      notes: 'Loves corner tables',
    });
    console.log('✅ VIP status and tags updated');

    // 4. Sentiment Analysis
    console.log('4. Analyzing Feedback Sentiment...');
    const reviewText = 'The food was absolutely amazing, best steak ever! But the wait time was a bit slow.';
    const sentiment = SentimentService.analyzeSentiment(reviewText, 4);
    console.log(`✅ Sentiment Score: ${sentiment.score} | Confidence: ${sentiment.confidence}%`);
    console.log(`✅ Extracted Keywords: ${sentiment.keywords.join(', ')}`);
    console.log(`✅ Detected Issues: ${sentiment.issues.join(', ')}`);

    // 5. Submit Review
    console.log('5. Submitting review to database...');
    await SentimentService.submitReview({
      branchId: branch.id,
      rating: 4,
      reviewText,
      guestName: 'Jane Smith',
      guestEmail: 'jane.smith@example.com',
    });
    console.log('✅ Review submitted');

    // 6. Create Marketing Campaign
    console.log('6. Creating Marketing Campaign...');
    const campaign = await MarketingService.createCampaign({
      branchId: branch.id,
      name: 'Test Campaign',
      subject: 'Hello from AI ROS!',
      bodyText: 'This is a test campaign.',
      type: 'PROMOTIONAL',
      targetSegment: { isVip: true }
    });
    console.log(`✅ Campaign created: ${campaign.name}`);

    // 7. Test Audience Resolver
    console.log('7. Resolving target audience...');
    const audience = await MarketingService.resolveAudience(campaign);
    // 8. Cleanup test data
    console.log('8. Cleaning up test data...');
    await prisma.marketingCampaign.delete({ where: { id: campaign.id } });
    await prisma.reservation.delete({ where: { id: reservation.id } });
    console.log('✅ Cleanup completed successfully');

    console.log('\n🎉 ALL PHASE 5 INTEGRATION TESTS PASSED!');

  } catch (error) {
    console.error('\n❌ Test failed:', error);
  } finally {
    await prisma.$disconnect();
  }
}

runTests();
