import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, Search, X } from 'lucide-react';
import type { EvaluatedPlayer, ScenarioInputs } from '../data/basketballData';
import { comparePlayers, type CompareResponse, type RankedPlayer } from '../services/shotLabApi';
import { useModelCatalog } from '../services/ModelCatalogContext';
import { PlayerPortrait } from './PlayerPortrait';

interface BestPlayerScreenProps {
  scenario: ScenarioInputs;
  onScenarioChange: (next: ScenarioInputs) => void;
  onSelectPlayer: (player: EvaluatedPlayer) => void;
}

interface LabelPlacement {
  player: EvaluatedPlayer;
  cx: number;
  cy: number;
  lx: number;
  ly: number;
  anchor: 'start' | 'end' | 'middle';
}

type ModelEvaluatedPlayer = EvaluatedPlayer & {
  historyGroup: 'high' | 'low';
  zonePriorAttempts: number;
  overallPriorAttempts: number;
};

function findCatalogTeam(teams: { id: string; name: string; abbreviation: string }[], label: string) {
  const query = label.trim().toLowerCase();
  if (!query) return undefined;
  return teams.find((team) =>
    team.name.toLowerCase() === query ||
    team.abbreviation.toLowerCase() === query ||
    team.name.toLowerCase().endsWith(query)
  );
}

function normalisePeriodClock(value: string): string | null {
  const match = value.trim().match(/^(\d{1,2}):([0-5]\d)$/);
  if (!match) return null;
  return `${match[1].padStart(2, '0')}:${match[2]}`;
}

function toModelEvaluatedPlayer(player: RankedPlayer): ModelEvaluatedPlayer {
  const probability = Number(player.make_probability_pct);
  const historyGroup = player.zone_prior_attempts >= 50 ? 'high' : 'low';
  const position = ['G', 'F', 'C', '—'].includes(player.position)
    ? (player.position as 'G' | 'F' | 'C' | '—')
    : '—';

  return {
    id: player.id,
    name: player.name,
    team: player.team,
    teamAbbr: player.team_abbr,
    number: player.number || '—',
    position,
    // These legacy profile fields are retained only to satisfy the existing player-screen type.
    // They are not used for the Screen 1 ranking or scatter-plot calculations.
    experienceGroup: historyGroup === 'high' ? 'veteran' : 'early',
    baseClutch: probability,
    creationIndex: player.zone_prior_attempts,
    perimeterRating: player.zone_fg_pct,
    interiorRating: player.zone_fg_pct,
    deepRangeRating: player.zone_fg_pct,
    cornerRating: player.zone_fg_pct,
    clutchFactor: probability,
    notable: false,
    makeProb: probability,
    makeProbExact: probability,
    // The x-axis is a real historical feature from the API, not the old illustrative TSA score.
    xValue: Number(player.zone_fg_pct),
    historyGroup,
    zonePriorAttempts: Number(player.zone_prior_attempts),
    overallPriorAttempts: Number(player.prior_attempts),
  };
}

