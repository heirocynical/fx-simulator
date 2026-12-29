import { Suspense, lazy } from "react";
import { createHashRouter, Outlet, RouterProvider } from "react-router-dom";
import { AppLayout } from "./components/AppLayout";
import { ThemeProvider } from "./lib/theme";

// Route-level code splitting to keep initial bundle well within performance budget
const HomePage = lazy(() => import("./pages/HomePage"));
const RatesBoardPage = lazy(() => import("./pages/RatesBoardPage"));
const StrategyTesterPage = lazy(() => import("./pages/StrategyTesterPage"));
const PracticeGamePage = lazy(() => import("./pages/PracticeGamePage"));
const LearnPage = lazy(() => import("./pages/LearnPage"));
const NewsPage = lazy(() => import("./pages/NewsPage"));
const NotFoundPage = lazy(() => import("./pages/NotFoundPage"));

function PageLoader() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="fx-card p-8 text-center text-sm"
      style={{ color: "var(--muted)" }}
    >
      Loading view...
    </div>
  );
}

function RootShell() {
  return (
    <AppLayout>
      <Suspense fallback={<PageLoader />}>
        <Outlet />
      </Suspense>
    </AppLayout>
  );
}

const router = createHashRouter([
  {
    path: "/",
    element: <RootShell />,
    children: [
      { index: true, element: <HomePage /> },
      { path: "rates", element: <RatesBoardPage /> },
      { path: "tester", element: <StrategyTesterPage /> },
      { path: "practice", element: <PracticeGamePage /> },
      { path: "news", element: <NewsPage /> },
      { path: "learn", element: <LearnPage /> },
      { path: "learn/:slug", element: <LearnPage /> },
      { path: "*", element: <NotFoundPage /> },
    ],
  },
]);

export function App() {
  return (
    <ThemeProvider>
      <RouterProvider router={router} />
    </ThemeProvider>
  );
}

export default App;
