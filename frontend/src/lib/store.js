
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { useSyncExternalStore } from "react";

export const useAuthStore = create(
  persist(
    (set, get) => ({
      user: null,
      token: null,
      isAuthenticated: false,

      setAuth: (user, token) => {
        set({ user, token, isAuthenticated: true });
      },

      logout: () => {
        set({ user: null, token: null, isAuthenticated: false });
        if (typeof window !== "undefined") {
          // Remove the legacy duplicate values; Zustand is the source of truth.
          localStorage.removeItem("token");
          localStorage.removeItem("user");
          useAuthStore.persist.clearStorage();
        }
      },

      updateUser: (userData) => {
        if (get().user) set({ user: { ...get().user, ...userData } });
      },
    }),
    {
      name: "auth-storage",
    },
  ),
);

export const useThemeStore = create(
  persist(
    (set, get) => ({
      theme: "light",
      toggleTheme: () =>
        set((state) => {
          const newTheme = state.theme === "light" ? "dark" : "light";
          if (typeof window !== "undefined") {
            if (newTheme === "dark") {
              document.documentElement.classList.add("dark");
            } else {
              document.documentElement.classList.remove("dark");
            }
            localStorage.setItem(
              "theme-storage",
              JSON.stringify({ state: { theme: newTheme } }),
            );
          }
          return { theme: newTheme };
        }),
      setTheme: (theme) => {
        set({ theme });
        if (typeof window !== "undefined") {
          if (theme === "dark") {
            document.documentElement.classList.add("dark");
          } else {
            document.documentElement.classList.remove("dark");
          }
          localStorage.setItem(
            "theme-storage",
            JSON.stringify({ state: { theme } }),
          );
        }
      },
    }),
    {
      name: "theme-storage",
      onRehydrateStorage: () => (state) => {
        if (typeof window !== "undefined") {
          const theme = state?.theme || "light";
          if (theme === "dark") {
            document.documentElement.classList.add("dark");
          } else {
            document.documentElement.classList.remove("dark");
          }
        }
      },
    },
  ),
);

function subscribeToHydration(notify) {
  const persistence = useAuthStore.persist;
  const offStart = persistence?.onHydrate(notify);
  const offFinish = persistence?.onFinishHydration(notify);
  return () => { offStart?.(); offFinish?.(); };
}

export function useAuthReady() {
  return useSyncExternalStore(subscribeToHydration, () => useAuthStore.persist?.hasHydrated() ?? true, () => false);
}
