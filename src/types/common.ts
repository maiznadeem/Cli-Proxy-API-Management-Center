/**
 * 通用类型定义
 */

export type Theme = 'light' | 'white' | 'dark' | 'auto';

export type Language = 'zh-CN' | 'zh-TW' | 'en' | 'ru' | 'vi' | 'ko' | 'tr';

export type NotificationType = 'info' | 'success' | 'warning' | 'error';

export interface Notification {
  id: string;
  message: string;
  type: NotificationType;
  duration?: number;
  /** Optional button inside the toast (for example Undo); pressing it also dismisses the toast. */
  action?: NotificationAction;
}

export interface NotificationAction {
  label: string;
  onAction: () => void;
}
