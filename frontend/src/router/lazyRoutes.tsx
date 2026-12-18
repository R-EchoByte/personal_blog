import { lazy, Suspense, type ReactElement } from "react";

const HomePage = lazy(() => import("../pages/HomePage"));
const AiToolsPage = lazy(() => import("../pages/AiToolsPage"));
const BlogPage = lazy(() => import("../pages/BlogPage"));
const MoviesPage = lazy(() => import("../pages/MoviesPage"));
const MoviePlayerPage = lazy(() => import("../pages/MoviePlayerPage"));
const NotFoundPage = lazy(() => import("../pages/NotFoundPage"));
const SoftwareAccountAdminPage = lazy(
  () => import("../pages/SoftwareAccountAdminPage"),
);
const SoftwareAdminPage = lazy(() => import("../pages/SoftwareAdminPage"));
const SoftwarePage = lazy(() => import("../pages/SoftwarePage"));
const SoftwareDetailPage = lazy(() => import("../pages/SoftwareDetailPage"));
const IoTControlPage = lazy(() => import("../pages/IoTControlPage"));

const routeImporters = {
  "/": () => import("../pages/HomePage"),
  "/blog": () => import("../pages/BlogPage"),
  "/ai": () => import("../pages/AiToolsPage"),
  "/software": () => import("../pages/SoftwarePage"),
  "/software/admin": () => import("../pages/SoftwareAdminPage"),
  "/software/admin/accounts": () => import("../pages/SoftwareAccountAdminPage"),
  "/movies": () => import("../pages/MoviesPage"),
  "*": () => import("../pages/NotFoundPage"),
  "/movies/play": () => import("../pages/MoviePlayerPage"),
  "/iot-control": () => import("../pages/IoTControlPage"),
} as const;

const prefetchedRoutes = new Set<string>();

function RouteFallback() {
  return <div className="route-loading-shell">页面加载中...</div>;
}

function withSuspense(element: ReactElement) {
  return <Suspense fallback={<RouteFallback />}>{element}</Suspense>;
}

export function preloadRoute(path: string) {
  if (prefetchedRoutes.has(path)) return;
  const importer = routeImporters[path as keyof typeof routeImporters];
  if (!importer) return;
  prefetchedRoutes.add(path);
  void importer();
}

export const lazyRouteElements = {
  home: withSuspense(<HomePage />),
  blog: withSuspense(<BlogPage />),
  ai: withSuspense(<AiToolsPage />),
  iotControl: withSuspense(<IoTControlPage />),
  software: withSuspense(<SoftwarePage />),
  softwareDetail: withSuspense(<SoftwareDetailPage />),
  softwareAdmin: withSuspense(<SoftwareAdminPage />),
  softwareAccountAdmin: withSuspense(<SoftwareAccountAdminPage />),
  movies: withSuspense(<MoviesPage />),
  notFound: withSuspense(<NotFoundPage />),
  moviePlayer: withSuspense(<MoviePlayerPage />),
} as const;
