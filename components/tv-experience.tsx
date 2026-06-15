"use client";

import Hls from "hls.js";
import {
  BadgeCheck,
  Calendar,
  Clock3,
  Compass,
  Expand,
  Heart,
  History,
  ListVideo,
  Play,
  Pause,
  Radio,
  Search,
  Signal,
  Sparkles,
  Star,
  Trophy,
  Tv,
  Volume2,
  VolumeX,
  X,
  Settings,
  Monitor
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Channel, Match } from "@/lib/playlist";

type TvExperienceProps = {
  channels: Channel[];
  matches: Match[];
};

type QualityLevel = {
  index: number;
  height: number;
  bitrate: number;
};

const MAX_RECENTS = 12;

const storage = {
  favorites: "livetv:favorites",
  recents: "livetv:recents"
};

function readList(key: string) {
  if (typeof window === "undefined") {
    return [];
  }

  try {
    const value = window.localStorage.getItem(key);
    return value ? (JSON.parse(value) as string[]) : [];
  } catch {
    return [];
  }
}

function writeList(key: string, value: string[]) {
  window.localStorage.setItem(key, JSON.stringify(value));
}

function channelInitials(name: string) {
  const words = name
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (words.length === 0) return "TV";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

function accentIndex(value: string) {
  let sum = 0;
  for (const char of value) {
    sum += char.charCodeAt(0);
  }
  return (sum % 6) + 1;
}

function nowLabel() {
  const date = new Date();
  const datePart = new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric"
  }).format(date);
  
  const timePart = new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit"
  }).format(date);
  
  return `${datePart} · ${timePart}`;
}

