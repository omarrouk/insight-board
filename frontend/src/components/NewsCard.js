"use client";

import { useState } from "react";
import {
  formatRelativeTime,
  getCategoryColor,
} from "@/lib/utils";
import { FiHeart, FiExternalLink, FiClock, FiZap } from "react-icons/fi";
import Image from "next/image";
import { newsAPI } from "@/lib/api";

export default function NewsCard({
  article,
  onFavoriteToggle,
  isFavorited = false,
}) {
  const [imageError, setImageError] = useState(false);
  const [summary, setSummary] = useState(null);
  const [summaryState, setSummaryState] = useState("idle");

  const requestSummary = async () => {
    if (summaryState === "loading" || !article.articleId) return;
    setSummaryState("loading");
    try {
      const { data } = await newsAPI.getSummary({ articleIds: [article.articleId] });
      const text = data?.data?.summaries?.[article.articleId];
      if (typeof text === "string" && text.trim()) {
        setSummary(text);
        setSummaryState("ready");
        return;
      }
    } catch {
      // Keep the article and its layout intact if summaries are unavailable.
    }
    setSummaryState("unavailable");
  };

  const handleImageError = () => {
    setImageError(true);
  };

  return (
    <div className="card min-w-0 overflow-hidden hover:shadow-lg transition-all duration-300 animate-slide-up">
      {/* Image */}
      <div className="relative h-44 sm:h-48 -mx-6 -mt-6 mb-4 rounded-t-xl overflow-hidden bg-gradient-to-br from-blue-400 to-purple-600">
        {article.urlToImage && !imageError ? (
          <Image
            src={article.urlToImage}
            alt={article.title}
            fill
            className="object-cover"
            onError={handleImageError}
            sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-white text-2xl font-bold">
            {article.source?.name || "News"}
          </div>
        )}

        {/* Favorite Button */}
        {onFavoriteToggle && (
          <button
            onClick={() => onFavoriteToggle(article)}
            className="absolute top-3 right-3 p-2 rounded-full bg-white/90 dark:bg-dark-card/90 backdrop-blur-sm hover:scale-110 transition-transform"
            aria-label={
              isFavorited ? "Remove from favorites" : "Add to favorites"
            }
          >
            <FiHeart
              className={`w-5 h-5 ${
                isFavorited
                  ? "fill-red-500 text-red-500"
                  : "text-gray-700 dark:text-gray-300"
              }`}
            />
          </button>
        )}
      </div>

      {/* Content */}
      <div className="space-y-3">
        {/* Meta Info */}
        <div className="flex items-center justify-between gap-2">
          <span
            className={`category-badge max-w-[52%] truncate ${getCategoryColor(article.category)}`}
          >
            {article.source?.name || article.category || "News"}
          </span>
          <span className="flex shrink-0 items-center gap-1 text-xs text-gray-500 dark:text-gray-400">
            <FiClock className="w-4 h-4" />
            {formatRelativeTime(article.publishedAt)}
          </span>
        </div>

        {/* Title */}
        <h3 className="text-xl font-semibold text-gray-900 dark:text-gray-100 h-14 line-clamp-2 break-words">
          {article.title}
        </h3>

        {/* Provider description and summary look different and keep separate space. */}
        <p className="h-[4.5rem] text-gray-700 dark:text-gray-300 line-clamp-3 break-words">
          {article.description}
        </p>

        <section aria-label="AI Summary" aria-busy={summaryState === "loading"} className="h-32 rounded-lg border-l-4 border-blue-500 bg-blue-50 p-3 dark:bg-blue-900/20">
          <div className="flex h-5 items-start justify-between gap-2 text-xs font-semibold text-blue-700 dark:text-blue-300">
            <span>AI Summary</span>
            {summaryState === "ready" && <span aria-hidden="true">Scroll to read ↓</span>}
          </div>
          {summaryState === "ready" ? (
            <div aria-label="Summary text" tabIndex={0} className="h-[5.25rem] overflow-y-auto overscroll-contain break-words pr-2 text-sm leading-[1.25rem] text-gray-700 dark:text-gray-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600">
              {summary}
            </div>
          ) : (
            <div className="flex h-[5.25rem] flex-col items-center justify-center gap-1 text-center" aria-live="polite">
              {summaryState === "loading" ? (
                <p className="text-sm text-gray-700 dark:text-gray-300">Summarizing…</p>
              ) : (
                <>
                  {summaryState === "unavailable" && <p className="text-xs text-gray-700 dark:text-gray-300">Summary not available.</p>}
                  <button type="button" disabled={!article.articleId} className="btn-primary inline-flex min-h-11 items-center justify-center gap-2 text-sm disabled:opacity-60" onClick={requestSummary}>
                    <FiZap aria-hidden="true" /> {summaryState === "unavailable" ? "Try again" : "Summarize article"}
                  </button>
                </>
              )}
            </div>
          )}
        </section>

        {/* Read More Link */}
        <a
          href={article.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 text-primary-600 dark:text-primary-400 hover:text-primary-700 dark:hover:text-primary-300 font-medium"
        >
          Read full article
          <FiExternalLink className="w-4 h-4" />
        </a>
      </div>
    </div>
  );
}
