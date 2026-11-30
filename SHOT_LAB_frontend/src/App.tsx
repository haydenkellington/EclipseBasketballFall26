
import { useState } from "react";

import { BestPlayerScreen } from "./components/BestPlayerScreen";
import { PlayerShotMapScreen } from "./components/PlayerShotMapScreen";

import {
  DEFAULT_SCENARIO,
  EvaluatedPlayer,
  ScenarioInputs,
} from "./data/basketballData";

import { ModelCatalogProvider } from "./services/ModelCatalogContext";

function ShotLabApp() {
  const [scenario, setScenario] =
    useState<ScenarioInputs>(DEFAULT_SCENARIO);

  const [selectedPlayer, setSelectedPlayer] =
    useState<EvaluatedPlayer | null>(null);

  if (selectedPlayer) {
    return (
      <PlayerShotMapScreen
        initialPlayer={selectedPlayer}
        initialDefensiveTeam={scenario.defensiveTeam}
        initialMatchup={scenario.defender}
        initialQuarter={scenario.quarter}
        initialTimeRemaining={scenario.timeRemaining}
        onBack={() => setSelectedPlayer(null)}
      />
    );
  }

  return (
    <BestPlayerScreen
      scenario={scenario}
      onScenarioChange={setScenario}
      onSelectPlayer={setSelectedPlayer}
    />
  );
}

export default function App() {
  return (
    <ModelCatalogProvider>
      <ShotLabApp />
    </ModelCatalogProvider>
  );
}