export const BestPlayerScreen: React.FC<BestPlayerScreenProps> = ({
  scenario,
  onScenarioChange,
  onSelectPlayer,
}) => {
  const { catalog, loading: catalogLoading, error: catalogError } = useModelCatalog();
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [pinnedId, setPinnedId] = useState<string | null>(null);
  const [searchFocused, setSearchFocused] = useState<boolean>(false);
  const [shotX, setShotX] = useState<string>('0');
  const [shotY, setShotY] = useState<string>('24');
  const [shotAction, setShotAction] = useState<string>('jump shot');
  const [comparisonResult, setComparisonResult] = useState<CompareResponse | null>(null);
  const [comparisonLoading, setComparisonLoading] = useState<boolean>(false);
  const [comparisonError, setComparisonError] = useState<string | null>(null);

  const rankingRowRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const comparisonRequestRef = useRef<number>(0);

  // Run the real 49-feature model for every eligible player under identical conditions.
  useEffect(() => {
    if (!catalog) return;

    const requestId = ++comparisonRequestRef.current;
    const defensiveTeam = findCatalogTeam(catalog.teams, scenario.defensiveTeam);
    const offensiveTeam = scenario.offensiveTeam
      ? findCatalogTeam(catalog.teams, scenario.offensiveTeam)
      : undefined;
    const defender = defensiveTeam
      ? catalog.players.find(
          (player) => player.team_id === defensiveTeam.id && player.name === scenario.defender
        )
      : undefined;
    const period = scenario.quarter.trim().toUpperCase() === 'OT'
      ? 5
      : Number(scenario.quarter);
    const clock = normalisePeriodClock(scenario.timeRemaining);
    const x = shotX.trim() === '' ? Number.NaN : Number(shotX);
    const y = shotY.trim() === '' ? Number.NaN : Number(shotY);

    if (!defensiveTeam) {
      setComparisonResult(null);
      setComparisonError('Choose a defensive team from the model catalog.');
      setComparisonLoading(false);
      return;
    }
    if (offensiveTeam && offensiveTeam.id === defensiveTeam.id) {
      setComparisonResult(null);
      setComparisonError('Offensive and defensive teams must be different.');
      setComparisonLoading(false);
      return;
    }
    if (!Number.isInteger(period) || period < 1 || period > 10) {
      setComparisonResult(null);
      setComparisonError('Choose a valid quarter or overtime period.');
      setComparisonLoading(false);
      return;
    }
    if (!clock) {
      setComparisonResult(null);
      setComparisonError('Enter the period clock as M:SS, for example 0:08.');
      setComparisonLoading(false);
      return;
    }
    if (!Number.isFinite(x) || x < -25 || x > 25 || !Number.isFinite(y) || y < -5.25 || y > 41.75) {
      setComparisonResult(null);
      setComparisonError('Enter a half-court location with X between -25 and 25 ft and Y between -5.25 and 41.75 ft.');
      setComparisonLoading(false);
      return;
    }
    if (!catalog.action_types.includes(shotAction)) {
      setComparisonResult(null);
      setComparisonError('Choose a supported shot action from the model catalog.');
      setComparisonLoading(false);
      return;
    }

    setComparisonError(null);
    const timer = window.setTimeout(async () => {
      setComparisonLoading(true);
      setComparisonResult(null);
      try {
        const result = await comparePlayers({
          offensive_team_id: offensiveTeam?.id ?? null,
          opponent_team_id: defensiveTeam.id,
          defender_id: defender?.id ?? null,
          x_ft: x,
          y_ft: y,
          period,
          clock,
          action_type: shotAction,
          venue: 'neutral',
        });
        if (requestId === comparisonRequestRef.current) {
          setComparisonResult(result);
          setComparisonError(null);
        }
      } catch (err) {
        if (requestId === comparisonRequestRef.current) {
          setComparisonResult(null);
          setComparisonError(err instanceof Error ? err.message : 'The model comparison request failed.');
        }
      } finally {
        if (requestId === comparisonRequestRef.current) {
          setComparisonLoading(false);
        }
      }
    }, 250);

    return () => {
      window.clearTimeout(timer);
    };
  }, [
    catalog,
    scenario.timeRemaining,
    scenario.quarter,
    scenario.defensiveTeam,
    scenario.defender,
    scenario.offensiveTeam,
    shotX,
    shotY,
    shotAction,
  ]);

  const rankedPlayers = useMemo<ModelEvaluatedPlayer[]>(
    () => comparisonResult?.players.map(toModelEvaluatedPlayer) ?? [],
    [comparisonResult]
  );

  const bestPlayer = rankedPlayers[0];

  // Currently selected player defaults to #1 highest-ranked player if none selected or filtered out
  const selectedPlayer = useMemo(() => {
    if (selectedPlayerId) {
      const found = rankedPlayers.find((p) => p.id === selectedPlayerId);
      if (found) return found;
    }
    return bestPlayer ?? null;
  }, [rankedPlayers, selectedPlayerId, bestPlayer]);

  const selectedRank = useMemo(() => {
    if (!selectedPlayer) return 1;
    const idx = rankedPlayers.findIndex((p) => p.id === selectedPlayer.id);
    return idx >= 0 ? idx + 1 : 1;
  }, [rankedPlayers, selectedPlayer]);

  const selectedDefensiveTeam = findCatalogTeam(catalog?.teams ?? [], scenario.defensiveTeam);
  const availableDefenders = useMemo(
    () => catalog?.players.filter((player) => player.team_id === selectedDefensiveTeam?.id) ?? [],
    [catalog, selectedDefensiveTeam?.id]
  );

  const updateField = <K extends keyof ScenarioInputs>(
    key: K,
    value: ScenarioInputs[K]
  ) => {
    onScenarioChange({ ...scenario, [key]: value });
  };

  const selectPlayerOnDashboard = (
    player: EvaluatedPlayer,
    scrollListIntoView = false
  ) => {
    setSelectedPlayerId(player.id);
    if (pinnedId && pinnedId !== player.id) {
      setPinnedId(null);
      setSearchQuery('');
    }
    if (scrollListIntoView) {
      const el = rankingRowRefs.current[player.id];
      el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  };

  // Search filtering strictly within the currently generated scatter plot players
  const normalizedQuery = searchQuery.trim().toLowerCase();

  const searchMatches = useMemo(() => {
    if (!normalizedQuery) return [];
    return rankedPlayers.filter(
      (p) =>
        p.name.toLowerCase().includes(normalizedQuery) ||
        p.team.toLowerCase().includes(normalizedQuery) ||
        p.teamAbbr.toLowerCase().includes(normalizedQuery)
    );
  }, [rankedPlayers, normalizedQuery]);

  const searchMatchIds = useMemo(() => {
    if (!normalizedQuery) return null;
    return new Set(searchMatches.map((p) => p.id));
  }, [normalizedQuery, searchMatches]);

  const pinnedPlayer = pinnedId
    ? rankedPlayers.find((p) => p.id === pinnedId) ?? null
    : null;

  const isSearchActive = normalizedQuery.length > 0 || pinnedPlayer !== null;

  const handleSelectSearchResult = (player: EvaluatedPlayer) => {
    setPinnedId(player.id);
    setSearchQuery(player.name);
    setSearchFocused(false);
    setHoveredId(null);
    selectPlayerOnDashboard(player, true);
  };

  const handleClearSearch = () => {
    setSearchQuery('');
    setPinnedId(null);
    setHoveredId(null);
  };

  // Detailed NBA-style scatter plot dimensions (SVG viewBox: 0 0 780 480)
  const plotLeft = 54;
  const plotRight = 754;
  const plotTop = 26;
  const plotBottom = 434;
  const plotWidth = plotRight - plotLeft;
  const plotHeight = plotBottom - plotTop;

  const xMin = 0;
  const xMax = 100;
  const yMin = 0;
  const yMax = 100;

  const mapX = (val: number) =>
    plotLeft + Math.max(0, Math.min(1, (val - xMin) / (xMax - xMin))) * plotWidth;

  const mapY = (val: number) =>
    plotBottom - Math.max(0, Math.min(1, (val - yMin) / (yMax - yMin))) * plotHeight;

  // League-average reference crosshairs
  const { avgX, avgY } = useMemo(() => {
    if (rankedPlayers.length === 0) return { avgX: 20, avgY: 46 };
    const sumX = rankedPlayers.reduce((acc, p) => acc + p.xValue, 0);
    const sumY = rankedPlayers.reduce((acc, p) => acc + p.makeProbExact, 0);
    return {
      avgX: sumX / rankedPlayers.length,
      avgY: sumY / rankedPlayers.length,
    };
  }, [rankedPlayers]);

  const hoveredPlayer = hoveredId
    ? rankedPlayers.find((p) => p.id === hoveredId) ?? null
    : null;

  const singleSearchMatch =
    !pinnedPlayer && searchMatches.length === 1 ? searchMatches[0] : null;

  const focusedSearchPlayer = pinnedPlayer ?? singleSearchMatch;

  // Active player shown in the floating scatter plot card
  const activeCardPlayer =
    hoveredPlayer ?? focusedSearchPlayer ?? selectedPlayer ?? bestPlayer;

  // Floating player card geometry (154 x 146 inside SVG coordinates)
  const cardWidth = 154;
  const cardHeight = 146;

  const cardPosition = useMemo(() => {
    if (!activeCardPlayer) return { x: 584, y: 24, dotX: 620, dotY: 185 };
    const dotX = mapX(activeCardPlayer.xValue);
    const dotY = mapY(activeCardPlayer.makeProbExact);

    let x = dotX - cardWidth / 2;
    let y = dotY - cardHeight - 20;

    if (y < 14) {
      y = Math.max(14, Math.min(dotY - cardHeight / 2, plotBottom - cardHeight - 8));
      x = dotX > plotLeft + plotWidth * 0.55 ? dotX - cardWidth - 24 : dotX + 24;
    }

    x = Math.max(plotLeft + 8, Math.min(x, plotRight - cardWidth - 4));
    y = Math.max(12, Math.min(y, plotBottom - cardHeight - 8));

    return { x, y, dotX, dotY };
  }, [activeCardPlayer]);

  // Compute non-overlapping perimeter & notable player callout labels with leader lines
  const calloutLabels = useMemo<LabelPlacement[]>(() => {
    if (rankedPlayers.length === 0) return [];

    const cardRect = {
      x1: cardPosition.x - 10,
      y1: cardPosition.y - 10,
      x2: cardPosition.x + cardWidth + 10,
      y2: cardPosition.y + cardHeight + 10,
    };

    const candidates = rankedPlayers
      .filter((p) => p.id !== activeCardPlayer?.id)
      .map((p) => {
        const cx = mapX(p.xValue);
        const cy = mapY(p.makeProbExact);
        const dx = (p.xValue - avgX) / 14;
        const dy = (p.makeProbExact - avgY) / 14;
        const edgeDistance = Math.hypot(dx, dy);
        const priority = (p.notable ? 2.1 : 0) + edgeDistance;
        return { player: p, cx, cy, priority };
      })
      .sort((a, b) => b.priority - a.priority);

    const occupied: Array<{ x1: number; y1: number; x2: number; y2: number }> = [
      cardRect,
    ];
    const placements: LabelPlacement[] = [];

    const offsets: Array<{ dx: number; dy: number; anchor: 'start' | 'end' | 'middle' }> = [
      { dx: 12, dy: -13, anchor: 'start' },
      { dx: -12, dy: -13, anchor: 'end' },
      { dx: 12, dy: 16, anchor: 'start' },
      { dx: -12, dy: 16, anchor: 'end' },
      { dx: 0, dy: -18, anchor: 'middle' },
      { dx: 0, dy: 20, anchor: 'middle' },
    ];

    const intersects = (
      a: { x1: number; y1: number; x2: number; y2: number },
      b: { x1: number; y1: number; x2: number; y2: number }
    ) => !(a.x2 < b.x1 || a.x1 > b.x2 || a.y2 < b.y1 || a.y1 > b.y2);

    for (const item of candidates) {
      if (placements.length >= 24) break;
      if (!item.player.notable && placements.length >= 16) continue;

      const labelW = item.player.name.length * 5.2 + 8;
      const labelH = 12;

      for (const off of offsets) {
        const lx = item.cx + off.dx;
        const ly = item.cy + off.dy;

        const x1 =
          off.anchor === 'start'
            ? lx
            : off.anchor === 'end'
              ? lx - labelW
              : lx - labelW / 2;
        const x2 = x1 + labelW;
        const y1 = ly - labelH + 2;
        const y2 = ly + 3;

        if (x1 < plotLeft + 4 || x2 > plotRight - 4 || y1 < plotTop + 4 || y2 > plotBottom - 6) {
          continue;
        }

        const box = { x1: x1 - 3, y1: y1 - 2, x2: x2 + 3, y2: y2 + 2 };
        if (occupied.some((occ) => intersects(box, occ))) {
          continue;
        }

        occupied.push(box);
        placements.push({
          player: item.player,
          cx: item.cx,
          cy: item.cy,
          lx,
          ly,
          anchor: off.anchor,
        });
        break;
      }
    }

    return placements;
  }, [rankedPlayers, activeCardPlayer, cardPosition, avgX, avgY]);

  const yTicks = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
  const xTicks = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100];

  const cardConnectX = Math.max(
    cardPosition.x,
    Math.min(cardPosition.dotX, cardPosition.x + cardWidth)
  );
  const cardConnectY = Math.max(
    cardPosition.y,
    Math.min(cardPosition.dotY, cardPosition.y + cardHeight)
  );

  // Max probability scale for ranking list progress bars
  const maxRankProb = bestPlayer ? Math.max(bestPlayer.makeProbExact, 70) : 75;

  return (
    <div className="min-h-screen bg-[#091224] text-white flex flex-col items-center justify-center px-4 py-5 sm:px-7 sm:py-6">
      <main className="w-full max-w-[1320px] border border-white/20 bg-[#0b1529] px-5 py-5 sm:px-8 sm:py-6">
        {/* Top Centered Title: SHOT LAB */}
        <header className="relative flex flex-col items-center mb-5">
          <h1 className="text-xl sm:text-2xl font-semibold tracking-[0.16em] uppercase text-white border-b border-white/40 pb-1">
            SHOT LAB
          </h1>
          <div className="mt-1.5 flex items-center gap-2 text-[11px] tracking-[0.12em] text-slate-300">
            <span className="uppercase font-medium">NBA SHOT ANALYTICS</span>
            <span aria-hidden="true" className="text-slate-500">·</span>
            <span className="tracking-normal text-slate-400">
              {comparisonResult
                ? `Model predictions · data through ${comparisonResult.data_through}`
                : 'Historical model comparison'}
            </span>
          </div>
        </header>

        {/* Top Input Fields: Exact 2-row x 3-column layout */}
        <section
          aria-label="Game situation inputs"
          className="mb-5 space-y-3 text-sm"
        >
          {/* Row 1 */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-8 gap-y-2.5">
            <label className="flex items-baseline gap-2.5">
              <span className="text-slate-200 whitespace-nowrap shrink-0">
                Period Clock:
              </span>
              <input
                type="text"
                value={scenario.timeRemaining}
                onChange={(e) => updateField('timeRemaining', e.target.value)}
                placeholder="0:08"
                className="w-24 bg-transparent border-b border-white/35 focus:border-[#f97316] focus:outline-none px-1 py-0.5 text-white font-mono tabular-nums text-sm transition-colors"
              />
            </label>

            <label className="flex items-baseline gap-2.5">
              <span className="text-slate-200 whitespace-nowrap shrink-0">
                Quarter:
              </span>
              <select
                value={scenario.quarter}
                onChange={(e) => updateField('quarter', e.target.value)}
                className="w-24 bg-transparent border-b border-white/35 focus:border-[#f97316] focus:outline-none px-1 py-0.5 text-white font-mono text-sm cursor-pointer transition-colors"
              >
                <option value="1">1</option>
                <option value="2">2</option>
                <option value="3">3</option>
                <option value="4">4</option>
                <option value="OT">OT</option>
              </select>
            </label>

            <label className="flex items-baseline gap-2.5">
              <span className="text-slate-200 whitespace-nowrap shrink-0">
                Defensive Team:
              </span>
              <select
                value={findCatalogTeam(catalog?.teams ?? [], scenario.defensiveTeam)?.id ?? ''}
                disabled={!catalog || catalogLoading}
                onChange={(e) => {
                  const nextTeam = catalog?.teams.find((team) => team.id === e.target.value);
                  if (!nextTeam) return;
                  const nextDefender = catalog?.players.find((player) => player.team_id === nextTeam.id);
                  onScenarioChange({
                    ...scenario,
                    defensiveTeam: nextTeam.name,
                    defender: nextDefender?.name ?? '',
                    offensiveTeam: findCatalogTeam(catalog?.teams ?? [], scenario.offensiveTeam)?.id === nextTeam.id ? '' : scenario.offensiveTeam,
                  });
                }}
                className="w-40 bg-transparent border-b border-white/35 focus:border-[#f97316] focus:outline-none px-1 py-0.5 text-white text-sm cursor-pointer transition-colors disabled:opacity-50"
              >
                {(catalog?.teams ?? []).map((team) => (
                  <option key={team.id} value={team.id}>
                    {team.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Row 2 */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-8 gap-y-2.5">
            <label className="flex items-baseline gap-2.5">
              <span className="text-slate-200 whitespace-nowrap shrink-0">
                Defender:
              </span>
              <select
                value={availableDefenders.some((player) => player.name === scenario.defender) ? scenario.defender : ''}
                onChange={(e) => updateField('defender', e.target.value)}
                disabled={!catalog || availableDefenders.length === 0}
                className="w-40 bg-transparent border-b border-white/35 focus:border-[#f97316] focus:outline-none px-1 py-0.5 text-white text-sm cursor-pointer transition-colors disabled:opacity-50"
              >
                <option value="">No specific defender</option>
                {availableDefenders.map((player) => (
                  <option key={player.id} value={player.name}>
                    {player.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex items-baseline gap-2.5 sm:col-span-2">
              <span className="text-slate-200 whitespace-nowrap shrink-0">
                Offensive Team (optional):
              </span>
              <select
                value={findCatalogTeam(catalog?.teams ?? [], scenario.offensiveTeam)?.id ?? ''}
                onChange={(e) => {
                  const nextTeam = catalog?.teams.find((team) => team.id === e.target.value);
                  updateField('offensiveTeam', nextTeam?.name ?? '');
                }}
                disabled={!catalog || catalogLoading}
                className="w-40 bg-transparent border-b border-white/35 focus:border-[#f97316] focus:outline-none px-1 py-0.5 text-white text-sm cursor-pointer transition-colors disabled:opacity-50"
              >
                <option value="">All Teams</option>
                {(catalog?.teams ?? []).filter((team) => team.id !== findCatalogTeam(catalog?.teams ?? [], scenario.defensiveTeam)?.id).map((team) => (
                  <option key={team.id} value={team.id}>
                    {team.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Row 3: shared shot context required by Hayden's prediction model */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-8 gap-y-2.5">
            <label className="flex items-baseline gap-2.5">
              <span className="text-slate-200 whitespace-nowrap shrink-0">Shot X (ft):</span>
              <input
                type="number"
                min="-25"
                max="25"
                step="0.1"
                value={shotX}
                onChange={(e) => setShotX(e.target.value)}
                className="w-24 bg-transparent border-b border-white/35 focus:border-[#f97316] focus:outline-none px-1 py-0.5 text-white font-mono text-sm"
              />
            </label>
            <label className="flex items-baseline gap-2.5">
              <span className="text-slate-200 whitespace-nowrap shrink-0">Shot Y (ft):</span>
              <input
                type="number"
                min="-5.25"
                max="41.75"
                step="0.1"
                value={shotY}
                onChange={(e) => setShotY(e.target.value)}
                className="w-24 bg-transparent border-b border-white/35 focus:border-[#f97316] focus:outline-none px-1 py-0.5 text-white font-mono text-sm"
              />
            </label>
            <label className="flex items-baseline gap-2.5">
              <span className="text-slate-200 whitespace-nowrap shrink-0">Shot Action:</span>
              <select
                value={shotAction}
                onChange={(e) => setShotAction(e.target.value)}
                disabled={!catalog}
                className="w-36 bg-transparent border-b border-white/35 focus:border-[#f97316] focus:outline-none px-1 py-0.5 text-white text-sm cursor-pointer disabled:opacity-50"
              >
                {(catalog?.action_types ?? ['jump shot']).map((action) => (
                  <option key={action} value={action}>{action}</option>
                ))}
              </select>
            </label>
          </div>

          <div className="text-[10px] text-slate-500">
            Shot coordinates are in feet from the basket: negative X is left; positive Y points away from the baseline. Every player is evaluated at the same location and action.
          </div>
          <div className="min-h-5 text-[11px] text-slate-400" aria-live="polite">
            {catalogLoading && 'Loading historical NBA player catalog…'}
            {!catalogLoading && catalogError && <span className="text-red-300">Catalog error: {catalogError}</span>}
            {comparisonLoading && <span className="text-sky-300">Calculating player probabilities with Hayden's model…</span>}
            {!comparisonLoading && comparisonError && <span className="text-red-300">Model comparison: {comparisonError}</span>}
            {!comparisonLoading && !comparisonError && comparisonResult && (
              <span className="text-emerald-300">
                {comparisonResult.evaluated_count} players evaluated · {comparisonResult.skipped_count} skipped · model {comparisonResult.model_version} · data through {comparisonResult.data_through}
              </span>
            )}
          </div>
        </section>

        {/* Main Body: Large Scatter Plot on Left, Selected Player Info Card + Full Scrollable Ranking List on Right */}
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-6 items-stretch">
          {/* LEFT: Detailed League-Wide Scatter Plot */}
          <section
            aria-label="Predicted shot probability scatter plot"
            className="w-full border border-white/15 bg-[#070f20] px-3 pt-3 pb-2 flex flex-col justify-between"
          >
            {/* Plot Top Bar: Quiet Legend + Compact Player Search */}
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 mb-1.5 px-1">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[11px] text-slate-300">
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="inline-block w-2.5 h-2.5 rounded-full bg-[#3b82f6] border border-white/80"
                    aria-hidden="true"
                  />
                  50+ Prior Zone Attempts
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="inline-block w-2.5 h-2.5 rounded-full bg-[#f97316] border border-white/80"
                    aria-hidden="true"
                  />
                  Fewer Than 50 Prior Zone Attempts
                </span>
              </div>

              {/* Search specific player inside the generated scatter plot */}
              <div className="relative w-full sm:w-56">
                <div className="flex items-center gap-1.5 border-b border-white/30 focus-within:border-[#f97316] pb-0.5 transition-colors">
                  <Search
                    className="w-3.5 h-3.5 text-slate-400 shrink-0"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={searchQuery}
                    onFocus={() => setSearchFocused(true)}
                    onBlur={() => setTimeout(() => setSearchFocused(false), 140)}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setPinnedId(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && searchMatches.length > 0) {
                        e.preventDefault();
                        handleSelectSearchResult(searchMatches[0]);
                      } else if (e.key === 'Escape') {
                        handleClearSearch();
                      }
                    }}
                    placeholder="Search player in plot..."
                    aria-label="Search for a player in the scatter plot"
                    className="w-full bg-transparent text-xs text-white placeholder:text-slate-500 focus:outline-none py-0.5"
                  />
                  {(searchQuery || pinnedPlayer) && (
                    <button
                      type="button"
                      onClick={handleClearSearch}
                      aria-label="Clear player search"
                      className="text-slate-400 hover:text-[#f97316] transition-colors cursor-pointer shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Search Results Dropdown */}
                {searchFocused && normalizedQuery.length > 0 && (
                  <div
                    role="listbox"
                    aria-label="Matching players in scatter plot"
                    className="absolute right-0 top-full mt-1 w-full max-h-52 overflow-y-auto bg-[#0d1930] border border-white/25 z-20 shadow-lg shotlab-scroll"
                  >
                    {searchMatches.length === 0 ? (
                      <div className="px-2.5 py-2 text-xs text-slate-400">
                        No player found in current plot
                      </div>
                    ) : (
                      searchMatches.slice(0, 8).map((player) => (
                        <button
                          key={player.id}
                          type="button"
                          role="option"
                          aria-selected={pinnedPlayer?.id === player.id}
                          onMouseDown={(e) => {
                            e.preventDefault();
                            handleSelectSearchResult(player);
                          }}
                          className="w-full px-2.5 py-1.5 flex items-center justify-between gap-2 text-left text-xs text-slate-200 hover:bg-[#f97316]/15 hover:text-white border-b border-white/5 last:border-b-0 transition-colors cursor-pointer"
                        >
                          <span className="truncate">
                            {player.name}{' '}
                            <span className="text-[10px] font-mono text-slate-400">
                              {player.teamAbbr}
                            </span>
                          </span>
                          <span className="font-mono tabular-nums text-[11px] text-[#f97316] shrink-0">
                            {player.makeProbExact.toFixed(1)}%
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
            </div>

            <svg
              viewBox="0 0 780 480"
              className="w-full h-auto block select-none"
              role="img"
              aria-label="Model-predicted make probability versus historical field-goal percentage in the selected zone"
              onMouseLeave={() => setHoveredId(null)}
            >
              {/* Subtle Horizontal Gridlines & Y-Axis Ticks (0% - 100%) */}
              {yTicks.map((tick) => {
                const y = mapY(tick);
                return (
                  <g key={tick}>
                    <line
                      x1={plotLeft - 4}
                      y1={y}
                      x2={plotLeft}
                      y2={y}
                      stroke="rgba(255,255,255,0.4)"
                      strokeWidth="1"
                    />
                    <line
                      x1={plotLeft}
                      y1={y}
                      x2={plotRight}
                      y2={y}
                      stroke="rgba(255,255,255,0.045)"
                      strokeWidth="1"
                    />
                    <text
                      x={plotLeft - 8}
                      y={y + 3.5}
                      textAnchor="end"
                      fill="#94a3b8"
                      fontSize="10"
                      fontFamily="IBM Plex Mono, monospace"
                    >
                      {tick}%
                    </text>
                  </g>
                );
              })}

              {/* X-Axis Ticks (5 - 45) */}
              {xTicks.map((tick) => {
                const x = mapX(tick);
                return (
                  <g key={tick}>
                    <line
                      x1={x}
                      y1={plotBottom}
                      x2={x}
                      y2={plotBottom + 4}
                      stroke="rgba(255,255,255,0.4)"
                      strokeWidth="1"
                    />
                    <text
                      x={x}
                      y={plotBottom + 17}
                      textAnchor="middle"
                      fill="#94a3b8"
                      fontSize="10"
                      fontFamily="IBM Plex Mono, monospace"
                    >
                      {tick}
                    </text>
                  </g>
                );
              })}

              {/* Dashed League-Average Crosshair Reference Lines */}
              <line
                x1={mapX(avgX)}
                y1={plotTop}
                x2={mapX(avgX)}
                y2={plotBottom}
                stroke="rgba(255,255,255,0.22)"
                strokeWidth="1"
                strokeDasharray="4 4"
              />
              <line
                x1={plotLeft}
                y1={mapY(avgY)}
                x2={plotRight}
                y2={mapY(avgY)}
                stroke="rgba(255,255,255,0.22)"
                strokeWidth="1"
                strokeDasharray="4 4"
              />

              {/* Crisp L-Shaped Axes */}
              <line
                x1={plotLeft}
                y1={plotTop}
                x2={plotLeft}
                y2={plotBottom}
                stroke="rgba(255,255,255,0.4)"
                strokeWidth="1.2"
              />
              <line
                x1={plotLeft}
                y1={plotBottom}
                x2={plotRight}
                y2={plotBottom}
                stroke="rgba(255,255,255,0.4)"
                strokeWidth="1.2"
              />

              {/* Minimal Axis Titles */}
              <text
                x={14}
                y={(plotTop + plotBottom) / 2}
                textAnchor="middle"
                fill="#94a3b8"
                fontSize="10"
                letterSpacing="0.08em"
                transform={`rotate(-90 14 ${(plotTop + plotBottom) / 2})`}
              >
                MAKE PROB (%)
              </text>
              <text
                x={(plotLeft + plotRight) / 2}
                y={468}
                textAnchor="middle"
                fill="#94a3b8"
                fontSize="10"
                letterSpacing="0.08em"
              >
                HISTORICAL ZONE FG% 
              </text>

              {/* Thin Leader Lines for Callout Labels */}
              {calloutLabels.map((item) => {
                const isDimmed =
                  isSearchActive &&
                  !(
                    pinnedPlayer?.id === item.player.id ||
                    (!pinnedPlayer && searchMatchIds?.has(item.player.id))
                  );
                return (
                  <line
                    key={`line-${item.player.id}`}
                    x1={item.cx}
                    y1={item.cy}
                    x2={item.lx}
                    y2={item.ly - 3}
                    stroke="rgba(203,213,225,0.36)"
                    strokeOpacity={isDimmed ? 0.14 : 1}
                    strokeWidth="0.75"
                    pointerEvents="none"
                  />
                );
              })}

              {/* Dense Player Dots (Veterans Blue, Early-Career Orange) */}
              {rankedPlayers.map((player) => {
                const isSelected = selectedPlayer?.id === player.id;
                const isHovered = hoveredId === player.id;
                const isFocusedSearch = focusedSearchPlayer?.id === player.id;
                if (isSelected || isHovered || isFocusedSearch) return null;

                const isSearchMatch =
                  !pinnedPlayer && searchMatchIds ? searchMatchIds.has(player.id) : false;
                const isDimmed = isSearchActive && !isSearchMatch;

                const cx = mapX(player.xValue);
                const cy = mapY(player.makeProbExact);
                const fill =
                  player.historyGroup === 'high' ? '#3b82f6' : '#f97316';

                return (
                  <circle
                    key={player.id}
                    cx={cx}
                    cy={cy}
                    r={isSearchMatch ? 5.6 : 4.5}
                    fill={fill}
                    stroke={isSearchMatch ? '#ffffff' : '#e2e8f0'}
                    strokeWidth={isSearchMatch ? '1.5' : '0.9'}
                    fillOpacity={isDimmed ? 0.16 : 0.94}
                    strokeOpacity={isDimmed ? 0.2 : 1}
                    className="cursor-pointer transition-opacity duration-100"
                    onMouseEnter={() => setHoveredId(player.id)}
                    onClick={() => selectPlayerOnDashboard(player, true)}
                  />
                );
              })}

              {/* Non-overlapping Perimeter & Star Labels */}
              {calloutLabels.map((item) => {
                const isDimmed =
                  isSearchActive &&
                  !(
                    pinnedPlayer?.id === item.player.id ||
                    (!pinnedPlayer && searchMatchIds?.has(item.player.id))
                  );
                return (
                  <text
                    key={`lbl-${item.player.id}`}
                    x={item.lx}
                    y={item.ly}
                    textAnchor={item.anchor}
                    fill={selectedPlayer?.id === item.player.id ? '#f97316' : '#cbd5e1'}
                    fillOpacity={isDimmed ? 0.22 : 1}
                    fontSize="9.2"
                    className="cursor-pointer hover:fill-[#f97316] transition-colors"
                    onMouseEnter={() => setHoveredId(item.player.id)}
                    onClick={() => selectPlayerOnDashboard(item.player, true)}
                  >
                    {item.player.name}
                  </text>
                );
              })}

              {/* Currently Selected Player Dot (distinct orange outline + halo ring) */}
              {selectedPlayer && (
                <g
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredId(selectedPlayer.id)}
                  onClick={() => selectPlayerOnDashboard(selectedPlayer, true)}
                >
                  <circle
                    cx={mapX(selectedPlayer.xValue)}
                    cy={mapY(selectedPlayer.makeProbExact)}
                    r={12.5}
                    fill="rgba(249,115,22,0.18)"
                    stroke="#f97316"
                    strokeWidth="1.6"
                  />
                  <circle
                    cx={mapX(selectedPlayer.xValue)}
                    cy={mapY(selectedPlayer.makeProbExact)}
                    r={7.2}
                    fill={
                      selectedPlayer.historyGroup === 'high'
                        ? '#3b82f6'
                        : '#f97316'
                    }
                    stroke="#f97316"
                    strokeWidth="2.4"
                  />
                  <circle
                    cx={mapX(selectedPlayer.xValue)}
                    cy={mapY(selectedPlayer.makeProbExact)}
                    r={4.2}
                    fill="none"
                    stroke="#ffffff"
                    strokeWidth="1"
                    pointerEvents="none"
                  />
                </g>
              )}

              {/* Searched / Pinned Player Dot (when different from selected) */}
              {focusedSearchPlayer && focusedSearchPlayer.id !== selectedPlayer?.id && (
                <g
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredId(focusedSearchPlayer.id)}
                  onClick={() => selectPlayerOnDashboard(focusedSearchPlayer, true)}
                >
                  <circle
                    cx={mapX(focusedSearchPlayer.xValue)}
                    cy={mapY(focusedSearchPlayer.makeProbExact)}
                    r={11}
                    fill="rgba(249,115,22,0.22)"
                    stroke="#f97316"
                    strokeWidth="1.5"
                  />
                  <circle
                    cx={mapX(focusedSearchPlayer.xValue)}
                    cy={mapY(focusedSearchPlayer.makeProbExact)}
                    r={6.4}
                    fill={
                      focusedSearchPlayer.historyGroup === 'high'
                        ? '#3b82f6'
                        : '#f97316'
                    }
                    stroke="#ffffff"
                    strokeWidth="2"
                  />
                </g>
              )}

              {/* Hovered Player Dot (if different from selected & pinned player) */}
              {hoveredPlayer &&
                hoveredPlayer.id !== selectedPlayer?.id &&
                hoveredPlayer.id !== focusedSearchPlayer?.id && (
                  <g
                    className="cursor-pointer"
                    onClick={() => selectPlayerOnDashboard(hoveredPlayer, true)}
                  >
                    <circle
                      cx={mapX(hoveredPlayer.xValue)}
                      cy={mapY(hoveredPlayer.makeProbExact)}
                      r={9.5}
                      fill="rgba(249,115,22,0.22)"
                      stroke="#ffffff"
                      strokeWidth="1.1"
                    />
                    <circle
                      cx={mapX(hoveredPlayer.xValue)}
                      cy={mapY(hoveredPlayer.makeProbExact)}
                      r={6}
                      fill={
                        hoveredPlayer.historyGroup === 'high'
                          ? '#3b82f6'
                          : '#f97316'
                      }
                      stroke="#ffffff"
                      strokeWidth="1.8"
                    />
                  </g>
                )}

              {/* Connector line from active dot to the floating Player Card */}
              {activeCardPlayer && (
                <line
                  x1={cardPosition.dotX}
                  y1={cardPosition.dotY}
                  x2={cardConnectX}
                  y2={cardConnectY}
                  stroke="#f97316"
                  strokeWidth="1.2"
                  strokeDasharray="3 2"
                  pointerEvents="none"
                />
              )}

              {/* Detailed Floating Player Card (click to open Screen 2 Shot Location Explorer) */}
              {activeCardPlayer && (
                <foreignObject
                  x={cardPosition.x}
                  y={cardPosition.y}
                  width={cardWidth}
                  height={cardHeight}
                >
                  <button
                    type="button"
                    onClick={() => onSelectPlayer(activeCardPlayer)}
                    title={`Open shot heatmap for ${activeCardPlayer.name}`}
                    className="group w-full h-full flex flex-col overflow-hidden bg-[#101c34] border border-white/25 hover:border-[#f97316] text-left shadow-lg transition-colors cursor-pointer focus:outline-none"
                  >
                    <div className="w-full bg-[#f97316] px-2.5 py-1.5 flex items-center justify-between gap-1">
                      <span className="text-[11px] font-semibold text-white truncate">
                        {activeCardPlayer.name} @ {activeCardPlayer.teamAbbr}
                      </span>
                    </div>

                    <div className="flex-1 w-full flex items-center justify-center bg-[#0b1529] py-1.5">
                      <PlayerPortrait
                        name={activeCardPlayer.name}
                        number={activeCardPlayer.number}
                        size="sm"
                        highlighted
                        className="w-[64px] h-[68px]"
                      />
                    </div>

                    <div className="w-full px-2.5 py-1.5 border-t border-white/15 bg-[#0e1a30] space-y-0.5 text-[10.5px] font-mono tabular-nums">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">Zone FG%:</span>
                        <span className="text-white font-medium">
                          {activeCardPlayer.xValue.toFixed(1)}%
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">Make Prob:</span>
                        <span className="text-[#f97316] font-semibold">
                          {activeCardPlayer.makeProbExact.toFixed(1)}%
                        </span>
                      </div>
                    </div>
                  </button>
                </foreignObject>
              )}
            </svg>
          </section>

          {/* RIGHT PANEL: Top Player Information Card + Complete Scrollable Player Ranking List */}
          <aside
            aria-label="Player information and full ranking list"
            className="flex flex-col gap-3 min-w-0"
          >
            {/* Top Player Information Card (defaults to #1 highest-ranked player, updates on selection) */}
            {selectedPlayer && (
              <div className="border border-white/20 bg-[#081124] p-3.5">
                <div className="flex items-start gap-3.5">
                  <button
                    type="button"
                    onClick={() => onSelectPlayer(selectedPlayer)}
                    className="group shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f97316]"
                    title={`Open Shot Location Explorer for ${selectedPlayer.name}`}
                  >
                    <PlayerPortrait
                      name={selectedPlayer.name}
                      number={selectedPlayer.number}
                      size="sm"
                      highlighted
                      className="w-[74px] h-[86px]"
                    />
                  </button>

                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] text-slate-400 tracking-wide">
                      {selectedRank === 1
                        ? 'Best Player for Scenario'
                        : `Selected Player · Rank #${selectedRank}`}
                    </p>

                    <button
                      type="button"
                      onClick={() => onSelectPlayer(selectedPlayer)}
                      className="mt-0.5 block w-full text-left text-base font-bold uppercase tracking-wide text-white hover:text-[#f97316] transition-colors truncate cursor-pointer focus-visible:outline-2 focus-visible:outline-[#f97316]"
                    >
                      {selectedPlayer.name}
                    </button>

                    <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-400">
                      <span className="font-mono text-slate-300">
                        {selectedPlayer.teamAbbr}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{selectedPlayer.team}</span>
                    </div>

                    <div className="mt-2 flex items-baseline justify-between gap-2">
                      <span className="text-[11px] text-slate-400">Make Prob</span>
                      <span className="text-base font-mono font-semibold tabular-nums text-[#f97316]">
                        {selectedPlayer.makeProbExact.toFixed(1)}%
                      </span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onSelectPlayer(selectedPlayer)}
                  className="mt-3 w-full flex items-center justify-center gap-1.5 py-1.5 px-3 text-xs font-medium text-white border border-white/20 hover:border-[#f97316] hover:text-[#f97316] transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#f97316]"
                >
                  Open Shot Location Explorer
                  <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            )}

            {/* Complete Scrollable Player Ranking List */}
            <div className="border border-white/15 bg-[#070f20] flex flex-col flex-1 min-h-0">
              <div className="px-3.5 py-2.5 border-b border-white/15 flex items-center justify-between gap-2">
                <h2 className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-200">
                  Player Rankings
                </h2>
                <span className="text-[11px] font-mono tabular-nums text-slate-400">
                  {rankedPlayers.length} players
                </span>
              </div>

              <div
                role="listbox"
                aria-label="All ranked players matching current filters"
                className="max-h-[384px] overflow-y-auto divide-y divide-white/8 shotlab-scroll"
              >
                {rankedPlayers.map((player, index) => {
                  const rank = index + 1;
                  const isSelected = selectedPlayer?.id === player.id;
                  const barPct = Math.max(
                    6,
                    Math.min(100, (player.makeProbExact / maxRankProb) * 100)
                  );

                  return (
                    <button
                      key={player.id}
                      ref={(el) => {
                        rankingRowRefs.current[player.id] = el;
                      }}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onClick={() => selectPlayerOnDashboard(player, false)}
                      onMouseEnter={() => setHoveredId(player.id)}
                      onMouseLeave={() => setHoveredId(null)}
                      className={`w-full px-3.5 py-2 text-left transition-colors cursor-pointer focus:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-[#f97316] ${
                        isSelected
                          ? 'bg-[#f97316]/14 ring-1 ring-inset ring-[#f97316]/45'
                          : 'hover:bg-white/[0.04]'
                      }`}
                    >
                      <div className="flex items-baseline justify-between gap-2 text-xs">
                        <div className="flex items-baseline gap-2 min-w-0">
                          <span
                            className={`font-mono tabular-nums text-[11px] w-7 shrink-0 ${
                              isSelected || rank <= 3
                                ? 'text-[#f97316] font-semibold'
                                : 'text-slate-500'
                            }`}
                          >
                            #{rank}
                          </span>
                          <span
                            className={`truncate ${
                              isSelected
                                ? 'text-white font-semibold'
                                : 'text-slate-200'
                            }`}
                          >
                            {player.name}
                          </span>
                          <span className="font-mono text-[10px] text-slate-400 shrink-0">
                            {player.teamAbbr}
                          </span>
                        </div>

                        <span
                          className={`font-mono tabular-nums text-xs shrink-0 ${
                            isSelected
                              ? 'text-[#f97316] font-semibold'
                              : 'text-slate-200'
                          }`}
                        >
                          {player.makeProbExact.toFixed(1)}%
                        </span>
                      </div>

                      {/* Compact probability progress bar */}
                      <div className="mt-1.5 pl-9">
                        <div className="h-1 w-full bg-white/10 overflow-hidden">
                          <div
                            className={`h-full transition-all duration-150 ${
                              isSelected
                                ? 'bg-[#f97316]'
                                : player.historyGroup === 'low'
                                  ? 'bg-[#f97316]/65'
                                  : 'bg-[#3b82f6]/75'
                            }`}
                            style={{ width: `${barPct}%` }}
                          />
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
};
