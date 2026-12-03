/** App-wide constants. Nothing here changes at runtime. */

export const APP_NAME = 'לו״ז פרטני';

export const STORAGE_KEYS = Object.freeze({
  data: 'prat-data-v1',
  meta: 'prat-meta-v1',
  view: 'prat-view',
  filter: 'prat-filter',
  installBannerDismissed: 'prat-noinst',
});

export const BACKUP_FILE_PREFIX = 'pratani-backup-';
export const BACKUP_APP_ID = 'pratani';

export const DAY_NAMES = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
export const DAY_LETTERS = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];
export const MONTH_NAMES = [
  'ינואר',
  'פברואר',
  'מרץ',
  'אפריל',
  'מאי',
  'יוני',
  'יולי',
  'אוגוסט',
  'ספטמבר',
  'אוקטובר',
  'נובמבר',
  'דצמבר',
];
export const SATURDAY = 6;

export const MINUTES_PER_HOUR = 60;
export const MINUTES_PER_DAY = 24 * MINUTES_PER_HOUR;
export const LAST_MINUTE_OF_DAY = MINUTES_PER_DAY - 1;
export const MS_PER_MINUTE = 60_000;
export const MS_PER_HOUR = 60 * MS_PER_MINUTE;
export const MS_PER_DAY = 24 * MS_PER_HOUR;

/** Colours offered for teachers. */
export const PALETTE = [
  '#FF6FA3',
  '#FF8A5B',
  '#FFB020',
  '#8BC34A',
  '#2BB673',
  '#1FB8A6',
  '#2FA8E0',
  '#4C7DF6',
  '#7B5CFA',
  '#B55CE6',
  '#E05A7A',
  '#8D7B6A',
];

/** Lesson lengths offered when editing a teacher, in minutes. */
export const LESSON_LENGTHS = [30, 40, 45, 50, 60, 90, 120];
export const DEFAULT_LESSON_MINUTES = 45;

/** Value of `reminder` meaning "no reminder". */
export const NO_REMINDER = -1;

/** Reminder choices, in minutes before the lesson starts. */
export const REMINDER_OPTIONS = [
  { minutes: NO_REMINDER, label: 'ללא תזכורת' },
  { minutes: 0, label: 'בזמן השיעור' },
  { minutes: 5, label: '5 דקות לפני' },
  { minutes: 10, label: '10 דקות לפני' },
  { minutes: 15, label: 'רבע שעה לפני' },
  { minutes: 20, label: '20 דקות לפני' },
  { minutes: 30, label: 'חצי שעה לפני' },
  { minutes: 40, label: '40 דקות לפני' },
  { minutes: 60, label: 'שעה לפני' },
  { minutes: 90, label: 'שעה וחצי לפני' },
  { minutes: 120, label: 'שעתיים לפני' },
  { minutes: 180, label: '3 שעות לפני' },
  { minutes: 1440, label: 'יום לפני' },
];

/** @param {number} minutes */
export function reminderLabel(minutes) {
  return REMINDER_OPTIONS.find((option) => option.minutes === minutes)?.label ?? `${minutes} דקות לפני`;
}

export const NAVIGATION_APPS = Object.freeze({
  waze: 'Waze',
  gmaps: 'Google Maps',
  apple: 'מפות של Apple',
});

/** Hint text shown under the location field while the address is unverified. */
export const LOCATION_HINT = 'אפשר לכתוב חופשי, או ללחוץ 🔍 כדי למצוא כתובת מדויקת';
