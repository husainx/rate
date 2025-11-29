"use client";

import { createContext, useContext, useState, useCallback, ReactNode } from "react";
import { AnimatePresence } from "framer-motion";
import NotificationComponent, {
  Notification,
  NotificationType,
} from "@/components/ui/notification";

interface NotificationContextType {
  showNotification: (
    type: NotificationType,
    message: string,
    details?: string[],
    duration?: number
  ) => void;
  showSuccess: (message: string, details?: string[], duration?: number) => void;
  showError: (message: string, details?: string[], duration?: number) => void;
  showInfo: (message: string, details?: string[], duration?: number) => void;
  showWarning: (message: string, details?: string[], duration?: number) => void;
}

const NotificationContext = createContext<NotificationContextType | undefined>(
  undefined
);

export function NotificationProvider({ children }: { children: ReactNode }) {
  const [notifications, setNotifications] = useState<Notification[]>([]);

  const showNotification = useCallback(
    (
      type: NotificationType,
      message: string,
      details?: string[],
      duration: number = 5000
    ) => {
      const id = `${Date.now()}-${Math.random()}`;
      const notification: Notification = {
        id,
        type,
        message,
        details,
        duration,
      };

      setNotifications((prev) => [...prev, notification]);
    },
    []
  );

  const showSuccess = useCallback(
    (message: string, details?: string[], duration?: number) => {
      showNotification("success", message, details, duration);
    },
    [showNotification]
  );

  const showError = useCallback(
    (message: string, details?: string[], duration?: number) => {
      showNotification("error", message, details, duration || 7000);
    },
    [showNotification]
  );

  const showInfo = useCallback(
    (message: string, details?: string[], duration?: number) => {
      showNotification("info", message, details, duration);
    },
    [showNotification]
  );

  const showWarning = useCallback(
    (message: string, details?: string[], duration?: number) => {
      showNotification("warning", message, details, duration || 6000);
    },
    [showNotification]
  );

  const dismissNotification = useCallback((id: string) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
  }, []);

  return (
    <NotificationContext.Provider
      value={{
        showNotification,
        showSuccess,
        showError,
        showInfo,
        showWarning,
      }}
    >
      {children}
      <div className="fixed right-6 bottom-6 z-50 flex flex-col-reverse gap-4 pointer-events-none">
        <AnimatePresence mode="popLayout">
          {notifications.map((notification, index) => (
            <div
              key={notification.id}
              className="pointer-events-auto"
              style={{
                marginBottom: index > 0 ? "1rem" : "0",
              }}
            >
              <NotificationComponent
                notification={notification}
                onDismiss={dismissNotification}
              />
            </div>
          ))}
        </AnimatePresence>
      </div>
    </NotificationContext.Provider>
  );
}

export function useNotification() {
  const context = useContext(NotificationContext);
  if (context === undefined) {
    throw new Error("useNotification must be used within a NotificationProvider");
  }
  return context;
}
