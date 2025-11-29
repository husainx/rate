"use client";

import { motion, AnimatePresence } from "framer-motion";
import { CheckCircle2, XCircle, Info, AlertTriangle, X } from "lucide-react";
import { useEffect } from "react";

export type NotificationType = "success" | "error" | "info" | "warning";

export interface Notification {
  id: string;
  type: NotificationType;
  message: string;
  details?: string[];
  duration?: number; // Auto-dismiss duration in ms (0 = no auto-dismiss)
}

interface NotificationProps {
  notification: Notification;
  onDismiss: (id: string) => void;
}

const NotificationComponent = ({ notification, onDismiss }: NotificationProps) => {
  // Auto-dismiss if duration is set
  useEffect(() => {
    if (notification.duration && notification.duration > 0) {
      const timer = setTimeout(() => {
        onDismiss(notification.id);
      }, notification.duration);

      return () => clearTimeout(timer);
    }
  }, [notification.id, notification.duration, onDismiss]);

  const getIcon = () => {
    switch (notification.type) {
      case "success":
        return (
          <CheckCircle2 className="h-5 w-5 text-green-600 dark:text-green-400 flex-shrink-0 mt-0.5" />
        );
      case "error":
        return (
          <XCircle className="h-5 w-5 text-rose-600 dark:text-rose-400 flex-shrink-0 mt-0.5" />
        );
      case "info":
        return (
          <Info className="h-5 w-5 text-sky-600 dark:text-sky-400 flex-shrink-0 mt-0.5" />
        );
      case "warning":
        return (
          <AlertTriangle className="h-5 w-5 text-amber-600 dark:text-amber-400 flex-shrink-0 mt-0.5" />
        );
    }
  };

  const getStyles = () => {
    switch (notification.type) {
      case "success":
        return "border-green-500/50 bg-green-50/80 dark:bg-green-950/30";
      case "error":
        return "border-rose-500/50 bg-rose-50/80 dark:bg-rose-950/30";
      case "info":
        return "border-sky-500/50 bg-sky-50/80 dark:bg-sky-950/30";
      case "warning":
        return "border-amber-500/50 bg-amber-50/80 dark:bg-amber-950/30";
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 20, scale: 0.95 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 20, scale: 0.95 }}
      transition={{ duration: 0.2 }}
      className="min-w-[320px] max-w-[400px]"
    >
      <div
        className={`
          backdrop-blur-md bg-background/80 border rounded-lg shadow-xl
          ${getStyles()}
        `}
      >
        <div className="p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 flex-1">
              {getIcon()}
              <div className="flex-1 min-w-0">
                <div className="font-semibold text-sm mb-1">
                  {notification.message}
                </div>
                {notification.details && notification.details.length > 0 && (
                  <ul className="text-xs text-muted-foreground space-y-1 mt-2">
                    {notification.details.map((detail, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="text-muted-foreground/60">•</span>
                        <span>{detail}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
            <button
              onClick={() => onDismiss(notification.id)}
              className="flex-shrink-0 text-muted-foreground hover:text-foreground transition-colors"
              aria-label="Close notification"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </motion.div>
  );
};

export default NotificationComponent;
