
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import {
  getModelCatalog,
  type ApiCatalog,
} from "./shotLabApi";

interface ModelCatalogContextValue {
  catalog: ApiCatalog | null;
  loading: boolean;
  error: string | null;
  refreshCatalog: () => Promise<void>;
}

const ModelCatalogContext =
  createContext<ModelCatalogContextValue | undefined>(undefined);

export function ModelCatalogProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [catalog, setCatalog] = useState<ApiCatalog | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refreshCatalog = async () => {
    setLoading(true);
    setError(null);

    try {
      const data = await getModelCatalog();
      setCatalog(data);

      console.info("SHOT LAB model catalog loaded:", {
        players: data.players.length,
        teams: data.teams.length,
        actions: data.action_types.length,
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load model catalog."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refreshCatalog();
  }, []);

  const value = useMemo(
    () => ({
      catalog,
      loading,
      error,
      refreshCatalog,
    }),
    [catalog, loading, error]
  );

  return (
    <ModelCatalogContext.Provider value={value}>
      {children}
    </ModelCatalogContext.Provider>
  );
}

export function useModelCatalog() {
  const context = useContext(ModelCatalogContext);

  if (!context) {
    throw new Error(
      "useModelCatalog must be used inside ModelCatalogProvider."
    );
  }

  return context;
}
