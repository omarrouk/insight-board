import axios from "axios";
import { useAuthStore } from "./store";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api";
const apiClient = axios.create({ baseURL: API_URL });

apiClient.interceptors.request.use((config) => {
  if (config.sessionRequired) {
    config.sessionToken = useAuthStore.getState().token;
    if (config.sessionToken) config.headers.Authorization = `Bearer ${config.sessionToken}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const auth = useAuthStore.getState();
    if (error.response?.status === 401 && error.config?.sessionToken &&
        error.config.sessionToken === auth.token) {
      auth.logout();
    }
    return Promise.reject(error);
  },
);

export const authAPI = {
  register: (data) => apiClient.post("/auth/register", data),
  login: (data) => apiClient.post("/auth/login", data),
};

export const newsAPI = {
  getNews: (params, signal) => apiClient.get("/news", { params, signal }),
  searchNews: (query, params, signal) =>
    apiClient.get("/news/search", { params: { q: query, ...params }, signal }),
  getSummary: (data) => apiClient.post("/news/summary", data),
};

const session = { sessionRequired: true };
export const userAPI = {
  getFavorites: (signal) => apiClient.get("/user/favorites", { ...session, signal }),
  addFavorite: (data) => apiClient.post("/user/favorites", data, session),
  removeFavorite: (articleId) => apiClient.delete(`/user/favorites/${articleId}`, session),
  updatePreferences: (data) => apiClient.put("/user/preferences", data, session),
  getProfile: (signal) => apiClient.get("/user/profile", { ...session, signal }),
  updateProfile: (data) => apiClient.put("/user/profile", data, session),
};
