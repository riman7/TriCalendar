// Nepali Bikram Sambat (BS) & Gregorian (AD) & Lunar Tithi Utility
// All heavy computation (BS↔AD conversion, Tithi lookup) is now delegated to the
// native Java calendar-engine via the CalendarEngine Capacitor plugin.

import { registerPlugin } from '@capacitor/core';

const CalendarEngine = registerPlugin('CalendarEngine');

// ─────────────────────────────────────────────────────────────────────────────
//  JS-side conversion cache  (Fix #2)
//
//  BS↔AD and Tithi values are deterministic — the same input always yields the
//  same output — so caching is safe and requires no expiry logic.
//  Each Map stores at most a few hundred entries per session (a few KB).
// ─────────────────────────────────────────────────────────────────────────────

const _bsCache          = new Map(); // "AD_Y-M-D"  → { year, month, day, monthName }
const _adCache          = new Map(); // "BS_Y-M-D"  → { year, month, day, adDate }
const _tithiCache       = new Map(); // "YYYY-MM-DD" → tithi result object
const _monthAdCache     = new Map(); // "AD_Y-M"    → { days }
const _monthBsCache     = new Map(); // "BS_Y-M"    → { days }
const _monthAdGridCache = new Map(); // "CITY_AD_Y-M" → cell[]
const _monthBsGridCache = new Map(); // "CITY_BS_Y-M" → cell[]

const GRID_CACHE_STORAGE_KEY = "tricalendar_grid_cache_v1";
const MAX_PERSISTED_GRIDS = 6;

let _activeCity = (() => {
  try {
    return localStorage.getItem("tricalendar_location") || "KATHMANDU";
  } catch {
    return "KATHMANDU";
  }
})();

function clearTithiAndGridCaches() {
  _tithiCache.clear();
  _monthAdCache.clear();
  _monthBsCache.clear();
  _monthAdGridCache.clear();
  _monthBsGridCache.clear();
  try {
    localStorage.removeItem(GRID_CACHE_STORAGE_KEY);
  } catch {
    // Ignore storage removal failure
  }
}