export function TvExperience({ channels, matches }: TvExperienceProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const [activeChannelId, setActiveChannelId] = useState(channels[0]?.id ?? "");
  const [query, setQuery] = useState("");
  const [activeGroup, setActiveGroup] = useState("All");
  const [view, setView] = useState<"browse" | "guide">("browse");
  const [favorites, setFavorites] = useState<string[]>([]);
  const [recents, setRecents] = useState<string[]>([]);
  const [isMuted, setIsMuted] = useState(false);
  const [playError, setPlayError] = useState("");
  const [clock, setClock] = useState(nowLabel);
  const [showPlayerChrome, setShowPlayerChrome] = useState(true);
  const [matchTimelineFilter, setMatchTimelineFilter] = useState<"All" | "Live Now" | "Today" | "Tomorrow">("All");
  
  // Custom video features state
  const [playerSize, setPlayerSize] = useState<"normal" | "theater" | "compact">("normal");
  const [qualityLevels, setQualityLevels] = useState<QualityLevel[]>([]);
  const [currentQualityIndex, setCurrentQualityIndex] = useState<number>(-1); // -1 is Auto
  const [showQualityDropdown, setShowQualityDropdown] = useState(false);
  const [showSizeDropdown, setShowSizeDropdown] = useState(false);
  
  // Playback & Volume Control states
  const [isPlaying, setIsPlaying] = useState(false);
  const [volume, setVolume] = useState(1);

  const chromeTimerRef = useRef<number | undefined>(undefined);

  const activeChannel = useMemo(
    () => channels.find((channel) => channel.id === activeChannelId) ?? channels[0],
    [activeChannelId, channels]
  );

  const groups = useMemo(() => {
    const counts = channels.reduce<Record<string, number>>((result, channel) => {
      result[channel.group] = (result[channel.group] ?? 0) + 1;
      return result;
    }, {});

    return [
      ["All", channels.length] as const,
      ["Favorites", favorites.length] as const,
      ...Object.entries(counts).sort((first, second) => second[1] - first[1])
    ];
  }, [channels, favorites.length]);

  const recentChannels = useMemo(
    () =>
      recents
        .map((id) => channels.find((channel) => channel.id === id))
        .filter((channel): channel is Channel => Boolean(channel)),
    [channels, recents]
  );

  const filteredChannels = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();

    return channels.filter((channel) => {
      const matchesGroup =
        activeGroup === "All" ||
        (activeGroup === "Favorites" && favorites.includes(channel.id)) ||
        channel.group === activeGroup;
      const matchesQuery =
        !normalizedQuery ||
        [channel.name, channel.group, channel.country, channel.host]
          .filter(Boolean)
          .some((value) => value!.toLowerCase().includes(normalizedQuery));

      return matchesGroup && matchesQuery;
    });
  }, [activeGroup, channels, favorites, query]);

  // Filter matches based on selected timeline filter
  const filteredMatches = useMemo(() => {
    if (matchTimelineFilter === "All") return matches;
    return matches.filter((match) => match.date === matchTimelineFilter);
  }, [matches, matchTimelineFilter]);

  useEffect(() => {
    setFavorites(readList(storage.favorites));
    setRecents(readList(storage.recents));
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setClock(nowLabel()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    return () => {
      if (chromeTimerRef.current) {
        window.clearTimeout(chromeTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    setShowPlayerChrome(true);

    if (chromeTimerRef.current) {
      window.clearTimeout(chromeTimerRef.current);
    }

    chromeTimerRef.current = window.setTimeout(() => {
      setShowPlayerChrome(false);
    }, 2600);
  }, [activeChannelId]);

  useEffect(() => {
    if (!activeChannel || !videoRef.current) {
      return;
    }

    const video = videoRef.current;
    setPlayError("");
    setQualityLevels([]);
    setCurrentQualityIndex(-1);
    hlsRef.current?.destroy();
    hlsRef.current = null;
    video.pause();
    video.removeAttribute("src");
    video.load();

    // Event listeners to synchronize video playing state
    const handlePlay = () => setIsPlaying(true);
    const handlePause = () => setIsPlaying(false);
    const handleVolumeChange = () => {
      setVolume(video.volume);
      setIsMuted(video.muted);
    };

    video.addEventListener("play", handlePlay);
    video.addEventListener("pause", handlePause);
    video.addEventListener("volumechange", handleVolumeChange);

    if (Hls.isSupported()) {
      const hls = new Hls({
        lowLatencyMode: true,
        backBufferLength: 60,
        enableWorker: true
      });

      hlsRef.current = hls;
      hls.loadSource(activeChannel.url);
      hls.attachMedia(video);
      
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        video.play().catch(() => undefined);
        
        // Extract quality resolution levels from stream
        const levels = hls.levels.map((level, index) => ({
          index,
          height: level.height,
          bitrate: level.bitrate
        }));
        setQualityLevels(levels);
      });

      hls.on(Hls.Events.ERROR, (_, data) => {
        if (data.fatal) {
          setPlayError("This stream did not respond in the browser. Try another channel.");
        }
      });
    } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
      video.src = activeChannel.url;
      video.play().catch(() => undefined);
    } else {
      setPlayError("Your browser cannot play HLS streams directly.");
    }

    setRecents((current) => {
      const next = [activeChannel.id, ...current.filter((id) => id !== activeChannel.id)].slice(
        0,
        MAX_RECENTS
      );
      writeList(storage.recents, next);
      return next;
    });

    return () => {
      video.removeEventListener("play", handlePlay);
      video.removeEventListener("pause", handlePause);
      video.removeEventListener("volumechange", handleVolumeChange);
      hlsRef.current?.destroy();
      hlsRef.current = null;
    };
  }, [activeChannel]);

  const favoriteSet = useMemo(() => new Set(favorites), [favorites]);

  function revealPlayerChrome() {
    setShowPlayerChrome(true);

    if (chromeTimerRef.current) {
      window.clearTimeout(chromeTimerRef.current);
    }

    chromeTimerRef.current = window.setTimeout(() => {
      setShowPlayerChrome(false);
    }, 2600);
  }

  function selectChannel(channel: Channel) {
    setActiveChannelId(channel.id);
    revealPlayerChrome();

    // Scroll player into view smoothly if on mobile
    if (window.innerWidth < 768) {
      document.querySelector(".player-shell")?.scrollIntoView({ behavior: "smooth" });
    }
  }

  function tuneToMatch(match: Match) {
    if (match.channelId) {
      const targetChannel = channels.find((c) => c.id === match.channelId);
      if (targetChannel) {
        selectChannel(targetChannel);
        return;
      }
    }

    // Dynamic fuzzy search fallback if direct ID isn't linked
    const fallback = channels.find((channel) =>
      channel.name.toLowerCase().includes(match.channelName.toLowerCase())
    );
    if (fallback) {
      selectChannel(fallback);
    } else {
      alert(`Broadcasting channel "${match.channelName}" was not found in your playlist.`);
    }
  }

  function changeQuality(index: number) {
    if (hlsRef.current) {
      hlsRef.current.currentLevel = index;
      setCurrentQualityIndex(index);
    }
    setShowQualityDropdown(false);
  }

  function changePlayerSize(size: "normal" | "theater" | "compact") {
    setPlayerSize(size);
    setShowSizeDropdown(false);
  }

  function togglePlay() {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      video.play().catch(() => undefined);
    } else {
      video.pause();
    }
  }

  function toggleMute() {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    setIsMuted(video.muted);
  }

  function handleVolumeSlider(e: React.ChangeEvent<HTMLInputElement>) {
    const video = videoRef.current;
    if (!video) return;
    const newVol = parseFloat(e.target.value);
    video.volume = newVol;
    video.muted = newVol === 0;
    setVolume(newVol);
    setIsMuted(newVol === 0);
  }

  function toggleFavorite(channelId: string) {
    setFavorites((current) => {
      const next = current.includes(channelId)
        ? current.filter((id) => id !== channelId)
        : [channelId, ...current];
      writeList(storage.favorites, next);
      return next;
    });
  }

  // Click outside listener for custom dropdown menu states
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      const target = e.target as HTMLElement;
      if (!target.closest(".selector-wrapper")) {
        setShowQualityDropdown(false);
        setShowSizeDropdown(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  function toggleFullscreen() {
    const player = document.querySelector(".player-shell");
    if (player instanceof HTMLElement) {
      player.requestFullscreen?.();
    }
  }

  if (!activeChannel) {
    return (
      <main className="empty-state">
        <Tv aria-hidden="true" size={48} />
        <h1>No channels found</h1>
        <p>Keep your M3U file in the project root and restart the app.</p>
      </main>
    );
  }

  return (
    <main className="app-shell">
      {/* Topbar Navigation Header */}
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">
            <Radio size={24} aria-hidden="true" />
          </span>
          <span>FIFA LiveTV</span>
        </div>
        <div className="topbar-meta">
          <span>📅 {clock}</span>
          <span>📺 {channels.length} channels loaded</span>
        </div>
      </header>

      {/* Main Grid View */}
      <div className={`player-grid size-${playerSize}`}>
        {/* Left Side: Live Player Panel */}
        <section className="watch-stage" aria-label="Live player">
          <div
            className={
              showPlayerChrome || playError ? "player-shell is-chrome-visible" : "player-shell"
            }
            onClick={revealPlayerChrome}
            onFocusCapture={revealPlayerChrome}
            onMouseMove={revealPlayerChrome}
            onTouchStart={revealPlayerChrome}
          >
            <video ref={videoRef} muted={isMuted} controls playsInline />
            {playError ? (
              <div className="player-error">
                <Signal size={36} aria-hidden="true" />
                <span>{playError}</span>
              </div>
            ) : null}
            <div className="player-overlay">
              <div>
                <span className="eyebrow">
                  <Radio size={14} aria-hidden="true" />
                  Live Stream
                </span>
                <h1>{activeChannel.name}</h1>
                <p>
                  Channel {activeChannel.number.toString().padStart(3, "0")} ·{" "}
                  {activeChannel.group} · {activeChannel.quality}
                </p>
              </div>
              
              <div className="player-actions">
                {/* Custom Play/Pause Control */}
                <button
                  type="button"
                  className="icon-button"
                  onClick={togglePlay}
                  title={isPlaying ? "Pause" : "Play"}
                >
                  {isPlaying ? <Pause size={19} /> : <Play size={19} fill="currentColor" />}
                </button>

                {/* Custom Volume Controls */}
                <div className="volume-control">
                  <button
                    type="button"
                    style={{ background: "transparent", border: 0, padding: 0, cursor: "pointer", display: "flex", alignItems: "center" }}
                    onClick={toggleMute}
                    title={isMuted ? "Unmute" : "Mute"}
                  >
                    {isMuted || volume === 0 ? <VolumeX size={19} /> : <Volume2 size={19} />}
                  </button>
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.05"
                    value={isMuted ? 0 : volume}
                    onChange={handleVolumeSlider}
                    className="volume-slider"
                    title="Volume slider"
                  />
                </div>

                {/* HLS Video Quality Level Switcher */}
                {qualityLevels.length > 0 && (
                  <div className="selector-wrapper">
                    <button
                      type="button"
                      className="icon-button"
                      onClick={() => {
                        setShowSizeDropdown(false);
                        setShowQualityDropdown(!showQualityDropdown);
                      }}
                      title="Video Quality"
                    >
                      <Settings size={19} />
                    </button>
                    {showQualityDropdown && (
                      <div className="selector-dropdown">
                        <button
                          type="button"
                          className={currentQualityIndex === -1 ? "active" : ""}
                          onClick={() => changeQuality(-1)}
                        >
                          Auto Quality
                        </button>
                        {qualityLevels.map((lvl) => (
                          <button
                            key={lvl.index}
                            type="button"
                            className={currentQualityIndex === lvl.index ? "active" : ""}
                            onClick={() => changeQuality(lvl.index)}
                          >
                            {lvl.height}p ({Math.round(lvl.bitrate / 1000)}k)
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Player Layout Resizing Selector */}
                <div className="selector-wrapper">
                  <button
                    type="button"
                    className="icon-button"
                    onClick={() => {
                      setShowQualityDropdown(false);
                      setShowSizeDropdown(!showSizeDropdown);
                    }}
                    title="Player Layout Size"
                  >
                    <Monitor size={19} />
                  </button>
                  {showSizeDropdown && (
                    <div className="selector-dropdown">
                      <button
                        type="button"
                        className={playerSize === "normal" ? "active" : ""}
                        onClick={() => changePlayerSize("normal")}
                      >
                        Normal Grid
                      </button>
                      <button
                        type="button"
                        className={playerSize === "theater" ? "active" : ""}
                        onClick={() => changePlayerSize("theater")}
                      >
                        Theater Mode
                      </button>
                      <button
                        type="button"
                        className={playerSize === "compact" ? "active" : ""}
                        onClick={() => changePlayerSize("compact")}
                      >
                        Compact view
                      </button>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  className={favoriteSet.has(activeChannel.id) ? "icon-button is-active" : "icon-button"}
                  onClick={() => toggleFavorite(activeChannel.id)}
                  aria-label="Toggle favorite"
                  title="Favorite"
                >
                  <Heart size={19} fill="currentColor" aria-hidden="true" />
                </button>
                
                <button
                  type="button"
                  className="icon-button"
                  onClick={toggleFullscreen}
                  aria-label="Fullscreen"
                  title="Fullscreen"
                >
                  <Expand size={19} aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Right Side: Channel Details Panel */}
        <aside className="now-panel" aria-label="Current channel details">
          <div className={`channel-mark accent-${accentIndex(activeChannel.name)}`}>
            {activeChannel.logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={activeChannel.logo} alt="" />
            ) : (
              <span>{channelInitials(activeChannel.name)}</span>
            )}
          </div>
          <h2>{activeChannel.name}</h2>
          <dl>
            <div>
              <dt>Category / Group</dt>
              <dd>{activeChannel.group}</dd>
            </div>
            <div>
              <dt>Country / Region</dt>
              <dd>{activeChannel.country ?? "Global"}</dd>
            </div>
            <div>
              <dt>Host Server</dt>
              <dd>{activeChannel.host}</dd>
            </div>
          </dl>
        </aside>
      </div>

      {/* Redesigned Match Center & Fixtures Schedule */}
      <section className="matches-section">
        <h2 className="section-title">
          <Trophy size={22} className="text-yellow" />
          Live Matches & Upcoming Fixtures
        </h2>
        
        {/* Match Timeline Date Filtering */}
        <nav className="timeline-nav" aria-label="Filter matches by date">
          <button
            type="button"
            className={matchTimelineFilter === "All" ? "timeline-tab active" : "timeline-tab"}
            onClick={() => setMatchTimelineFilter("All")}
          >
            All Matches
          </button>
          <button
            type="button"
            className={matchTimelineFilter === "Live Now" ? "timeline-tab active" : "timeline-tab"}
            onClick={() => setMatchTimelineFilter("Live Now")}
          >
            <span className="live-dot" /> Live Now
          </button>
          <button
            type="button"
            className={matchTimelineFilter === "Today" ? "timeline-tab active" : "timeline-tab"}
            onClick={() => setMatchTimelineFilter("Today")}
          >
            Today
          </button>
          <button
            type="button"
            className={matchTimelineFilter === "Tomorrow" ? "timeline-tab active" : "timeline-tab"}
            onClick={() => setMatchTimelineFilter("Tomorrow")}
          >
            Tomorrow
          </button>
        </nav>

        {/* Fixtures Display Grid */}
        <div className="matches-grid">
          {filteredMatches.map((match) => (
            <div key={match.id} className="match-card">
              <div className="match-header">
                <span className="match-league">{match.league}</span>
                {match.date === "Live Now" ? (
                  <span className="live-indicator">
                    <span className="live-dot" /> Live
                  </span>
                ) : (
                  <span className="match-status">{match.date}</span>
                )}
              </div>

              <div className="match-teams">
                <div className="team">
                  <span className="team-flag">{match.homeFlag}</span>
                  <span className="team-name">{match.homeTeam}</span>
                </div>
                <div className="vs-badge">vs</div>
                <div className="team">
                  <span className="team-flag">{match.awayFlag}</span>
                  <span className="team-name">{match.awayTeam}</span>
                </div>
              </div>

              <div className="match-footer">
                <span className="match-time">
                  <Clock3 size={14} style={{ display: "inline", marginRight: "6px" }} />
                  {match.time}
                </span>

                {match.date === "Live Now" || match.date === "Today" ? (
                  <button
                    type="button"
                    className={`watch-btn ${match.date === "Live Now" ? "live" : ""}`}
                    onClick={() => tuneToMatch(match)}
                  >
                    <Play size={12} fill="currentColor" />
                    Tune In ({match.channelName})
                  </button>
                ) : (
                  <button type="button" className="watch-btn upcoming" disabled>
                    <Calendar size={12} />
                    {match.time}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        {filteredMatches.length === 0 ? (
          <div className="no-results">
            <Trophy size={32} />
            <h2>No matches scheduled</h2>
            <p>Check back later for update fixtures and matches.</p>
          </div>
        ) : null}
      </section>

      {/* Channel Browsing Section */}
      <section className="control-surface" aria-label="Channel browser">
        <h2 className="section-title">
          <Compass size={22} />
          Explore TV Channels
        </h2>

        <div className="toolbar">
          {/* Search box for filtering channels */}
          <div className="search-box">
            <Search size={18} aria-hidden="true" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search channels, regions, hosts..."
              aria-label="Search channels"
            />
            {query ? (
              <button type="button" onClick={() => setQuery("")} aria-label="Clear search" title="Clear">
                <X size={16} aria-hidden="true" />
              </button>
            ) : null}
          </div>

          {/* Segmented layout browser vs guide */}
          <div className="segmented" aria-label="View mode">
            <button
              type="button"
              className={view === "browse" ? "selected" : ""}
              onClick={() => setView("browse")}
            >
              <ListVideo size={16} aria-hidden="true" />
              Browse Grid
            </button>
            <button
              type="button"
              className={view === "guide" ? "selected" : ""}
              onClick={() => setView("guide")}
            >
              <Compass size={16} aria-hidden="true" />
              EPG Guide
            </button>
          </div>
        </div>

        {/* Group Filter Strip */}
        <div className="group-strip" aria-label="Channel groups">
          {groups.map(([group, count]) => (
            <button
              key={group}
              type="button"
              className={activeGroup === group ? "selected" : ""}
              onClick={() => setActiveGroup(group)}
            >
              <span>{group}</span>
              <b>({count})</b>
            </button>
          ))}
        </div>

        {/* Recently Watched Rail */}
        {recentChannels.length > 0 ? (
          <section className="rail" aria-label="Recently watched">
            <div className="section-heading" style={{ display: "flex", gap: "8px", marginBottom: "12px", color: "var(--text-muted)" }}>
              <History size={17} aria-hidden="true" />
              <h2>Recently Watched</h2>
            </div>
            <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
              {recentChannels.map((channel) => (
                <button
                  key={channel.id}
                  type="button"
                  className={channel.id === activeChannel.id ? "mini-channel selected" : "mini-channel"}
                  onClick={() => selectChannel(channel)}
                  style={{
                    background: "rgba(255,255,255,0.03)",
                    border: "1px solid var(--panel-border)",
                    padding: "8px 16px",
                    borderRadius: "20px",
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    gap: "8px"
                  }}
                >
                  <span className="mini-mark">{channelInitials(channel.name)}</span>
                  <span style={{ fontSize: "0.85rem", fontWeight: "600" }}>{channel.name}</span>
                </button>
              ))}
            </div>
          </section>
        ) : null}

        {/* Main Channel Grid / List View */}
        {view === "browse" ? (
          <section className="channel-grid" aria-label="Channels">
            {filteredChannels.map((channel) => (
              <article
                key={channel.id}
                className={channel.id === activeChannel.id ? "channel-card selected" : "channel-card"}
              >
                <button type="button" className="channel-main" onClick={() => selectChannel(channel)}>
                  <span className={`channel-mark small accent-${accentIndex(channel.name)}`}>
                    {channel.logo ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={channel.logo} alt="" />
                    ) : (
                      <span>{channelInitials(channel.name)}</span>
                    )}
                  </span>
                  <span className="channel-copy">
                    <strong>{channel.name}</strong>
                    <span>
                      {channel.group} · {channel.quality}
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  className={favoriteSet.has(channel.id) ? "favorite-button active" : "favorite-button"}
                  onClick={() => toggleFavorite(channel.id)}
                  aria-label={`Favorite ${channel.name}`}
                  title="Favorite"
                >
                  <Star size={17} fill="currentColor" aria-hidden="true" />
                </button>
              </article>
            ))}
          </section>
        ) : (
          <section className="guide-table" aria-label="Live guide">
            {filteredChannels.map((channel, index) => (
              <button
                key={channel.id}
                type="button"
                className={channel.id === activeChannel.id ? "guide-row selected" : "guide-row"}
                onClick={() => selectChannel(channel)}
              >
                <span className="guide-number">{channel.number.toString().padStart(3, "0")}</span>
                <span className="mini-mark">{channelInitials(channel.name)}</span>
                <span className="guide-name">{channel.name}</span>
                <span className="guide-program">
                  <Clock3 size={15} aria-hidden="true" />
                  Live stream feed block {((index % 4) + 1).toString()}
                </span>
                <span className="guide-spark">
                  {channel.quality}
                </span>
              </button>
            ))}
          </section>
        )}

        {filteredChannels.length === 0 ? (
          <div className="no-results">
            <Search size={32} />
            <h2>No channels match your search</h2>
            <p>Try searching for another keyword or select a different category.</p>
          </div>
        ) : null}
      </section>
    </main>
  );
}
