import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Route, Router as WouterRouter, Switch } from "wouter";
import { useHashLocation } from "wouter/use-hash-location";
import AuthGate from "./components/AuthGate";
import ErrorBoundary from "./components/ErrorBoundary";
import { CollectionProvider } from "./contexts/CollectionContext";
import { ThemeProvider } from "./contexts/ThemeContext";
import Home from "./pages/Home";
import SearchPage from "./pages/Search";
import ScannerPage from "./pages/Scanner";
import SetsPage from "./pages/Sets";

const USE_HASH_ROUTER =
  typeof window !== "undefined" &&
  (window.location.hostname.endsWith("github.io") || window.location.protocol === "file:");

function AppRoutes() {
  return (
    <WouterRouter hook={USE_HASH_ROUTER ? useHashLocation : undefined}>
      <Switch>
        <Route path="/" component={Home} />
        <Route path="/colecoes" component={SetsPage} />
        <Route path="/buscar" component={SearchPage} />
        <Route path="/scanner" component={ScannerPage} />
        <Route>{() => <Home />}</Route>
      </Switch>
    </WouterRouter>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="dark">
        <TooltipProvider>
          <AuthGate>
            <CollectionProvider>
              <Toaster />
              <AppRoutes />
            </CollectionProvider>
          </AuthGate>
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
