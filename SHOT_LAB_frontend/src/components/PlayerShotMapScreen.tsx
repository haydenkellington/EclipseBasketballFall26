import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import type { Player } from '../data/basketballData';
import {
  COURT_MAX_Y_FT,
  COURT_MIN_Y_FT,
  COURT_PAD_TOP,
  COURT_PAD_X,
  COURT_SCALE,
  COURT_SVG_HEIGHT,
  COURT_SVG_WIDTH,
  COURT_WIDTH_FT,
  HOOP_SVG_X,
  HOOP_SVG_Y,
  type HexShotCell,
  courtFtToSvg,
  generateCourtHexGeometry,
  getHeatmapColor,
  UNAVAILABLE_HEATMAP_COLOR,
} from '../data/shotHeatmap';
import {
  getShotHeatmap,
  type HeatmapCell as ApiHeatmapCell,
} from '../services/shotLabApi';
import { useModelCatalog } from '../services/ModelCatalogContext';
import { PlayerPortrait } from './PlayerPortrait';

interface PlayerShotMapScreenProps {
  initialPlayer: Player;
  initialDefensiveTeam: string;
  initialMatchup: string;
  initialQuarter: string;
  initialTimeRemaining: string;
  onBack: () => void;
}

const LOCATION_BATCH_SIZE = 500;

