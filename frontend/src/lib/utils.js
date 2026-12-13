import { formatDistanceToNow } from "date-fns";

/**
 * Format date to relative time (e.g., "2 hours ago")
 */
export const formatRelativeTime = (date) => {
  try {
    return formatDistanceToNow(new Date(date), { addSuffix: true });
  } catch {
    return "Unknown date";
  }
};

/**
 * Get category color
 */
export const getCategoryColor = (category) => {
  const colors = {
    technology:
      "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300",
    business:
      "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300",
    science:
      "bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300",
    health: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300",
    entertainment:
      "bg-pink-100 text-pink-700 dark:bg-pink-900/30 dark:text-pink-300",
    sports:
      "bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-300",
    general: "bg-gray-100 text-gray-700 dark:bg-gray-900/30 dark:text-gray-300",
  };
  return colors[category?.toLowerCase()] || colors.general;
};

/**
 * Validate email format
 */
export const isValidEmail = (email) => {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
};

/**
 * Validate password strength
 */
export const isStrongPassword = (password) => {
  // At least 6 characters, 1 uppercase, 1 lowercase, 1 number
  const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{6,}$/;
  return passwordRegex.test(password) && new TextEncoder().encode(password).length <= 72;
};

/**
 * Handle API errors
 */
export const getErrorMessage = (error) => {
  if (error.response?.data?.message) {
    return error.response.data.message;
  }
  if (error.message) {
    return error.message;
  }
  return "An unexpected error occurred";
};
