import { useState, useEffect, useRef } from "react";
import CalendarCell from "./CalendarCell";
import {
  getAdMonthGrid,
  getBsMonthGrid,
  getCachedMonthGrid,
  NEPALI_MONTHS,
  BS_YEARS,
  adToBs,
  bsToAd,
  parseYMD
} from "../utils/calendarUtils";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function computeMonthTitle(mode, result, year, month) {
  if (!result || result.length === 0) return { primary: "", secondary: "" };
  const currentMonthCells = result.filter(c => !c.isOtherMonth);
  const firstCell = currentMonthCells[0] || result[0];
  const lastCell = currentMonthCells[currentMonthCells.length - 1] || result[result.length - 1];

  if (mode === "AD") {
    const d = new Date(Date.UTC(year, month - 1, 1));
    const adMonthName = d.toLocaleString("en-US", { month: "long", timeZone: "UTC" });
    const firstBsMonth = firstCell ? (NEPALI_MONTHS[firstCell.bsMonth - 1]?.name ?? "") : "";
    const lastBsMonth  = lastCell  ? (NEPALI_MONTHS[lastCell.bsMonth - 1]?.name ?? "") : "";

    let secondaryBs = "";
    if (firstCell && lastCell) {
      if (firstCell.bsYear !== lastCell.bsYear) {
        secondaryBs = `${firstBsMonth} ${firstCell.bsYear} - ${lastBsMonth} ${lastCell.bsYear} BS`;
      } else if (firstBsMonth && lastBsMonth && firstBsMonth !== lastBsMonth) {
        secondaryBs = `${firstBsMonth}-${lastBsMonth} ${firstCell.bsYear} BS`;
      } else {
        secondaryBs = `${firstBsMonth || lastBsMonth} ${firstCell.bsYear} BS`;
      }
    }
    return { primary: `${adMonthName} ${year}`, secondary: secondaryBs };
  }

  const bsMonthName  = NEPALI_MONTHS[month - 1]?.name ?? "";
  const bsNepaliName = NEPALI_MONTHS[month - 1]?.np   ?? "";
  let secondaryAd = "";
  if (firstCell && lastCell) {
    const firstAdMonth = new Date(Date.UTC(firstCell.adYear, firstCell.adMonth - 1, 1))
      .toLocaleString("en-US", { month: "short", timeZone: "UTC" });
    const lastAdMonth = new Date(Date.UTC(lastCell.adYear, lastCell.adMonth - 1, 1))
      .toLocaleString("en-US", { month: "short", timeZone: "UTC" });

    if (firstCell.adYear !== lastCell.adYear) {
      secondaryAd = `${firstAdMonth} ${firstCell.adYear} - ${lastAdMonth} ${lastCell.adYear} AD`;
    } else if (firstAdMonth !== lastAdMonth) {
      secondaryAd = `${firstAdMonth}-${lastAdMonth} ${firstCell.adYear} AD`;
    } else {
      secondaryAd = `${firstAdMonth} ${firstCell.adYear} AD`;
    }
  }
  return { primary: `${bsMonthName} ${year} BS`, secondary: `${bsNepaliName} · ${secondaryAd}` };
}

