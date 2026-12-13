"use client";

import { useState, useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { newsAPI, userAPI } from "@/lib/api";
import { useAuthReady, useAuthStore } from "@/lib/store";
import Header from "@/components/Header";
import NewsCard from "@/components/NewsCard";
import LoadingSpinner from "@/components/LoadingSpinner";
import { FiSearch, FiFilter } from "react-icons/fi";
import toast from "react-hot-toast";

const PAGE_SIZE = 10;
const MAX_PROVIDER_RESULTS = 1000;

const CATEGORIES = [
  { value: "", label: "All News" },
  { value: "technology", label: "Technology" },
  { value: "business", label: "Business" },
  { value: "science", label: "Science" },
  { value: "health", label: "Health" },
  { value: "entertainment", label: "Entertainment" },
  { value: "sports", label: "Sports" },
];

export default function DashboardPage() {
  const { isAuthenticated, user, token } = useAuthStore();
  const authReady = useAuthReady();
  const queryClient = useQueryClient();
  const favoriteKey = ["account", user?.id, "favorites"];
  const [selectedCategory, setSelectedCategory] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);

  // Debounce search
  useEffect(() => {
    const timer = setTimeout(() => {
      const query = searchQuery.trim();
      if (query !== debouncedSearch) {
        setPage(1);
        setDebouncedSearch(query);
      }
    }, 500);

    return () => clearTimeout(timer);
  }, [searchQuery, debouncedSearch]);

  // Fetch news
  const {
    data: newsData,
    isLoading,
    error,
    refetch,
  } = useQuery({
    queryKey: ["news", selectedCategory, debouncedSearch, page],
    queryFn: async ({ signal }) => {
      if (debouncedSearch) {
        const response = await newsAPI.searchNews(debouncedSearch, { page, limit: PAGE_SIZE }, signal);
        return response.data;
      } else {
        const params = { page, limit: PAGE_SIZE, ...(selectedCategory ? { category: selectedCategory } : {}) };
        const response = await newsAPI.getNews(params, signal);
        return response.data;
      }
    },
  });

  const articles = newsData?.data?.articles || [];
  const totalResults = newsData?.totalResults;
  const hasNext = articles.length === PAGE_SIZE && page * PAGE_SIZE < Math.min(
    Number.isFinite(totalResults) ? totalResults : MAX_PROVIDER_RESULTS,
    MAX_PROVIDER_RESULTS,
  );

  const changePage = (nextPage) => {
    setPage(nextPage);
    window.scrollTo({ top: 0, behavior: "instant" });
  };

  const { data: favorites = [] } = useQuery({
    queryKey: favoriteKey,
    queryFn: async ({ signal }) => (await userAPI.getFavorites(signal)).data.data.favorites,
    enabled: authReady && isAuthenticated && Boolean(user?.id),
  });

  const handleFavoriteToggle = async (article) => {
    if (!isAuthenticated) {
      toast.error("Please sign in to save favorites");
      return;
    }

    const isFavorited = favorites.some(
      (fav) => fav.articleId === article.articleId
    );

    try {
      if (isFavorited) {
        const response = await userAPI.removeFavorite(article.articleId);
        if (useAuthStore.getState().token !== token) return;
        queryClient.setQueryData(favoriteKey, response.data.data.favorites);
        toast.success("Removed from favorites");
      } else {
        const favoriteData = {
          articleId: article.articleId,
          title: article.title,
          url: article.url,
          source: article.source?.name || "Unknown",
        };
        const response = await userAPI.addFavorite(favoriteData);
        if (useAuthStore.getState().token !== token) return;
        queryClient.setQueryData(favoriteKey, response.data.data.favorites);
        toast.success("Added to favorites");
      }
      queryClient.invalidateQueries({ queryKey: ["account", user.id, "profile"] });
    } catch {
      toast.error("Failed to update favorites");
    }
  };

  const isFavorited = (articleId) => {
    return favorites.some((fav) => fav.articleId === articleId);
  };

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-dark-bg">
      <Header />

      <main className="container mx-auto px-4 py-8">
        {/* Page Header */}
        <div className="mb-8">
          <h1 className="text-4xl font-bold text-gray-900 dark:text-gray-100 mb-2">
            {debouncedSearch
              ? `Search Results for "${debouncedSearch}"`
              : "Latest News"}
          </h1>
          <p className="text-gray-600 dark:text-gray-400">
            Stay updated with AI-powered news summaries
          </p>
        </div>

        {/* Filters and Search */}
        <div className="mb-8 space-y-4">
          {/* Search Bar */}
          <div className="relative max-w-2xl">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
              <FiSearch className="h-5 w-5 text-gray-400" />
            </div>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search news..."
              className="input-field pl-10"
            />
          </div>

          {/* Category Filters */}
          <div className="flex items-center gap-3 overflow-x-auto pb-2">
            <FiFilter className="w-5 h-5 text-gray-600 dark:text-gray-400 flex-shrink-0" />
            {CATEGORIES.map((category) => (
              <button
                key={category.value}
                onClick={() => {
                  setPage(1);
                  setSelectedCategory(category.value);
                  setDebouncedSearch("");
                  setSearchQuery("");
                }}
                className={`category-badge flex-shrink-0 ${
                  selectedCategory === category.value
                    ? "bg-primary-600 text-white"
                    : "bg-gray-100 dark:bg-dark-card text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700"
                }`}
              >
                {category.label}
              </button>
            ))}
          </div>
        </div>

        {/* News Grid */}
        {isLoading ? (
          <LoadingSpinner size="lg" />
        ) : error ? (
          <div className="text-center py-12">
            <p className="text-red-600 dark:text-red-400 mb-4">
              Failed to load news. Please try again.
            </p>
            <button
              onClick={() => refetch()}
              className="btn-primary"
            >
              Retry
            </button>
          </div>
        ) : articles.length === 0 ? (
          <div className="text-center py-12">
            <p className="text-gray-600 dark:text-gray-400 text-lg">
              No articles found. Try a different search or category.
            </p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {articles.map((article, index) => (
                <NewsCard
                  key={`${page}:${debouncedSearch}:${selectedCategory}:${article.articleId || index}`}
                  article={article}
                  onFavoriteToggle={handleFavoriteToggle}
                  isFavorited={isFavorited(article.articleId)}
                />
              ))}
            </div>

            {/* Results Info */}
            {newsData?.results && (
              <div className="mt-8 text-center text-gray-600 dark:text-gray-400">
                Showing {newsData.results} of{" "}
                {newsData.totalResults || newsData.results} articles
              </div>
            )}
          </>
        )}
        {(!isLoading && (!error && articles.length > 0 || page > 1)) && (
          <nav aria-label="News pages" className="mx-auto mt-6 grid max-w-md grid-cols-[1fr_auto_1fr] items-center gap-3">
            <button type="button" className="btn-secondary min-h-11 disabled:cursor-not-allowed disabled:opacity-60" disabled={page === 1} onClick={() => changePage(page - 1)}>
              <span aria-hidden="true">‹ </span>Previous
            </button>
            <span aria-live="polite" className="text-sm font-semibold">Page {page}</span>
            <button type="button" className="btn-secondary min-h-11 disabled:cursor-not-allowed disabled:opacity-60" disabled={!hasNext} onClick={() => changePage(page + 1)}>
              Next<span aria-hidden="true"> ›</span>
            </button>
          </nav>
        )}
      </main>
    </div>
  );
}
