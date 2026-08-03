import prisma from '../config/db';

interface SentimentResult {
  score: 'Positive' | 'Neutral' | 'Negative';
  confidence: number;
  keywords: string[];
  issues: string[];
  suggestions: string[];
}

export class SentimentService {
  /**
   * Analyze sentiment of a review using rule-based NLP
   * (Can be upgraded to use OpenAI GPT-4 when API key is available)
   */
  static analyzeSentiment(text: string, rating: number): SentimentResult {
    const lowerText = text.toLowerCase();

    // Positive keyword patterns
    const positiveWords = [
      'amazing', 'excellent', 'fantastic', 'great', 'wonderful', 'love', 'perfect',
      'outstanding', 'superb', 'delicious', 'helpful', 'friendly', 'clean', 'fast',
      'recommend', 'impressed', 'happy', 'satisfied', 'best', 'top', 'quality',
      'professional', 'courteous', 'prompt', 'attentive', 'memorable', 'cozy', 'fresh',
    ];

    // Negative keyword patterns
    const negativeWords = [
      'terrible', 'awful', 'horrible', 'bad', 'worst', 'slow', 'cold', 'rude',
      'dirty', 'disgusting', 'disappointed', 'poor', 'unhappy', 'overpriced',
      'waited', 'ignored', 'burnt', 'stale', 'wrong', 'never', 'avoid', 'complaint',
      'noisy', 'unacceptable', 'mediocre', 'bland', 'inattentive', 'rushed', 'raw',
    ];

    // Issue pattern detection
    const issuePatterns: { pattern: RegExp; issue: string }[] = [
      { pattern: /wait(ed|ing)|slow service|took.*long/i, issue: 'Long wait times' },
      { pattern: /cold food|food.*cold/i, issue: 'Food served cold' },
      { pattern: /rude|impolite|disrespectful/i, issue: 'Staff attitude' },
      { pattern: /dirty|unclean|hygiene|mess/i, issue: 'Cleanliness concerns' },
      { pattern: /overpriced|expensive|not worth/i, issue: 'Value for money' },
      { pattern: /wrong order|incorrect|mistake/i, issue: 'Order accuracy' },
      { pattern: /noisy|loud|noise/i, issue: 'Noise levels' },
      { pattern: /parking|location|find/i, issue: 'Location/accessibility' },
    ];

    const foundPositive = positiveWords.filter(w => lowerText.includes(w));
    const foundNegative = negativeWords.filter(w => lowerText.includes(w));
    const foundIssues = issuePatterns.filter(p => p.pattern.test(lowerText)).map(p => p.issue);

    // Scoring: combine text analysis + star rating
    const textScore = foundPositive.length - foundNegative.length;
    const ratingScore = rating >= 4 ? 2 : rating >= 3 ? 0 : -2;
    const combinedScore = textScore + ratingScore;

    let sentiment: 'Positive' | 'Neutral' | 'Negative';
    let confidence: number;

    if (combinedScore >= 2) {
      sentiment = 'Positive';
      confidence = Math.min(95, 70 + foundPositive.length * 5);
    } else if (combinedScore <= -1) {
      sentiment = 'Negative';
      confidence = Math.min(95, 70 + foundNegative.length * 5);
    } else {
      sentiment = 'Neutral';
      confidence = 65;
    }

    // Extract positive keyword highlights
    const keywords = [
      ...foundPositive.slice(0, 3).map(w => `✅ ${w}`),
      ...foundNegative.slice(0, 3).map(w => `❌ ${w}`),
    ];

    // Generate suggestions for negative/neutral reviews
    const suggestions: string[] = [];
    if (foundIssues.includes('Long wait times')) suggestions.push('Consider streamlining table turnover process');
    if (foundIssues.includes('Staff attitude')) suggestions.push('Schedule staff customer service training');
    if (foundIssues.includes('Food served cold')) suggestions.push('Review kitchen-to-table delivery speed');
    if (foundIssues.includes('Cleanliness concerns')) suggestions.push('Increase cleaning frequency during peak hours');
    if (foundIssues.includes('Value for money')) suggestions.push('Consider introducing a value menu or happy hour');

    return { score: sentiment, confidence, keywords, issues: foundIssues, suggestions };
  }

  /**
   * Submit a feedback review and analyze sentiment
   */
  static async submitReview(data: {
    branchId: string;
    customerId?: string;
    guestName?: string;
    guestEmail?: string;
    reservationId?: string;
    rating: number;
    reviewText?: string;
  }) {
    const reviewText = data.reviewText || '';
    const sentiment = this.analyzeSentiment(reviewText, data.rating);

    const review = await prisma.feedbackReview.create({
      data: {
        branchId: data.branchId,
        customerId: data.customerId || null,
        guestName: data.guestName || null,
        guestEmail: data.guestEmail || null,
        reservationId: data.reservationId || null,
        rating: data.rating,
        reviewText: reviewText || null,
        sentimentScore: sentiment.score,
        sentimentDetail: JSON.stringify(sentiment),
      },
    });

    return { review, sentiment };
  }

  /**
   * Get sentiment dashboard for a branch
   */
  static async getBranchSentimentDashboard(branchId: string) {
    const reviews = await prisma.feedbackReview.findMany({
      where: { branchId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    const total = reviews.length;
    const positive = reviews.filter(r => r.sentimentScore === 'Positive').length;
    const neutral = reviews.filter(r => r.sentimentScore === 'Neutral').length;
    const negative = reviews.filter(r => r.sentimentScore === 'Negative').length;
    const avgRating = total > 0 ? reviews.reduce((sum, r) => sum + r.rating, 0) / total : 0;

    // Collect all issues
    const allIssues: string[] = [];
    reviews.forEach(r => {
      if (r.sentimentDetail) {
        try {
          const detail = JSON.parse(r.sentimentDetail);
          allIssues.push(...(detail.issues || []));
        } catch {}
      }
    });

    // Count issue frequency
    const issueFrequency: Record<string, number> = {};
    allIssues.forEach(issue => {
      issueFrequency[issue] = (issueFrequency[issue] || 0) + 1;
    });

    const topIssues = Object.entries(issueFrequency)
      .sort(([, a], [, b]) => b - a)
      .slice(0, 5)
      .map(([issue, count]) => ({ issue, count }));

    return {
      total,
      positive,
      neutral,
      negative,
      positivePercent: total > 0 ? Math.round((positive / total) * 100) : 0,
      avgRating: Math.round(avgRating * 10) / 10,
      topIssues,
      recentReviews: reviews.slice(0, 10),
    };
  }
}
