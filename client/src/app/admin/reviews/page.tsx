"use client";

import { useEffect, useState } from 'react';
import { ReviewApi, ReviewRecord, ReviewSummary } from '@/lib/api/services';
import { Star, MessageSquareQuote, AlertCircle } from 'lucide-react';

const TOPIC_LABELS: Record<string, string> = {
  service_quality: 'Service Quality',
  staff_attitude: 'Staff Attitude',
  wait_time: 'Wait Time',
  cleanliness: 'Cleanliness',
  value_for_money: 'Value for Money',
  other: 'Other',
};

const SENTIMENT_LABELS = ['', 'Very Negative', 'Negative', 'Neutral', 'Positive', 'Very Positive'];

function StarRating({ rating }: { rating: number }) {
  return (
    <span className="flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map((i) => (
        <Star
          key={i}
          className={`w-3.5 h-3.5 ${
            i <= rating ? 'fill-[#252628] text-[#252628]' : 'text-[#252628]/25'
          }`}
        />
      ))}
    </span>
  );
}

export default function ReviewsPage() {
  const [reviews, setReviews] = useState<ReviewRecord[]>([]);
  const [summary, setSummary] = useState<ReviewSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function loadReviewsData() {
      try {
        setLoading(true);
        const [reviewsRes, summaryRes] = await Promise.all([
          ReviewApi.getReviews('hq'),
          ReviewApi.getSentimentSummary('hq'),
        ]);
        setReviews(reviewsRes.data ?? []);
        setSummary(summaryRes.data ?? null);
      } catch (err: unknown) {
        console.error('Failed to load reviews data:', err);
        setError(err instanceof Error ? err.message : 'Failed to load reviews');
      } finally {
        setLoading(false);
      }
    }
    loadReviewsData();
  }, []);

  const topicBreakdown: Record<string, number> = summary?.topicBreakdown ?? {};
  const totalTopics = Object.values(topicBreakdown).reduce((a, b) => a + (b as number), 0);

  if (loading) {
    return (
      <div className="space-y-6 max-w-6xl mx-auto animate-pulse">
        <div className="h-10 w-60 bg-[#252628]/10" />
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 bg-white/60 border border-[#252628]/20" />
          ))}
        </div>
        <div className="h-80 bg-white/60 border border-[#252628]/20" />
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="pb-6 border-b border-[#252628]/35">
        <p className="font-sans-label text-[10px] text-[#46443f] mb-1">
          Reputation &amp; Sentiment Analysis
        </p>
        <h1 className="font-serif-editorial text-4xl text-[#252628]">Guest Reviews</h1>
        <p className="font-serif-editorial text-lg text-[#46443f] mt-1">
          Customer feedback analysis, topic categorisation, and AI sentiment scores.
        </p>
      </div>

      {error && (
        <div className="p-4 bg-[#f4e6e6] text-[#7a2929] border border-[#7a2929]/40 flex items-center gap-3 text-xs font-sans">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {summary && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="bg-white border border-[#252628]/30 p-5">
            <p className="font-sans-label text-[9px] text-[#46443f] mb-1">Avg. AI Sentiment</p>
            <p className="font-serif-editorial text-3xl text-[#252628]">
              {summary.avgSentiment ? `${summary.avgSentiment} / 5` : '—'}
            </p>
          </div>
          <div className="bg-white border border-[#252628]/30 p-5">
            <p className="font-sans-label text-[9px] text-[#46443f] mb-1">Analysed Reviews</p>
            <p className="font-serif-editorial text-3xl text-[#252628]">
              {summary.totalAnalysed ?? reviews.length}
            </p>
          </div>
          {Object.entries(topicBreakdown)
            .sort(([, a], [, b]) => (b as number) - (a as number))
            .slice(0, 2)
            .map(([topic, count]) => (
              <div key={topic} className="bg-white border border-[#252628]/30 p-5">
                <p className="font-sans-label text-[9px] text-[#46443f] mb-1">
                  {TOPIC_LABELS[topic] ?? topic}
                </p>
                <p className="font-serif-editorial text-3xl text-[#252628]">
                  {totalTopics > 0 ? `${Math.round(((count as number) / totalTopics) * 100)}%` : '—'}
                </p>
              </div>
            ))}
        </div>
      )}

      <div className="bg-white border border-[#252628]/30 overflow-hidden">
        {reviews.length === 0 ? (
          <div className="p-16 text-center text-[#46443f]">
            <MessageSquareQuote className="w-10 h-10 mx-auto text-[#252628]/30 mb-3" />
            <p className="font-serif-editorial text-xl text-[#252628]">No customer reviews yet</p>
            <p className="font-sans text-xs mt-1">
              Verified reviews will appear here automatically with AI sentiment tags.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left font-sans">
              <thead className="bg-[#ece9e0] text-[#252628] font-sans-label text-[10px] border-b border-[#252628]/30">
                <tr>
                  <th className="px-6 py-4 font-semibold">Guest</th>
                  <th className="px-6 py-4 font-semibold">Rating</th>
                  <th className="px-6 py-4 font-semibold">Review Content</th>
                  <th className="px-6 py-4 font-semibold">AI Topic</th>
                  <th className="px-6 py-4 font-semibold">Sentiment</th>
                  <th className="px-6 py-4 font-semibold text-right">Source</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#252628]/15">
                {reviews.map((review) => (
                  <tr key={review.id} className="hover:bg-[#f7f5f0] transition-colors">
                    <td className="px-6 py-4 font-serif-editorial text-base text-[#252628] whitespace-nowrap">
                      {review.authorName}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <StarRating rating={review.rating} />
                    </td>
                    <td className="px-6 py-4 text-[#46443f] max-w-sm">
                      <p className="line-clamp-2">{review.content}</p>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <span className="font-sans-label text-[9px] px-2 py-0.5 bg-[#ece9e0] border border-[#252628]/30 text-[#252628]">
                        {review.aiTopic ? TOPIC_LABELS[review.aiTopic] ?? review.aiTopic : 'Pending'}
                      </span>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <span className="font-sans-label text-[9px] px-2 py-0.5 border border-[#252628]/30 bg-white text-[#252628]">
                        {review.aiSentiment ? SENTIMENT_LABELS[review.aiSentiment] : '—'}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-right whitespace-nowrap">
                      <span className="font-sans-label text-[9px] px-2 py-0.5 bg-[#252628] text-white">
                        {review.source ?? 'GOOGLE'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