function findCatalogTeam(
  teams: { id: string; name: string; abbreviation: string }[],
  label: string,
) {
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

export const PlayerShotMapScreen: React.FC<PlayerShotMapScreenProps> = ({
  initialPlayer,
  initialDefensiveTeam,
  initialMatchup,
  initialQuarter,
  initialTimeRemaining,
  onBack,
}) => {
  const { catalog, loading: catalogLoading, error: catalogError } = useModelCatalog();

  const [selectedPlayerId, setSelectedPlayerId] = useState<string>(initialPlayer.id);
  const [teamId, setTeamId] = useState<string>('');
  const [defensiveTeamId, setDefensiveTeamId] = useState<string>('');
  const [defenderId, setDefenderId] = useState<string>('');
  const [quarter, setQuarter] = useState<string>(initialQuarter);
  const [timeRemaining, setTimeRemaining] = useState<string>(initialTimeRemaining);
  const [shotAction, setShotAction] = useState<string>('jump shot');

  const [selectedCellId, setSelectedCellId] = useState<string | null>(null);
  const [hoveredCellId, setHoveredCellId] = useState<string | null>(null);
  const [modelPredictions, setModelPredictions] = useState<Map<string, ApiHeatmapCell>>(() => new Map());
  const [heatmapLoading, setHeatmapLoading] = useState<boolean>(false);
  const [heatmapError, setHeatmapError] = useState<string | null>(null);
  const [heatmapMeta, setHeatmapMeta] = useState<{
    modelVersion: string;
    dataThrough: string;
    cellCount: number;
    availableCount: number;
  } | null>(null);
  const requestIdRef = useRef(0);

  const activePlayer = useMemo(
    () => catalog?.players.find((player) => player.id === selectedPlayerId) ?? null,
    [catalog, selectedPlayerId],
  );

  const playerOptions = useMemo(
    () => catalog?.players.filter((player) => player.team_id === teamId) ?? [],
    [catalog, teamId],
  );

  const defensiveTeamOptions = useMemo(
    () => catalog?.teams.filter((team) => team.id !== activePlayer?.team_id) ?? [],
    [catalog, activePlayer?.team_id],
  );

  const defenders = useMemo(
    () => catalog?.players.filter((player) => player.team_id === defensiveTeamId) ?? [],
    [catalog, defensiveTeamId],
  );

  useEffect(() => {
    if (!catalog || catalog.players.length === 0) return;
    const startingPlayer = catalog.players.find((player) => player.id === initialPlayer.id)
      ?? catalog.players[0];
    setSelectedPlayerId(startingPlayer.id);
    setTeamId(startingPlayer.team_id);
  }, [catalog, initialPlayer.id]);

  useEffect(() => {
    if (!activePlayer) return;
    setTeamId(activePlayer.team_id);
  }, [activePlayer]);

  // A shooter cannot also be the opposing team. Preserve the initial matchup
  // whenever it is valid; otherwise choose the first other catalog team.
  useEffect(() => {
    if (!catalog || !activePlayer) return;
    const current = catalog.teams.find((team) => team.id === defensiveTeamId);
    if (current && current.id !== activePlayer.team_id) return;

    const requested = findCatalogTeam(catalog.teams, initialDefensiveTeam);
    const next = requested && requested.id !== activePlayer.team_id
      ? requested
      : catalog.teams.find((team) => team.id !== activePlayer.team_id);
    setDefensiveTeamId(next?.id ?? '');
  }, [catalog, activePlayer?.team_id, defensiveTeamId, initialDefensiveTeam]);

  // Resolve the initial defender name to a real catalog ID. On later team
  // changes, keep a current valid defender or leave the matchup unassigned.
  useEffect(() => {
    if (!catalog || !defensiveTeamId) return;
    const teamDefenders = catalog.players.filter((player) => player.team_id === defensiveTeamId);
    setDefenderId((current) => {
      if (teamDefenders.some((player) => player.id === current)) return current;
      const requested = teamDefenders.find(
        (player) => player.name.toLowerCase() === initialMatchup.trim().toLowerCase(),
      );
      return requested?.id ?? '';
    });
  }, [catalog, defensiveTeamId, initialMatchup]);

  useEffect(() => {
    if (!catalog || catalog.action_types.length === 0) return;
    setShotAction((current) => {
      if (catalog.action_types.includes(current)) return current;
      return catalog.action_types.includes('jump shot')
        ? 'jump shot'
        : catalog.action_types[0];
    });
  }, [catalog]);

  const geometryCells = useMemo(() => generateCourtHexGeometry(), []);

  const hexCells: HexShotCell[] = useMemo(
    () => geometryCells.map((geometryCell) => {
      const prediction = modelPredictions.get(geometryCell.id);
      if (!prediction) {
        return heatmapMeta
          ? {
              ...geometryCell,
              zone: 'Prediction unavailable',
              makeProb: null,
              available: false,
              unavailableReason: 'The model did not return a prediction for this location.',
              color: UNAVAILABLE_HEATMAP_COLOR,
            }
          : geometryCell;
      }

      const probability = prediction.make_probability_pct;
      const available = prediction.available && probability !== null && Number.isFinite(probability);
      return {
        ...geometryCell,
        distanceFt: Number.isFinite(prediction.distance_ft)
          ? prediction.distance_ft
          : geometryCell.distanceFt,
        zone: prediction.zone || geometryCell.zone,
        makeProb: available ? probability : null,
        available,
        unavailableReason: prediction.unavailable_reason,
        color: available && probability !== null
          ? getHeatmapColor(probability)
          : UNAVAILABLE_HEATMAP_COLOR,
      };
    }),
    [geometryCells, modelPredictions, heatmapMeta],
  );

  // Call the trained model whenever a meaningful filter changes. The grid has
  // 624 cells, so split it into API-compliant batches of at most 500 locations.
  useEffect(() => {
    if (!catalog || !activePlayer || !defensiveTeamId || !shotAction) return;

    const requestId = ++requestIdRef.current;
    let cancelled = false;
    const period = quarter.trim().toUpperCase() === 'OT' ? 5 : Number(quarter);
    const clock = normalisePeriodClock(timeRemaining);

    setModelPredictions(new Map());
    setHeatmapMeta(null);
    setHeatmapError(null);

    if (!Number.isInteger(period) || period < 1 || period > 10) {
      setHeatmapLoading(false);
      setHeatmapError('Choose a valid quarter or overtime period.');
      return;
    }
    if (!clock) {
      setHeatmapLoading(false);
      setHeatmapError('Enter time as M:SS, for example 0:08.');
      return;
    }
    if (activePlayer.team_id === defensiveTeamId) {
      setHeatmapLoading(false);
      setHeatmapError('The offensive and defensive teams must be different.');
      return;
    }
    if (defenderId && !defenders.some((defender) => defender.id === defenderId)) {
      setHeatmapLoading(false);
      setHeatmapError('Choose a defender from the selected defensive team.');
      return;
    }
    if (!catalog.action_types.includes(shotAction)) {
      setHeatmapLoading(false);
      setHeatmapError('Choose a shot action supported by the model catalog.');
      return;
    }

    setHeatmapLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const locations = geometryCells.map((cell) => ({
          id: cell.id,
          x_ft: cell.xFt,
          y_ft: cell.yFt,
        }));
        const batches: Array<typeof locations> = [];
        for (let index = 0; index < locations.length; index += LOCATION_BATCH_SIZE) {
          batches.push(locations.slice(index, index + LOCATION_BATCH_SIZE));
        }

        const responses = await Promise.all(
          batches.map((batch) => getShotHeatmap({
            shooter_id: activePlayer.id,
            opponent_team_id: defensiveTeamId,
            defender_id: defenderId || null,
            period,
            clock,
            action_type: shotAction,
            venue: 'neutral',
            locations: batch,
          })),
        );

        if (cancelled || requestId !== requestIdRef.current) return;

        const nextPredictions = new Map<string, ApiHeatmapCell>();
        responses.flatMap((response) => response.cells).forEach((cell) => {
          nextPredictions.set(cell.id, cell);
        });
        setModelPredictions(nextPredictions);
        setHeatmapMeta({
          modelVersion: responses[0]?.model_version ?? 'unknown',
          dataThrough: responses[0]?.data_through ?? 'unknown',
          cellCount: responses.reduce((total, response) => total + response.cell_count, 0),
          availableCount: responses.reduce((total, response) => total + response.available_count, 0),
        });
        setHeatmapError(null);
      } catch (error) {
        if (cancelled || requestId !== requestIdRef.current) return;
        setModelPredictions(new Map());
        setHeatmapMeta(null);
        setHeatmapError(error instanceof Error ? error.message : 'The heatmap model request failed.');
      } finally {
        if (!cancelled && requestId === requestIdRef.current) {
          setHeatmapLoading(false);
        }
      }
    }, 200);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    catalog,
    activePlayer,
    defensiveTeamId,
    defenderId,
    quarter,
    timeRemaining,
    shotAction,
    defenders,
    geometryCells,
  ]);

  const defaultCell = useMemo(() => {
    if (hexCells.length === 0) return null;
    return hexCells.reduce((best, cell) => {
      const targetDist = Math.hypot(cell.xFt, cell.yFt - 24.5);
      const bestDist = Math.hypot(best.xFt, best.yFt - 24.5);
      return targetDist < bestDist ? cell : best;
    }, hexCells[0]);
  }, [hexCells]);

  const selectedCell: HexShotCell | null = useMemo(() => {
    if (selectedCellId) {
      const match = hexCells.find((cell) => cell.id === selectedCellId);
      if (match) return match;
    }
    return defaultCell;
  }, [hexCells, selectedCellId, defaultCell]);

  const hoveredCell: HexShotCell | null = useMemo(() => {
    if (!hoveredCellId) return null;
    return hexCells.find((cell) => cell.id === hoveredCellId) ?? null;
  }, [hexCells, hoveredCellId]);

  const handlePlayerChange = (newPlayerId: string) => {
    const next = catalog?.players.find((player) => player.id === newPlayerId);
    if (!next) return;
    setSelectedPlayerId(next.id);
    setTeamId(next.team_id);
  };

  const handleTeamChange = (newTeamId: string) => {
    setTeamId(newTeamId);
    const firstPlayer = catalog?.players.find((player) => player.team_id === newTeamId);
    if (firstPlayer) setSelectedPlayerId(firstPlayer.id);
  };

  // Precomputed regulation half-court SVG line coordinates
  const courtLeft = COURT_PAD_X;
  const courtTop = COURT_PAD_TOP;
  const courtWidthPx = COURT_WIDTH_FT * COURT_SCALE; // 500
  const courtHeightPx = (COURT_MAX_Y_FT - COURT_MIN_Y_FT) * COURT_SCALE; // 470
  const baselineY = courtTop + courtHeightPx; // 486

  const paintLeft = courtFtToSvg(-8, 13.75).x; // 190
  const paintTop = courtFtToSvg(-8, 13.75).y; // 296
  const paintWidth = 16 * COURT_SCALE; // 160
  const paintHeight = baselineY - paintTop; // 190

  const ftRadius = 6 * COURT_SCALE; // 60
  const raRadius = 4 * COURT_SCALE; // 40

  const cornerBreakYFt = Math.sqrt(23.75 * 23.75 - 22 * 22); // ~8.95 ft
  const leftCornerBreak = courtFtToSvg(-22, cornerBreakYFt);
  const rightCornerBreak = courtFtToSvg(22, cornerBreakYFt);
  const threePtRadius = 23.75 * COURT_SCALE; // 237.5

  const backboardY = courtFtToSvg(0, -1.25).y;

  // Smart tooltip box positioning inside court SVG bounds
  const tooltipLayout = useMemo(() => {
    if (!hoveredCell) return null;
    const w = 176;
    const h = 84;
    let x = hoveredCell.svgX + 16;
    let y = hoveredCell.svgY - h - 10;

    if (x + w > courtLeft + courtWidthPx - 4) {
      x = hoveredCell.svgX - w - 16;
    }
    if (y < courtTop + 6) {
      y = hoveredCell.svgY + 16;
    }

    x = Math.max(courtLeft + 6, Math.min(x, courtLeft + courtWidthPx - w - 6));
    y = Math.max(courtTop + 6, Math.min(y, baselineY - h - 6));

    return { x, y, w, h };
  }, [hoveredCell, courtLeft, courtWidthPx, courtTop, baselineY]);

  const renderCourtLines = (opacity: number, isOverlay: boolean) => (
    <g
      pointerEvents="none"
      opacity={opacity}
      aria-hidden={isOverlay ? 'true' : undefined}
    >
      {/* Half-court center circle arc at top */}
      <path
        d={`M ${HOOP_SVG_X - 60} ${courtTop} A 60 60 0 0 0 ${HOOP_SVG_X + 60} ${courtTop}`}
        fill="none"
        stroke="#ffffff"
        strokeWidth={isOverlay ? '1.1' : '1.4'}
      />

      {/* 3-Point Line: corner straights + 23.75ft regulation arc */}
      <path
        d={`M ${leftCornerBreak.x} ${baselineY} L ${leftCornerBreak.x} ${leftCornerBreak.y.toFixed(1)} A ${threePtRadius} ${threePtRadius} 0 0 1 ${rightCornerBreak.x} ${rightCornerBreak.y.toFixed(1)} L ${rightCornerBreak.x} ${baselineY}`}
        fill="none"
        stroke="#ffffff"
        strokeWidth={isOverlay ? '1.35' : '1.8'}
      />

      {/* Paint / Key (16ft wide x 19ft deep) */}
      <rect
        x={paintLeft}
        y={paintTop}
        width={paintWidth}
        height={paintHeight}
        fill="none"
        stroke="#ffffff"
        strokeWidth={isOverlay ? '1.25' : '1.6'}
      />

      {/* Free-Throw Circle (top solid, bottom dashed) */}
      <path
        d={`M ${HOOP_SVG_X - ftRadius} ${paintTop} A ${ftRadius} ${ftRadius} 0 0 1 ${HOOP_SVG_X + ftRadius} ${paintTop}`}
        fill="none"
        stroke="#ffffff"
        strokeWidth={isOverlay ? '1.2' : '1.5'}
      />
      <path
        d={`M ${HOOP_SVG_X - ftRadius} ${paintTop} A ${ftRadius} ${ftRadius} 0 0 0 ${HOOP_SVG_X + ftRadius} ${paintTop}`}
        fill="none"
        stroke="#ffffff"
        strokeWidth={isOverlay ? '1' : '1.2'}
        strokeDasharray="5 5"
      />

      {/* Restricted Area 4ft Arc */}
      <path
        d={`M ${HOOP_SVG_X - raRadius} ${HOOP_SVG_Y} A ${raRadius} ${raRadius} 0 0 1 ${HOOP_SVG_X + raRadius} ${HOOP_SVG_Y}`}
        fill="none"
        stroke="#ffffff"
        strokeWidth={isOverlay ? '1.2' : '1.5'}
      />

      {/* Backboard & Rim */}
      <line
        x1={HOOP_SVG_X - 30}
        y1={backboardY}
        x2={HOOP_SVG_X + 30}
        y2={backboardY}
        stroke="#ffffff"
        strokeWidth="2.2"
      />
      <circle
        cx={HOOP_SVG_X}
        cy={HOOP_SVG_Y}
        r="7.5"
        fill="none"
        stroke="#f97316"
        strokeWidth="2.2"
      />

      {/* Outer Court Boundary */}
      <rect
        x={courtLeft}
        y={courtTop}
        width={courtWidthPx}
        height={courtHeightPx}
        fill="none"
        stroke="#ffffff"
        strokeWidth={isOverlay ? '1.4' : '1.8'}
      />
    </g>
  );

  return (
    <div className="min-h-screen bg-[#091224] text-white flex flex-col items-center justify-center px-4 py-5 sm:px-7 sm:py-6">
      <main className="w-full max-w-[1280px] border border-white/20 bg-[#0b1529] px-5 py-5 sm:px-8 sm:py-6">
        {/* Header: Simple Back button on left, centered SHOT LAB title */}
        <header className="grid grid-cols-[1fr_auto_1fr] items-center mb-5 gap-4">
          <div className="flex justify-start">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs sm:text-sm text-slate-200 border border-white/25 hover:border-[#f97316] hover:text-[#f97316] transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#f97316]"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              Back
            </button>
          </div>

          <div className="flex flex-col items-center">
            <h1 className="text-xl sm:text-2xl font-semibold tracking-[0.16em] uppercase text-white border-b border-white/40 pb-1 whitespace-nowrap">
              SHOT LAB
            </h1>
            <div className="mt-1.5 flex items-center gap-2 text-[11px] tracking-[0.12em] text-slate-300">
              <span className="uppercase font-medium whitespace-nowrap">
                NBA SHOT ANALYTICS
              </span>
              <span aria-hidden="true" className="text-slate-500">·</span>
              <span className="tracking-normal text-slate-400 whitespace-nowrap">
                {heatmapMeta
                  ? `Model predictions · data through ${heatmapMeta.dataThrough}`
                  : heatmapLoading
                    ? 'Querying trained model'
                    : 'Historical model predictions'}
              </span>
            </div>
          </div>

          <div aria-hidden="true" />
        </header>

        {/* Main Body: Left Inputs + Player Portrait, Right Full-Court Hexagonal Shot Heatmap */}
        <div className="grid grid-cols-1 lg:grid-cols-[300px_1fr] gap-7 items-start">
          {/* LEFT: Vertical Inputs + Bottom-Left Player Portrait */}
          <section aria-label="Shot location explorer inputs" className="flex flex-col justify-between h-full">
            <div className="space-y-3 text-sm">
              <p className="text-slate-300 font-medium tracking-wide mb-2">
                Enter:
              </p>

              <label className="flex items-baseline justify-between gap-3">
                <span className="text-slate-200 whitespace-nowrap shrink-0">Player:</span>
                <select
                  value={selectedPlayerId}
                  onChange={(e) => handlePlayerChange(e.target.value)}
                  disabled={!catalog || catalogLoading || playerOptions.length === 0}
                  className="w-44 bg-transparent border-b border-white/35 focus:border-[#f97316] focus:outline-none px-1 py-0.5 text-white text-sm cursor-pointer transition-colors disabled:opacity-50"
                >
                  {playerOptions.map((player) => (
                    <option key={player.id} value={player.id}>{player.name}</option>
                  ))}
                </select>
              </label>

              <label className="flex items-baseline justify-between gap-3">
                <span className="text-slate-200 whitespace-nowrap shrink-0">Team:</span>
                <select
                  value={teamId}
                  onChange={(e) => handleTeamChange(e.target.value)}
                  disabled={!catalog || catalogLoading}
                  className="w-44 bg-transparent border-b border-white/35 focus:border-[#f97316] focus:outline-none px-1 py-0.5 text-white text-sm cursor-pointer transition-colors disabled:opacity-50"
                >
                  {(catalog?.teams ?? []).map((teamOption) => (
                    <option key={teamOption.id} value={teamOption.id}>{teamOption.name}</option>
                  ))}
                </select>
              </label>

              <label className="flex items-baseline justify-between gap-3">
                <span className="text-slate-200 whitespace-nowrap shrink-0">Defensive Team:</span>
                <select
                  value={defensiveTeamId}
                  onChange={(e) => setDefensiveTeamId(e.target.value)}
                  disabled={!catalog || catalogLoading || defensiveTeamOptions.length === 0}
                  className="w-44 bg-transparent border-b border-white/35 focus:border-[#f97316] focus:outline-none px-1 py-0.5 text-white text-sm cursor-pointer transition-colors disabled:opacity-50"
                >
                  {defensiveTeamOptions.map((teamOption) => (
                    <option key={teamOption.id} value={teamOption.id}>{teamOption.name}</option>
                  ))}
                </select>
              </label>

              <label className="flex items-baseline justify-between gap-3">
                <span className="text-slate-200 whitespace-nowrap shrink-0">Matchup:</span>
                <select
                  value={defenderId}
                  onChange={(e) => setDefenderId(e.target.value)}
                  disabled={!catalog || defenders.length === 0}
                  className="w-44 bg-transparent border-b border-white/35 focus:border-[#f97316] focus:outline-none px-1 py-0.5 text-white text-sm cursor-pointer transition-colors disabled:opacity-50"
                >
                  <option value="">No specific defender</option>
                  {defenders.map((defender) => (
                    <option key={defender.id} value={defender.id}>{defender.name}</option>
                  ))}
                </select>
              </label>

              <label className="flex items-baseline justify-between gap-3">
                <span className="text-slate-200 whitespace-nowrap shrink-0">Quarter:</span>
                <select
                  value={quarter}
                  onChange={(e) => setQuarter(e.target.value)}
                  className="w-44 bg-transparent border-b border-white/35 focus:border-[#f97316] focus:outline-none px-1 py-0.5 text-white font-mono text-sm cursor-pointer transition-colors"
                >
                  <option value="1">1</option>
                  <option value="2">2</option>
                  <option value="3">3</option>
                  <option value="4">4</option>
                  <option value="OT">OT (1st)</option>
                </select>
              </label>

              <label className="flex items-baseline justify-between gap-3">
                <span className="text-slate-200 whitespace-nowrap shrink-0">Time Remaining:</span>
                <input
                  type="text"
                  value={timeRemaining}
                  onChange={(e) => setTimeRemaining(e.target.value)}
                  placeholder="0:08"
                  aria-label="Time remaining in period, minutes and seconds"
                  className="w-44 bg-transparent border-b border-white/35 focus:border-[#f97316] focus:outline-none px-1 py-0.5 text-white font-mono tabular-nums text-sm transition-colors"
                />
              </label>

              <label className="flex items-baseline justify-between gap-3">
                <span className="text-slate-200 whitespace-nowrap shrink-0">Shot Action:</span>
                <select
                  value={shotAction}
                  onChange={(e) => setShotAction(e.target.value)}
                  disabled={!catalog || catalogLoading || catalog.action_types.length === 0}
                  className="w-44 bg-transparent border-b border-white/35 focus:border-[#f97316] focus:outline-none px-1 py-0.5 text-white text-sm cursor-pointer transition-colors disabled:opacity-50"
                >
                  {(catalog?.action_types ?? []).map((action) => (
                    <option key={action} value={action}>
                      {action.replace(/\b\w/g, (letter) => letter.toUpperCase())}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {/* Bottom-Left Player Portrait Box */}
            <div className="mt-7 flex flex-col items-start">
              <PlayerPortrait
                name={activePlayer?.name ?? initialPlayer.name}
                number={activePlayer?.number ?? initialPlayer.number}
                size="md"
                highlighted
              />
              <p className="mt-2 text-sm font-medium text-white">
                {activePlayer?.name ?? initialPlayer.name}
              </p>
              <p className="text-xs text-slate-400">
                {activePlayer?.team ?? initialPlayer.team} · #{activePlayer?.number ?? initialPlayer.number}
              </p>
            </div>
          </section>

          {/* RIGHT: Full-Court Hexagonal Shot Probability Heatmap */}
          <section
            aria-label="Hexagonal shot probability heatmap"
            className="w-full min-w-0"
          >
            <div className="border border-white/20 bg-[#070f20] p-3 sm:p-4">
              {/* Quiet Heatmap Header + Smooth Probability Color Scale */}
              <div className="flex flex-wrap items-center justify-between gap-3 mb-2.5 px-1">
                <span className="text-xs uppercase tracking-[0.12em] text-slate-300 font-medium">
                  Half-Court FG% Hex Heatmap
                </span>

                <div
                  className="flex items-center gap-2 text-[11px] font-mono tabular-nums text-slate-400"
                  aria-label="Shot probability color scale from low to high"
                >
                  <span>10%</span>
                  <div
                    className="w-32 sm:w-40 h-2 border border-white/15"
                    style={{
                      background:
                        'linear-gradient(90deg, rgb(45,29,98) 0%, rgb(30,58,128) 20%, rgb(18,105,145) 38%, rgb(20,165,154) 55%, rgb(232,168,56) 72%, rgb(249,115,22) 86%, rgb(252,211,77) 100%)',
                    }}
                  />
                  <span>75%+</span>
                </div>
              </div>

              <div className="mb-2 px-1 text-[11px]" aria-live="polite">
                {catalogLoading && <p className="text-slate-400">Loading model catalog…</p>}
                {catalogError && <p className="text-rose-300">Catalog error: {catalogError}</p>}
                {heatmapLoading && <p className="text-slate-300">Calculating {geometryCells.length} court locations with the trained model…</p>}
                {heatmapError && <p className="text-rose-300">Heatmap error: {heatmapError}</p>}
                {!catalogLoading && !catalogError && !heatmapLoading && !heatmapError && heatmapMeta && (
                  <p className="text-slate-400">
                    Model {heatmapMeta.modelVersion} · {heatmapMeta.availableCount}/{heatmapMeta.cellCount} locations supported · data through {heatmapMeta.dataThrough}
                  </p>
                )}
              </div>

              {/* Regulation Half-Court SVG with model-predicted hex cells */}
              <svg
                viewBox={`0 0 ${COURT_SVG_WIDTH} ${COURT_SVG_HEIGHT}`}
                className="w-full max-h-[530px] h-auto mx-auto block select-none"
                role="img"
                aria-label={`Hexagonal shot probability heatmap for ${activePlayer?.name ?? initialPlayer.name}`}
                onMouseLeave={() => setHoveredCellId(null)}
              >
                <defs>
                  <clipPath id="playable-court-clip">
                    <rect
                      x={courtLeft}
                      y={courtTop}
                      width={courtWidthPx}
                      height={courtHeightPx}
                    />
                  </clipPath>
                </defs>

                {/* Base Court Floor */}
                <rect
                  x={courtLeft}
                  y={courtTop}
                  width={courtWidthPx}
                  height={courtHeightPx}
                  fill="#0a1428"
                />

                {/* Court Lines Beneath Heatmap */}
                {renderCourtLines(0.9, false)}

                {/* Dense Hexagonal Cells Covering the Entire Playable Half-Court */}
                <g clipPath="url(#playable-court-clip)">
                  {hexCells.map((cell) => {
                    const isSelected = cell.id === selectedCell?.id;
                    const isHovered = cell.id === hoveredCell?.id;
                    return (
                      <polygon
                        key={cell.id}
                        points={cell.points}
                        fill={cell.color}
                        fillOpacity={isSelected || isHovered ? 0.92 : cell.available ? 0.78 : 0.48}
                        stroke="#081021"
                        strokeWidth="0.9"
                        role="button"
                        tabIndex={0}
                        aria-label={`${cell.zone}, distance ${cell.distanceFt} ft, coordinates X ${cell.xFt} ft Y ${cell.yFt} ft, ${cell.makeProb === null ? 'prediction unavailable' : `predicted make probability ${cell.makeProb.toFixed(1)} percent`}`}
                        aria-pressed={isSelected}
                        className="cursor-pointer focus:outline-none transition-opacity duration-75"
                        onMouseEnter={() => setHoveredCellId(cell.id)}
                        onClick={() => setSelectedCellId(cell.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedCellId(cell.id);
                          }
                        }}
                      />
                    );
                  })}
                </g>

                {/* Subtle Non-Interactive Court Line Reinforcement for Crisp Legibility */}
                {renderCourtLines(0.42, true)}

                {/* Hovered Hexagon Crisp White Outline */}
                {hoveredCell && hoveredCell.id !== selectedCell?.id && (
                  <polygon
                    points={hoveredCell.points}
                    fill="none"
                    stroke="#ffffff"
                    strokeWidth="1.9"
                    pointerEvents="none"
                  />
                )}

                {/* Selected Hexagon Distinct Bright Orange Outline */}
                {selectedCell && (
                  <g pointerEvents="none">
                    <polygon
                      points={selectedCell.points}
                      fill="none"
                      stroke="#ffffff"
                      strokeWidth="3.6"
                    />
                    <polygon
                      points={selectedCell.points}
                      fill="none"
                      stroke="#f97316"
                      strokeWidth="2.4"
                    />
                  </g>
                )}

                {/* Interactive Hover Tooltip */}
                {hoveredCell && tooltipLayout && (
                  <g pointerEvents="none">
                    <rect
                      x={tooltipLayout.x}
                      y={tooltipLayout.y}
                      width={tooltipLayout.w}
                      height={tooltipLayout.h}
                      fill="#0b1529"
                      fillOpacity="0.96"
                      stroke="#f97316"
                      strokeWidth="1.1"
                    />
                    <text
                      x={tooltipLayout.x + 10}
                      y={tooltipLayout.y + 17}
                      fill="#ffffff"
                      fontSize="11"
                      fontWeight="600"
                    >
                      {hoveredCell.zone}
                    </text>
                    <text
                      x={tooltipLayout.x + 10}
                      y={tooltipLayout.y + 35}
                      fill="#94a3b8"
                      fontSize="10.5"
                      fontFamily="IBM Plex Mono, monospace"
                    >
                      Make Prob:{' '}
                      <tspan fill={hoveredCell.available ? '#f97316' : '#94a3b8'} fontWeight="600">
                        {hoveredCell.makeProb === null ? (heatmapLoading && !modelPredictions.has(hoveredCell.id) ? 'Loading' : 'Unavailable') : `${hoveredCell.makeProb.toFixed(1)}%`}
                      </tspan>
                    </text>
                    <text
                      x={tooltipLayout.x + 10}
                      y={tooltipLayout.y + 51}
                      fill="#cbd5e1"
                      fontSize="10"
                      fontFamily="IBM Plex Mono, monospace"
                    >
                      Dist: {hoveredCell.distanceFt.toFixed(1)} ft
                    </text>
                    <text
                      x={tooltipLayout.x + 10}
                      y={tooltipLayout.y + 66}
                      fill="#94a3b8"
                      fontSize="10"
                      fontFamily="IBM Plex Mono, monospace"
                    >
                      X: {hoveredCell.xFt.toFixed(1)} ft, Y: {hoveredCell.yFt.toFixed(1)} ft
                    </text>
                  </g>
                )}
              </svg>

              {/* Selected-Location Information Readout Below the Court */}
              {selectedCell && (
                <div className="mt-3 pt-3 border-t border-white/15 grid grid-cols-2 sm:grid-cols-4 gap-3 px-1 items-center">
                  <div>
                    <p className="text-[10px] uppercase tracking-[0.1em] text-slate-400">
                      Predicted FG%
                    </p>
                    <p className="text-lg font-mono font-semibold tabular-nums text-[#f97316] leading-tight">
                      {selectedCell.makeProb === null ? (heatmapLoading && !modelPredictions.has(selectedCell.id) ? 'Loading…' : 'N/A') : `${selectedCell.makeProb.toFixed(1)}%`}
                    </p>
                    {!selectedCell.available && selectedCell.unavailableReason && (
                      <p className="mt-1 text-[9px] leading-tight text-slate-400">
                        {selectedCell.unavailableReason}
                      </p>
                    )}
                  </div>

                  <div>
                    <p className="text-[10px] uppercase tracking-[0.1em] text-slate-400">
                      Shot Zone
                    </p>
                    <p className="text-xs sm:text-sm font-medium text-white truncate">
                      {selectedCell.zone}
                    </p>
                  </div>

                  <div>
                    <p className="text-[10px] uppercase tracking-[0.1em] text-slate-400">
                      Distance
                    </p>
                    <p className="text-xs sm:text-sm font-mono tabular-nums text-slate-200">
                      {selectedCell.distanceFt.toFixed(1)} ft
                    </p>
                  </div>

                  <div>
                    <p className="text-[10px] uppercase tracking-[0.1em] text-slate-400">
                      Court Coords
                    </p>
                    <p className="text-xs sm:text-sm font-mono tabular-nums text-slate-200">
                      ({selectedCell.xFt.toFixed(1)}, {selectedCell.yFt.toFixed(1)}) ft
                    </p>
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
};
