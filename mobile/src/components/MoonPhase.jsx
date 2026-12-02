import { useState, useEffect, memo } from "react";
import { getTithiInfo } from "../utils/calendarUtils";

/**
 * Extracts normalized Paksha ("SHUKLA" | "KRISHNA") and tithiInPaksha (1..15)
 * from any tithi representation (object from plugin, anchorLunarDate, or text).
 */
export function parseTithiData(tithiInput) {
  if (!tithiInput) return null;

  let paksha = null;
  let tithiInPaksha = null;
  let tithiName = "";

  if (typeof tithiInput === "object") {
    if (tithiInput.paksha) {
      paksha = String(tithiInput.paksha).toUpperCase();
    }
    if (tithiInput.tithiInPaksha != null && !isNaN(tithiInput.tithiInPaksha)) {
      tithiInPaksha = Number(tithiInput.tithiInPaksha);
    } else if (tithiInput.tithiNumber != null && !isNaN(tithiInput.tithiNumber)) {
      const num = Number(tithiInput.tithiNumber);
      if (num <= 15) {
        paksha = paksha || "SHUKLA";
        tithiInPaksha = num;
      } else {
        paksha = paksha || "KRISHNA";
        tithiInPaksha = num - 15;
      }
    } else if (tithiInput.tithi != null && typeof tithiInput.tithi === "number") {
      const num = Number(tithiInput.tithi);
      if (num <= 15) {
        paksha = paksha || "SHUKLA";
        tithiInPaksha = num;
      } else {
        paksha = paksha || "KRISHNA";
        tithiInPaksha = num - 15;
      }
    }
    tithiName = tithiInput.tithiName || tithiInput.fullText || "";
  }

  // Text search fallback if not fully resolved
  const text = typeof tithiInput === "string"
    ? tithiInput
    : (tithiInput?.fullText || tithiInput?.tithiName || "");

  if ((!paksha || !tithiInPaksha) && text) {
    const upper = text.toUpperCase();
    if (upper.includes("SHUKLA")) paksha = "SHUKLA";
    else if (upper.includes("KRISHNA")) paksha = "KRISHNA";

    if (upper.includes("PURNIMA")) {
      paksha = "SHUKLA";
      tithiInPaksha = 15;
      tithiName = "Purnima";
    } else if (upper.includes("AMAVASYA")) {
      paksha = "KRISHNA";
      tithiInPaksha = 15;
      tithiName = "Amavasya";
    } else {
      const names = [
        "PRATIPADA", "DWITIYA", "TRITIYA", "CHATURTHI", "PANCHAMI",
        "SHASHTHI", "SAPTAMI", "ASHTAMI", "NAVAMI", "DASHAMI",
        "EKADASHI", "DWADASHI", "TRAYODASHI", "CHATURDASHI"
      ];
      const altNames = [
        "PRATHAMA", "DVITIYA", "TRTIYA", "CHATURTHI", "PANCHAMI",
        "SASTI", "SAPTAMI", "ASTAMI", "NAVAMI", "DASAMI",
        "EKADASI", "DVADASI", "TRAYODASI", "CHATURDASI"
      ];
      for (let i = 0; i < names.length; i++) {
        if (upper.includes(names[i]) || upper.includes(altNames[i])) {
          tithiInPaksha = i + 1;
          tithiName = names[i];
          break;
        }
      }
    }
  }

  if (!paksha) paksha = "SHUKLA";
  if (!tithiInPaksha || tithiInPaksha < 1) tithiInPaksha = 1;
  if (tithiInPaksha > 15) tithiInPaksha = 15;

  return { paksha, tithiInPaksha, tithiName };
}

/**
 * Computes SVG path for the illuminated part of the moon for any Tithi.
 * Reference: Vedic Panchang (Shukla-Paksha & Krishna-Paksha 15-phase cycle).
 *
 * Coordinates: centered at (cx, cy) with radius r.
 * Shukla (waxing): Right side illuminated.
 * Krishna (waning): Left side illuminated.
 * Ashtami (tithi 8): Exact half moon.
 * Purnima (Shukla 15): 100% full circle.
 * Amavasya (Krishna 15): 100% dark circle.
 */
