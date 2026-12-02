import { useState, useEffect } from "react";
import SettingsModal from "./SettingsModal";
import { CloseIcon, EditIcon, CheckIcon } from "./Icons";
import { getStoredConfig } from "../services/googleDriveService";

const USER_NAME_STORAGE_KEY = "tricalendar_user_name";
const DEFAULT_USER_NAME = "TriCalendar User";

function getInitials(name) {
  const trimmed = (name || "").trim();
  if (!trimmed || trimmed === DEFAULT_USER_NAME) return "TC";
  const parts = trimmed.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  return parts[0].slice(0, 2).toUpperCase();
}

export default function Header({
  onResetData,
  theme,
  onToggleTheme,
  preferredCalendar,
  onPreferredCalendarChange,
  currentLocation,
  eventsCount = 0,
  onLocationChange,
  onDataReload,
  showSettings: controlledShowSettings,
  settingsSection = null,
  onOpenSettings,
  onOpenSettingsSection,
  onCloseSettings
}) {
  const [internalShowSettings, setInternalShowSettings] = useState(false);
  const isSettingsOpen = controlledShowSettings !== undefined ? controlledShowSettings : internalShowSettings;
  const openSettings = onOpenSettings || (() => setInternalShowSettings(true));
  const closeSettings = onCloseSettings || (() => setInternalShowSettings(false));
  const [showProfile, setShowProfile] = useState(false);

  // Lock background page scroll while User Profile modal is open
  useEffect(() => {
    if (!showProfile) return;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
    };
  }, [showProfile]);
  const [userName, setUserName] = useState(() => {
    try {
      return localStorage.getItem(USER_NAME_STORAGE_KEY) || DEFAULT_USER_NAME;
    } catch {
      return DEFAULT_USER_NAME;
    }
  });
  const [isEditingName, setIsEditingName] = useState(false);
  const [draftName, setDraftName] = useState("");

  const avatarInitials = getInitials(userName);

  const handleStartEditName = () => {
    setDraftName(userName === DEFAULT_USER_NAME ? "" : userName);
    setIsEditingName(true);
  };

  const handleSaveName = (e) => {
    e.preventDefault();
    const cleaned = draftName.trim();
    const nextName = cleaned || DEFAULT_USER_NAME;
    setUserName(nextName);
    try {
      if (cleaned) {
        localStorage.setItem(USER_NAME_STORAGE_KEY, nextName);
      } else {
        localStorage.removeItem(USER_NAME_STORAGE_KEY);
      }
    } catch {
      // Ignore storage write failure
    }
    setIsEditingName(false);
  };

  const handleCloseProfile = () => {
    setIsEditingName(false);
    setShowProfile(false);
  };

  return (
    <header className="app-header">
      <div className="brand">
        <div className="brand-logo" aria-hidden="true">
          <img src="/logo.png" alt="TriCalendar Logo" className="brand-logo-img" />
        </div>
        <div className="brand-text">
          <h1 className="brand-title">TriCalendar</h1>
        </div>
      </div>

      <div className="header-actions">
        {/* Profile Avatar Button */}
        <button
          type="button"
          className="avatar-btn"
          title="User Profile"
          onClick={() => setShowProfile(true)}
          aria-label="User Profile"
        >
          <div className="avatar-circle">
            <span>{avatarInitials}</span>
          </div>
        </button>

        {/* Settings Button */}
        <button
          type="button"
          className="settings-btn"
          title="Settings & Theme"
          onClick={openSettings}
          aria-label="Settings"
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
          </svg>
        </button>
      </div>

      {isSettingsOpen && (
        <SettingsModal
          onClose={closeSettings}
          onResetData={onResetData}
          theme={theme}
          onToggleTheme={onToggleTheme}
          preferredCalendar={preferredCalendar}
          onPreferredCalendarChange={onPreferredCalendarChange}
          currentLocation={currentLocation}
          onLocationChange={onLocationChange}
          onDataReload={onDataReload}
          initialSection={settingsSection}
        />
      )}

      {showProfile && (
        <div className="modal-backdrop" onClick={handleCloseProfile}>
          <div className="modal-card profile-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>User Profile</h2>
              <button
                type="button"
                className="close-icon-btn"
                onClick={handleCloseProfile}
                aria-label="Close"
              >
                <CloseIcon size={14} />
              </button>
            </div>
            <div className="profile-body">
              <div className="avatar-large">{avatarInitials}</div>
              {isEditingName ? (
                <form className="profile-name-edit-form" onSubmit={handleSaveName}>
                  <input
                    type="text"
                    className="profile-name-input"
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") {
                        e.stopPropagation();
                        setIsEditingName(false);
                      }
                    }}
                    placeholder="Enter your name"
                    maxLength={40}
                    autoFocus
                    aria-label="Your name"
                  />
                  <button
                    type="submit"
                    className="profile-save-btn"
                    title="Save name"
                    aria-label="Save name"
                  >
                    <CheckIcon size={13} />
                  </button>
                  <button
                    type="button"
                    className="profile-cancel-btn"
                    onClick={() => setIsEditingName(false)}
                    title="Cancel"
                    aria-label="Cancel editing name"
                  >
                    <CloseIcon size={12} />
                  </button>
                </form>
              ) : (
                <div className="profile-name-row">
                  <h3>{userName}</h3>
                  <button
                    type="button"
                    className="profile-edit-btn"
                    onClick={handleStartEditName}
                    title="Edit name"
                    aria-label="Edit name"
                  >
                    <EditIcon size={14} />
                  </button>
                </div>
              )}
              <p className="profile-meta">Local Calendar Profile</p>
              <div className="profile-stats">
                <div
                  className="p-stat p-stat-clickable"
                  onClick={() => {
                    handleCloseProfile();
                    onOpenSettingsSection?.("backup");
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      handleCloseProfile();
                      onOpenSettingsSection?.("backup");
                    }
                  }}
                  title="Open Backup & Restore settings"
                >
                  <span className="p-num">{getStoredConfig().isConnected ? "Active" : "Off"}</span>
                  <span className="p-lbl">Drive Sync</span>
                </div>
                <div className="p-stat">
                  <span className="p-num">{eventsCount}</span>
                  <span className="p-lbl">Events</span>
                </div>
                <div
                  className="p-stat p-stat-clickable"
                  onClick={() => {
                    handleCloseProfile();
                    onOpenSettingsSection?.("location");
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      handleCloseProfile();
                      onOpenSettingsSection?.("location");
                    }
                  }}
                  title="Open Panchang Location settings"
                >
                  <span className="p-num p-num-location">
                    {(currentLocation || "KATHMANDU")
                      .toLowerCase()
                      .replace(/_/g, " ")
                      .replace(/\b\w/g, (c) => c.toUpperCase())}
                  </span>
                  <span className="p-lbl">Location</span>
                </div>
              </div>

              <button
                type="button"
                className="profile-support-btn"
                onClick={() => {
                  handleCloseProfile();
                  onOpenSettingsSection?.("support");
                }}
              >
                Support Me ❤️
              </button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