function readPersistedGridMap() {
  try {
    const raw = localStorage.getItem(GRID_CACHE_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function writePersistedGrid(key, cells) {
  try {
    const store = readPersistedGridMap();
    delete store[key];
    store[key] = cells;
    const keys = Object.keys(store);
    while (keys.length > MAX_PERSISTED_GRIDS) {
      const oldest = keys.shift();
      delete store[oldest];
    }
    localStorage.setItem(GRID_CACHE_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota/access failure
  }
}

/**
 * Synchronously retrieves a cached month grid (in-memory or localStorage)
 * so the calendar can paint immediately on startup without waiting on the native bridge.
 */
export function getCachedMonthGrid(mode, year, month) {
  const key = `${_activeCity}_${mode}_${year}-${month}`;
  const memMap = mode === "BS" ? _monthBsGridCache : _monthAdGridCache;
  if (memMap.has(key)) return memMap.get(key);
  const persisted = readPersistedGridMap()[key];
  if (Array.isArray(persisted) && persisted.length > 0) {
    memMap.set(key, persisted);
    return persisted;
  }
  return null;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Static data (names only — no algorithmic tables)
// ─────────────────────────────────────────────────────────────────────────────

export const NEPALI_MONTHS = [
  { id: 1,  name: "Baisakh",  np: "बैशाख" },
  { id: 2,  name: "Jestha",   np: "जेठ" },
  { id: 3,  name: "Ashadh",   np: "असार" },
  { id: 4,  name: "Shrawan",  np: "साउन" },
  { id: 5,  name: "Bhadra",   np: "भदौ" },
  { id: 6,  name: "Ashwin",   np: "असोज" },
  { id: 7,  name: "Kartik",   np: "कार्तिक" },
  { id: 8,  name: "Mangsir",  np: "मंसिर" },
  { id: 9,  name: "Poush",    np: "पुस" },
  { id: 10, name: "Magh",     np: "माघ" },
  { id: 11, name: "Falgun",   np: "फागुन" },
  { id: 12, name: "Chaitra",  np: "चैत" },
];

// Supported Bikram Sambat year range matching BsCalendarData.csv (1970 BS – 2100 BS)
export const MIN_BS_YEAR = 1970;
export const MAX_BS_YEAR = 2100;
export const BS_YEARS = Array.from(
  { length: MAX_BS_YEAR - MIN_BS_YEAR + 1 },
  (_, i) => MIN_BS_YEAR + i
);

export const TITHI_NAMES = [
  "Pratipada", "Dwitiya", "Tritiya", "Chaturthi", "Panchami",
  "Shashthi",  "Saptami", "Ashtami", "Navami",    "Dashami",
  "Ekadashi",  "Dwadashi","Trayodashi","Chaturdashi","Purnima",
  "Amavasya",  // 15 Krishna
];

// ─────────────────────────────────────────────────────────────────────────────
//  Pure-JS date helpers (no calendar knowledge — only standard Date arithmetic)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Formats a Date object or ISO string as "YYYY-MM-DD".
 * @param {Date|string} date
 * @returns {string}
 */
export function formatYMD(date) {
  if (typeof date === "string") return date.split("T")[0];
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Parses "YYYY-MM-DD" into a UTC Date object.
 * @param {string} dateStr
 * @returns {Date}
 */
export function parseYMD(dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

/**
 * Calculates human-friendly relative days description from today's date.
 * e.g. "Today", "Tomorrow", "Yesterday", "1 day ago", "5 days later", "2 days ago"
 *
 * @param {string} targetDateStr "YYYY-MM-DD"
 * @param {string} [todayDateStr] "YYYY-MM-DD" (optional, defaults to current date)
 * @returns {string}
 */
export function getRelativeDaysDesc(targetDateStr, todayDateStr) {
  if (!targetDateStr) return "";
  const dToday = todayDateStr ? parseYMD(todayDateStr) : parseYMD(formatYMD(new Date()));
  const dTarget = parseYMD(targetDateStr);
  const diffDays = Math.round((dTarget - dToday) / (1000 * 60 * 60 * 24));

  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Tomorrow (1 day later)";
  if (diffDays === -1) return "Yesterday (1 day ago)";
  if (diffDays > 1) return `${diffDays} days later`;
  return `${Math.abs(diffDays)} days ago`;
}

// ─────────────────────────────────────────────────────────────────────────────
//  BS ↔ AD Converters  (delegated to CalendarEngine Java plugin)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Convert a Bikram Sambat (BS) date to Gregorian (AD).
 *
 * @param {number} year  BS year
 * @param {number} month BS month (1–12)
 * @param {number} day   BS day
 * @returns {Promise<{ year: number, month: number, day: number, adDate: string }>}
 */
export async function bsToAd(year, month, day) {
  const key = `BS_${year}-${month}-${day}`;
  if (_adCache.has(key)) return _adCache.get(key);
  const result = await CalendarEngine.bsToAd({ year, month, day });
  const val = { year: result.year, month: result.month, day: result.day, adDate: result.adDate };
  _adCache.set(key, val);
  return val;
}

/**
 * Convert a Gregorian (AD) date to Bikram Sambat (BS).
 *
 * @param {number} year  AD year
 * @param {number} month AD month (1–12)
 * @param {number} day   AD day
 * @returns {Promise<{ year: number, month: number, day: number, monthName: string }>}
 */
export async function adToBs(year, month, day) {
  const key = `AD_${year}-${month}-${day}`;
  if (_bsCache.has(key)) return _bsCache.get(key);
  const result = await CalendarEngine.adToBs({ year, month, day });
  const val = { year: result.year, month: result.month, day: result.day, monthName: result.monthName };
  _bsCache.set(key, val);
  return val;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Tithi  (delegated to CalendarEngine Java plugin)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Get the Tithi info for a Gregorian (AD) date using the Panchang library.
 *
 * @param {string|Date} adDateInput  "YYYY-MM-DD" or a Date object
 * @returns {Promise<{
 *   tithiNumber:   number,
 *   tithiInPaksha: number,
 *   tithiName:     string,
 *   paksha:        "SHUKLA"|"KRISHNA",
 *   month:         string,       // LunarMonth enum name e.g. "KARTIKA"
 *   monthDisplay:  string,       // human name e.g. "Kartika"
 *   adhika:        boolean,
 *   fullText:      string        // e.g. "Kartika Shukla Tritiya"
 * }>}
 */
export async function getTithiInfo(adDateInput) {
  const dateStr = typeof adDateInput === "string"
    ? adDateInput.split("T")[0]
    : formatYMD(adDateInput);

  if (_tithiCache.has(dateStr)) return _tithiCache.get(dateStr);
  const [y, m, d] = dateStr.split("-").map(Number);
  const result = await CalendarEngine.adIntoTithi({ year: y, month: m, day: d });
  _tithiCache.set(dateStr, result);
  return result;
}

/**
 * Get the detailed tithi segments string (e.g. "Ashtami till 11:00 PM, then Navami")
 * for a given Gregorian (AD) date and optional city name.
 *
 * @param {string|Date} adDateInput "YYYY-MM-DD" or Date object
 * @param {string} [city] Optional city name (e.g. "KATHMANDU")
 * @returns {Promise<{ text: string, adDate: string, city: string, region: string }>}
 */
export async function getTithiSegments(adDateInput, city) {
  const adDate = typeof adDateInput === "string"
    ? adDateInput.split("T")[0]
    : formatYMD(adDateInput);
  return CalendarEngine.tithiSegments({ adDate, city });
}

/**
 * Set the current active Panchang location / city in the native calendar engine.
 *
 * @param {{ city?: string, latitude?: number, longitude?: number }} params
 * @returns {Promise<{ city: string, region: string }>}
 */
export async function setCalendarLocation(params) {
  const res = await CalendarEngine.setLocation(params);
  const resolvedCity = res?.city || params?.city;
  if (resolvedCity && resolvedCity !== _activeCity) {
    _activeCity = resolvedCity;
    clearTithiAndGridCaches();
  }
  return res;
}

/**
 * Get the current active Panchang location / city from the native calendar engine.
 *
 * @returns {Promise<{ city: string, displayName: string, region: string }>}
 */
export async function getCalendarLocation() {
  return CalendarEngine.getLocation();
}

/**
 * Request device location via native Android LocationManager and resolve to nearest city.
 *
 * @returns {Promise<{ city: string, displayName: string, region: string, latitude: number, longitude: number }>}
 */
export async function getDeviceCalendarLocation() {
  const res = await CalendarEngine.getDeviceLocation();
  if (res?.city && res.city !== _activeCity) {
    _activeCity = res.city;
    clearTithiAndGridCaches();
  }
  return res;
}

/**
 * Retrieve the list of supported cities from the native library.
 *
 * @returns {Promise<{ name: string, displayName: string, region: string }[]>}
 */
export async function getSupportedCalendarCities() {
  const result = await CalendarEngine.getSupportedCities();
  return result?.cities || [];
}

// ─────────────────────────────────────────────────────────────────────────────
//  Single-day data
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Returns complete day data (AD + BS + Tithi) for any AD date string.
 *
 * @param {string} adDateStr "YYYY-MM-DD"
 * @returns {Promise<{
 *   adDate:    string,
 *   adYear:    number,
 *   adMonth:   number,
 *   adDay:     number,
 *   bsYear:    number,
 *   bsMonth:   number,
 *   bsDay:     number,
 *   bsMonthName: string,
 *   tithi: object
 * }>}
 */
export async function getCalendarDayData(adDateStr) {
  const [y, m, d] = adDateStr.split("-").map(Number);
  return CalendarEngine.getCalendarDate({ year: y, month: m, day: d });
}

// ─────────────────────────────────────────────────────────────────────────────
//  Month Grids
//
//  Both getAdMonthGrid and getBsMonthGrid now use a single batch call to the
//  native plugin (getMonthAd / getMonthBs) which returns all days in one round
//  trip, then pad the result to a 35- or 42-cell calendar grid in JS.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Build the per-day index from a CalendarDate array returned by the plugin.
 * Maps "YYYY-MM-DD" → CalendarDateObject for O(1) lookup during grid building.
 *
 * @param {object[]} days
 * @returns {Map<string, object>}
 */
function buildDayIndex(days) {
  const map = new Map();
  for (const day of days) {
    map.set(day.adDate, day);
  }
  return map;
}

/**
 * Returns the month grid for an AD (Gregorian) month view.
 *
 * The grid is 35 or 42 cells wide (7 columns × 5 or 6 rows) and includes
 * leading days from the previous month and trailing days from the next month
 * so every row is complete.
 *
 * Uses a single {@code getMonthAd} call for the main month, and individual
 * {@code getCalendarDate} calls only for the small number of overflow days at
 * the leading / trailing edges.
 *
 * @param {number} year  AD year
 * @param {number} month AD month (1–12)
 * @returns {Promise<object[]>}  Array of cell objects
 */
function formatGridCell(cd, isOtherMonth, id) {
  return {
    isEmpty: false,
    isOtherMonth,
    id,
    adDate: cd.adDate,
    adDay: cd.adDay,
    adMonth: cd.adMonth,
    adYear: cd.adYear,
    bsDay: cd.bsDay,
    bsMonth: cd.bsMonth,
    bsYear: cd.bsYear,
    bsMonthName: cd.bsMonthName,
    tithiName: cd.tithi?.tithiName ?? "",
    tithiFull: cd.tithi?.fullText ?? "",
  };
}

/**
 * Returns the month grid for an AD (Gregorian) month view.
 *
 * Uses a single {@code getAdMonthGrid} plugin call that computes only the
 * required 35 or 42 cells (including leading/trailing overflow days).
 */
export async function getAdMonthGrid(year, month) {
  const cacheKey = `${_activeCity}_AD_${year}-${month}`;
  if (_monthAdGridCache.has(cacheKey)) {
    return _monthAdGridCache.get(cacheKey);
  }

  const r = await CalendarEngine.getAdMonthGrid({ year, month });
  const days = r.days || [];
  const cells = days.map((cd) => {
    const isOtherMonth = cd.adYear !== year || cd.adMonth !== month;
    const prefix = isOtherMonth ? (cd.adYear < year || (cd.adYear === year && cd.adMonth < month) ? "prev-" : "next-") : "";
    return formatGridCell(cd, isOtherMonth, `${prefix}${cd.adDate}`);
  });

  _monthAdGridCache.set(cacheKey, cells);
  writePersistedGrid(cacheKey, cells);
  return cells;
}

/**
 * Returns the month grid for a BS (Bikram Sambat) month view.
 *
 * Uses a single {@code getBsMonthGrid} plugin call that computes only the
 * required 35 or 42 cells (including leading/trailing overflow days).
 */
export async function getBsMonthGrid(bsYear, bsMonth) {
  const cacheKey = `${_activeCity}_BS_${bsYear}-${bsMonth}`;
  if (_monthBsGridCache.has(cacheKey)) {
    return _monthBsGridCache.get(cacheKey);
  }

  const r = await CalendarEngine.getBsMonthGrid({ year: bsYear, month: bsMonth });
  const days = r.days || [];
  const cells = days.map((cd) => {
    const isOtherMonth = cd.bsYear !== bsYear || cd.bsMonth !== bsMonth;
    const prefix = isOtherMonth
      ? (cd.bsYear < bsYear || (cd.bsYear === bsYear && cd.bsMonth < bsMonth) ? "bs-prev-" : "bs-next-")
      : "bs-";
    return formatGridCell(cd, isOtherMonth, `${prefix}${cd.bsYear}-${cd.bsMonth}-${cd.bsDay}`);
  });

  _monthBsGridCache.set(cacheKey, cells);
  writePersistedGrid(cacheKey, cells);
  return cells;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Occurrence generation  (delegated to CalendarEngine Java plugin)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Generate recurring occurrence dates for an event using the OccurrenceService.
 *
 * @param {{
 *   eventId:           string|number,
 *   title:             string,
 *   description?:      string,
 *   anchorAdDate:      string,       // "YYYY-MM-DD"
 *   anchorBsDate:      { year, month, day },
 *   anchorLunarDate?:  { tithiNumber, month, adhika? },
 *   recurrence:        "ONCE"|"YEARLY",
 *   eventType:         "BIRTHDAY"|"ANNIVERSARY"|"MEETING"|"OTHER",
 *   reminderCalendars: ("AD"|"BS"|"TITHI")[],
 *   numberOfYears?:    number,
 *   targetYear?:       number
 * }} eventInput
 * @returns {Promise<{ eventId, reminderCalendar: string, occurrenceDate: string }[]>}
 */
export async function generateOccurrences(eventInput) {
  const result = await CalendarEngine.generateOccurrences(eventInput);
  return result.occurrences;
}

/**
 * Batch-generate occurrences for a list of events in a single bridge call.
 */
export async function generateAllOccurrences(events, { fromYear, numberOfYears = 4 } = {}) {
  if (!events || events.length === 0) return [];
  const result = await CalendarEngine.generateAllOccurrences({
    events,
    fromYear,
    numberOfYears,
  });
  return result.occurrences || [];
}

// ─────────────────────────────────────────────────────────────────────────────
//  BS month days helper  (delegated to CalendarEngine Java plugin)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Returns the number of days in a given BS year and month.
 *
 * @param {number} year  BS year
 * @param {number} month BS month (1–12)
 * @returns {Promise<number>}
 */
export async function getDaysInBsMonth(year, month) {
  const { days } = await CalendarEngine.getBsMonthDays({ year, month });
  return days;
}