function computeMoonGeometry(paksha, tithiInPaksha, cx = 18, cy = 18, r = 16) {
  const isFull = paksha === "SHUKLA" && tithiInPaksha === 15;
  const isEmpty = paksha === "KRISHNA" && tithiInPaksha === 15;

  if (isFull || isEmpty) {
    return { isFull, isEmpty, pathD: "" };
  }

  let pathD = "";
  if (paksha === "SHUKLA") {
    // Waxing: right hemisphere outer arc
    // k ranges from -0.933 (t=1, thin crescent) to 0 (t=8, half) to +0.933 (t=14, gibbous)
    const k = (tithiInPaksha - 8) / 7.5;
    if (Math.abs(k) < 0.01) {
      // Exact half moon (Ashtami): straight vertical line down the middle
      pathD = `M ${cx} ${cy - r} A ${r} ${r} 0 0 1 ${cx} ${cy + r} L ${cx} ${cy - r} Z`;
    } else {
      const rx = Math.abs(k) * r;
      const sweep = k > 0 ? 1 : 0;
      pathD = `M ${cx} ${cy - r} A ${r} ${r} 0 0 1 ${cx} ${cy + r} A ${rx.toFixed(2)} ${r} 0 0 ${sweep} ${cx} ${cy - r} Z`;
    }
  } else {
    // Krishna (waning): left hemisphere outer arc
    // k ranges from +0.933 (t=1, gibbous) to 0 (t=8, half) to -0.933 (t=14, thin crescent)
    const k = (8 - tithiInPaksha) / 7.5;
    if (Math.abs(k) < 0.01) {
      // Exact half moon (Ashtami): straight vertical line down the middle
      pathD = `M ${cx} ${cy - r} A ${r} ${r} 0 0 0 ${cx} ${cy + r} L ${cx} ${cy - r} Z`;
    } else {
      const rx = Math.abs(k) * r;
      const sweep = k > 0 ? 0 : 1;
      pathD = `M ${cx} ${cy - r} A ${r} ${r} 0 0 0 ${cx} ${cy + r} A ${rx.toFixed(2)} ${r} 0 0 ${sweep} ${cx} ${cy - r} Z`;
    }
  }

  return { isFull, isEmpty, pathD };
}

function MoonPhase({ tithi, adDate, size = 32, className = "" }) {
  const [resolvedTithi, setResolvedTithi] = useState(() => parseTithiData(tithi));

  // If tithi was passed directly or changes, update immediately
  useEffect(() => {
    const parsed = parseTithiData(tithi);
    if (parsed) {
      setResolvedTithi(parsed);
      return;
    }
    // Fallback: If no direct tithi provided but adDate is available, fetch asynchronously
    if (adDate) {
      let cancelled = false;
      getTithiInfo(adDate)
        .then((res) => {
          if (!cancelled && res) {
            setResolvedTithi(parseTithiData(res));
          }
        })
        .catch(() => {});
      return () => { cancelled = true; };
    }
  }, [tithi, adDate]);

  const cx = 18;
  const cy = 18;
  const r = 15;

  const paksha = resolvedTithi?.paksha || "SHUKLA";
  const tithiInPaksha = resolvedTithi?.tithiInPaksha || 1;
  const { isFull, isEmpty, pathD } = computeMoonGeometry(paksha, tithiInPaksha, cx, cy, r);

  const pakshaLabel = paksha === "SHUKLA" ? "Śukla Pakṣa" : "Kṛṣṇa Pakṣa";
  const tooltipText = isFull
    ? "Pūrṇimā (Full Moon)"
    : isEmpty
    ? "Amāvāsyā (New Moon)"
    : `${pakshaLabel} — Day ${tithiInPaksha}`;

  return (
    <div
      className={`moon-phase-wrapper ${className}`}
      title={tooltipText}
      style={{ display: "inline-flex", flexDirection: "column", alignItems: "center", gap: 2 }}
    >
      <svg
        viewBox="0 0 36 36"
        width={size}
        height={size}
        className="moon-phase-svg"
        aria-hidden="true"
      >
        {/* Base circle (shadow / dark part of the moon) */}
        <circle
          cx={cx}
          cy={cy}
          r={r}
          className="moon-dark-circle"
          fill={isFull ? "var(--moon-lit, #ffffff)" : "var(--moon-dark, #18181b)"}
        />

        {/* Illuminated portion overlay */}
        {!isFull && !isEmpty && pathD && (
          <path
            d={pathD}
            className="moon-lit-path"
            fill="var(--moon-lit, #ffffff)"
          />
        )}

        {/* Subtle craters/terminator texture overlay (fine lunar aesthetic) */}
        <circle
          cx={cx}
          cy={cy}
          r={r}
          fill="none"
          className="moon-rim-stroke"
          stroke="var(--moon-stroke, #71717a)"
          strokeWidth="1.2"
        />
      </svg>
      <span className="moon-label" aria-hidden="true">Moon</span>
    </div>
  );
}

export default memo(MoonPhase);