export default function CalendarView({
  selectedDate,
  onSelectDate,
  occurrencesByDateMap,
  todayStr,
  onVisibleYearChange,
  location,
  preferredCalendar = "AD"
}) {
  // Calendar mode: "AD" (Gregorian) or "BS" (Bikram Sambat)
  const [calendarMode, setCalendarMode] = useState(preferredCalendar === "BS" ? "BS" : "AD");

  const [adView, setAdView] = useState(() => {
    const s = selectedDate || todayStr || "2026-11-06";
    const [y, m] = s.split("-").map(Number);
    return { year: y || 2026, month: m || 11 };
  });

  // Track the month being viewed in BS: { year, month }
  const [bsView, setBsView] = useState(() => {
    const s = selectedDate || todayStr;
    const cached = getCachedMonthGrid("AD", adView.year, adView.month);
    const match = cached?.find((c) => c.adDate === s) || cached?.[14];
    return match ? { year: match.bsYear, month: match.bsMonth } : { year: 2083, month: 7 };
  });

  // Compute grid cells — initialize synchronously from cache when available for 0ms paint
  const [cells, setCells] = useState(() => {
    const y = calendarMode === "AD" ? adView.year : bsView.year;
    const m = calendarMode === "AD" ? adView.month : bsView.month;
    return getCachedMonthGrid(calendarMode, y, m) || [];
  });
  const [monthTitle, setMonthTitle] = useState(() => {
    const y = calendarMode === "AD" ? adView.year : bsView.year;
    const m = calendarMode === "AD" ? adView.month : bsView.month;
    const cached = getCachedMonthGrid(calendarMode, y, m);
    return cached ? computeMonthTitle(calendarMode, cached, y, m) : { primary: "", secondary: "" };
  });

  // State for the "Jump to Date" expandable section
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [jumpMode, setJumpMode] = useState("AD"); // "AD" or "BS"
  const [jumpAdDate, setJumpAdDate] = useState(selectedDate || todayStr);
  const [jumpBsYear, setJumpBsYear] = useState(2083);
  const [jumpBsMonth, setJumpBsMonth] = useState(7);
  const [jumpBsDay, setJumpBsDay] = useState(19);

  // Synchronize BS view on initial mount (skip plugin call if already resolved from cached grid)
  useEffect(() => {
    const s = selectedDate || todayStr;
    if (s) {
      const cached = getCachedMonthGrid("AD", adView.year, adView.month);
      const match = cached?.find((c) => c.adDate === s);
      if (match) {
        return;
      }
      const [y, m, d] = s.split("-").map(Number);
      adToBs(y, m, d).then(bs => {
        setBsView({ year: bs.year, month: bs.month });
      }).catch(() => {});
    }
  }, []);

  // Synchronize viewing month whenever selectedDate changes externally
  // (e.g. clicking an upcoming event, a base event card, or executing jump)
  const prevSelectedDateRef = useRef(selectedDate);
  useEffect(() => {
    if (!selectedDate) return;
    if (prevSelectedDateRef.current === selectedDate) {
      return;
    }
    prevSelectedDateRef.current = selectedDate;

    const [y, m, d] = selectedDate.split("-").map(Number);
    if (!y || !m || !d) return;

    let cancelled = false;
    async function syncViewWithSelectedDate() {
      try {
        const bs = await adToBs(y, m, d);
        if (cancelled) return;
        setAdView(prev => (prev.year === y && prev.month === m ? prev : { year: y, month: m }));
        setBsView(prev => (prev.year === bs.year && prev.month === bs.month ? prev : { year: bs.year, month: bs.month }));
      } catch (err) {
        setAdView(prev => (prev.year === y && prev.month === m ? prev : { year: y, month: m }));
      }
    }
    syncViewWithSelectedDate();
    return () => { cancelled = true; };
  }, [selectedDate]);

  // Keep jump inputs fresh when date picker is opened
  useEffect(() => {
    if (showDatePicker && selectedDate) {
      setJumpAdDate(selectedDate);
      const [y, m, d] = selectedDate.split("-").map(Number);
      adToBs(y, m, d).then(bs => {
        setJumpBsYear(bs.year);
        setJumpBsMonth(bs.month);
        setJumpBsDay(bs.day);
      }).catch(() => {});
    }
  }, [showDatePicker, selectedDate]);

  // When switching calendar mode, synchronize the viewing month
  const handleToggleMode = async (newMode) => {
    if (newMode === calendarMode) return;
    setCalendarMode(newMode);

    if (newMode === "BS") {
      // Convert current AD view mid-month to BS
      const [y, m] = [adView.year, adView.month];
      try {
        const bs = await adToBs(y, m, 15);
        setBsView({ year: bs.year, month: bs.month });
      } catch { /* keep current bs view */ }
    } else {
      // Convert current BS view mid-month to AD
      try {
        const ad = await bsToAd(bsView.year, bsView.month, 15);
        const adObj = parseYMD(ad.adDate);
        setAdView({ year: adObj.getUTCFullYear(), month: adObj.getUTCMonth() + 1 });
      } catch { /* keep current ad view */ }
    }
  };

  // Sync calendarMode when preferredCalendar setting changes
  const prevPreferredRef = useRef(preferredCalendar);
  useEffect(() => {
    if (prevPreferredRef.current !== preferredCalendar) {
      prevPreferredRef.current = preferredCalendar;
      handleToggleMode(preferredCalendar === "BS" ? "BS" : "AD");
    }
  });

  // Track month swipe animation direction ("next" | "prev" | null)
  const [swipeDir, setSwipeDir] = useState(null);
  const touchStartRef = useRef({ x: 0, y: 0, time: 0 });

  const handleTouchStart = (e) => {
    if (e.touches.length !== 1) return;
    touchStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
      time: Date.now()
    };
  };

  const handleTouchEnd = (e) => {
    if (e.changedTouches.length !== 1) return;
    const dx = e.changedTouches[0].clientX - touchStartRef.current.x;
    const dy = e.changedTouches[0].clientY - touchStartRef.current.y;
    const dt = Date.now() - touchStartRef.current.time;

    if (dt < 600 && Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.25) {
      if (dx < 0) {
        handleNextMonth();
      } else {
        handlePrevMonth();
      }
    }
  };

  // Navigate months
  const handlePrevMonth = () => {
    setSwipeDir("prev");
    if (calendarMode === "AD") {
      let nextMonth = adView.month - 1;
      let nextYear = adView.year;
      if (nextMonth < 1) {
        nextMonth = 12;
        nextYear -= 1;
      }
      setAdView({ year: nextYear, month: nextMonth });
    } else {
      let nextMonth = bsView.month - 1;
      let nextYear = bsView.year;
      if (nextMonth < 1) {
        nextMonth = 12;
        nextYear -= 1;
      }
      setBsView({ year: nextYear, month: nextMonth });
    }
  };

  const handleNextMonth = () => {
    setSwipeDir("next");
    if (calendarMode === "AD") {
      let nextMonth = adView.month + 1;
      let nextYear = adView.year;
      if (nextMonth > 12) {
        nextMonth = 1;
        nextYear += 1;
      }
      setAdView({ year: nextYear, month: nextMonth });
    } else {
      let nextMonth = bsView.month + 1;
      let nextYear = bsView.year;
      if (nextMonth > 12) {
        nextMonth = 1;
        nextYear += 1;
      }
      setBsView({ year: nextYear, month: nextMonth });
    }
  };

  // Jump to today
  const handleGoToToday = async () => {
    onSelectDate(todayStr);
    const todayObj = parseYMD(todayStr);
    setAdView({ year: todayObj.getUTCFullYear(), month: todayObj.getUTCMonth() + 1 });
    try {
      const [y, m, d] = todayStr.split("-").map(Number);
      const todayBs = await adToBs(y, m, d);
      setBsView({ year: todayBs.year, month: todayBs.month });
    } catch { /* keep current bs view */ }
  };

  // Handle jump submission
  const handleExecuteJump = async (e) => {
    e.preventDefault();
    if (jumpMode === "AD") {
      if (!jumpAdDate) return;
      onSelectDate(jumpAdDate);
      const d = parseYMD(jumpAdDate);
      setAdView({ year: d.getUTCFullYear(), month: d.getUTCMonth() + 1 });
      try {
        const [y, m, day] = jumpAdDate.split("-").map(Number);
        const bs = await adToBs(y, m, day);
        setBsView({ year: bs.year, month: bs.month });
      } catch { /* keep current bs view */ }
    } else {
      try {
        const result = await bsToAd(Number(jumpBsYear), Number(jumpBsMonth), Number(jumpBsDay));
        const adStr = result.adDate;
        onSelectDate(adStr);
        const d = parseYMD(adStr);
        setAdView({ year: d.getUTCFullYear(), month: d.getUTCMonth() + 1 });
        setBsView({ year: Number(jumpBsYear), month: Number(jumpBsMonth) });
      } catch { /* ignore */ }
    }
    setShowDatePicker(false);
  };

  useEffect(() => {
    let cancelled = false;
    async function loadCellsAndTitle() {
      try {
        const activeYear = calendarMode === "AD" ? adView.year : bsView.year;
        const activeMonth = calendarMode === "AD" ? adView.month : bsView.month;

        // Paint cached grid immediately if present while ensuring fresh data
        const cached = getCachedMonthGrid(calendarMode, activeYear, activeMonth);
        if (cached) {
          setCells(cached);
          setMonthTitle(computeMonthTitle(calendarMode, cached, activeYear, activeMonth));
          const firstCurrent = cached.find(c => !c.isOtherMonth) || cached[0];
          if (onVisibleYearChange) {
            onVisibleYearChange(calendarMode === "AD" ? adView.year : firstCurrent?.adYear);
          }
          return;
        }

        const result = calendarMode === "AD"
          ? await getAdMonthGrid(adView.year, adView.month)
          : await getBsMonthGrid(bsView.year, bsView.month);
        if (cancelled) return;

        setCells(result);
        setMonthTitle(computeMonthTitle(calendarMode, result, activeYear, activeMonth));

        if (onVisibleYearChange) {
          if (calendarMode === "AD") {
            onVisibleYearChange(adView.year);
          } else {
            const firstCell = result.find(c => !c.isOtherMonth) || result[0];
            if (firstCell?.adYear) onVisibleYearChange(firstCell.adYear);
          }
        }
      } catch (err) {
        console.error("Failed to load calendar grid:", err);
      }
    }
    loadCellsAndTitle();
    return () => { cancelled = true; };
  }, [calendarMode, adView, bsView, location]);

  return (
    <section className="calendar-card" aria-label="Calendar Interface">
      {/* 1. Mode Switcher (AD vs BS) & Quick Jump Toggle */}
      <div className="calendar-top-bar">
        <div className="calendar-switch" role="group" aria-label="Select Calendar System">
          <button
            type="button"
            className={`switch-btn ${calendarMode === "AD" ? "active" : ""}`}
            onClick={() => handleToggleMode("AD")}
          >
            AD Calendar
          </button>
          <button
            type="button"
            className={`switch-btn ${calendarMode === "BS" ? "active" : ""}`}
            onClick={() => handleToggleMode("BS")}
          >
            BS Calendar
          </button>
        </div>

        <button
          type="button"
          className={`jump-toggle-btn ${showDatePicker ? "active" : ""}`}
          onClick={() => setShowDatePicker(!showDatePicker)}
          title="Select Date (AD / BS)"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
            <line x1="16" y1="2" x2="16" y2="6" />
            <line x1="8" y1="2" x2="8" y2="6" />
            <line x1="3" y1="10" x2="21" y2="10" />
          </svg>
          <span>Pick Date</span>
        </button>
      </div>

      {/* 2. Expandable "Select Date" Section (in both AD & BS) */}
      {showDatePicker && (
        <div className="date-picker-drawer">
          <div className="picker-tabs">
            <button
              type="button"
              className={`picker-tab ${jumpMode === "AD" ? "active" : ""}`}
              onClick={() => setJumpMode("AD")}
            >
              Select in AD
            </button>
            <button
              type="button"
              className={`picker-tab ${jumpMode === "BS" ? "active" : ""}`}
              onClick={() => setJumpMode("BS")}
            >
              Select in BS
            </button>
          </div>

          <form onSubmit={handleExecuteJump} className="picker-form">
            {jumpMode === "AD" ? (
              <div className="picker-inputs">
                <label className="input-label">
                  Gregorian Date:
                  <input
                    type="date"
                    className="picker-input"
                    value={jumpAdDate}
                    onChange={(e) => setJumpAdDate(e.target.value)}
                    required
                  />
                </label>
              </div>
            ) : (
              <div className="picker-inputs bs-grid">
                <label className="input-label">
                  Year:
                  <select
                    className="picker-select"
                    value={jumpBsYear}
                    onChange={(e) => setJumpBsYear(Number(e.target.value))}
                  >
                    {BS_YEARS.map((y) => (
                      <option key={y} value={y}>
                        {y} BS
                      </option>
                    ))}
                  </select>
                </label>

                <label className="input-label">
                  Month:
                  <select
                    className="picker-select"
                    value={jumpBsMonth}
                    onChange={(e) => setJumpBsMonth(Number(e.target.value))}
                  >
                    {NEPALI_MONTHS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.id}. {m.name} ({m.np})
                      </option>
                    ))}
                  </select>
                </label>

                <label className="input-label">
                  Day:
                  <select
                    className="picker-select"
                    value={jumpBsDay}
                    onChange={(e) => setJumpBsDay(Number(e.target.value))}
                  >
                    {Array.from({ length: 32 }, (_, i) => i + 1).map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}

            <div className="picker-actions">
              <button type="submit" className="picker-submit-btn">
                Jump to Date
              </button>
              <button
                type="button"
                className="picker-cancel-btn"
                onClick={() => setShowDatePicker(false)}
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 3. Month Navigation Header */}
      <div className="month-header">
        <div className="month-title-wrapper">
          <h2 className="month-primary">{monthTitle.primary}</h2>
          <span className="month-secondary">{monthTitle.secondary}</span>
        </div>

        <div className="month-nav-controls">
          <button
            type="button"
            className="today-pill-btn"
            onClick={handleGoToToday}
            title="Jump to current date"
          >
            Today
          </button>
          <button
            type="button"
            className="nav-arrow-btn"
            onClick={handlePrevMonth}
            aria-label="Previous Month"
          >
            ‹
          </button>
          <button
            type="button"
            className="nav-arrow-btn"
            onClick={handleNextMonth}
            aria-label="Next Month"
          >
            ›
          </button>
        </div>
      </div>

      {/* Weekday Names Row */}
      <div className="weekday-header-row">
        {WEEKDAYS.map((day) => (
          <div key={day} className="weekday-label">
            {day}
          </div>
        ))}
      </div>

      {/* 6. Calendar Cells Grid (each cell has 3 values: center big number, corner small number, bottom tithi) */}
      <div
        key={`${calendarMode}-${calendarMode === "AD" ? `${adView.year}-${adView.month}` : `${bsView.year}-${bsView.month}`}`}
        className={`calendar-days-grid ${swipeDir === "next" ? "month-swipe-right" : swipeDir === "prev" ? "month-swipe-left" : ""}`}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        {cells.map((cell, idx) => {
          const isSelected = cell.adDate === selectedDate;
          const isToday = cell.adDate === todayStr;
          const occs = cell.adDate ? occurrencesByDateMap[cell.adDate] || [] : [];

          return (
            <CalendarCell
              key={cell.id || `cell-${idx}`}
              cell={cell}
              calendarMode={calendarMode}
              isSelected={isSelected}
              isToday={isToday}
              occurrences={occs}
              onSelect={onSelectDate}
            />
          );
        })}
      </div>
    </section>
  );
}
