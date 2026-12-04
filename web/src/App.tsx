import { Navigate, Route, Routes } from "react-router-dom";
import { LabLayout } from "./components/LabLayout";
import { Layout } from "./components/Layout";
import { needsPassword, useAuth } from "./lib/auth";
import { adminAccess } from "./lib/navigation";
import { supabase } from "./lib/supabase";
import { TickedRunsProvider } from "./lib/tickedRuns";
import { AccountPage } from "./pages/AccountPage";
import { AdminPage } from "./pages/AdminPage";
import { BacktestPage } from "./pages/BacktestPage";
import { ComparePage } from "./pages/ComparePage";
import { HistoryPage } from "./pages/HistoryPage";
import { HowItWorksPage } from "./pages/HowItWorksPage";
import { LabPage } from "./pages/LabPage";
import { LoginPage } from "./pages/LoginPage";
import { MorePage } from "./pages/MorePage";
import { OverviewPage } from "./pages/OverviewPage";
import { PortfoliosPage } from "./pages/PortfoliosPage";
import { ResearchPage } from "./pages/ResearchPage";
import { SetPasswordPage } from "./pages/SetPasswordPage";

/** Admin for the admin; anyone else goes home. Until `/me` answers, it waits (#158). */
function AdminRoute({ access }: { access: ReturnType<typeof adminAccess> }) {
  if (access === "wait") return <div className="center muted">Loading…</div>;
  return access === "allow" ? <AdminPage /> : <Navigate to="/" replace />;
}

export function App() {
  const { session, loading, me, meError } = useAuth();
  if (loading) return <div className="center muted">Loading…</div>;
  if (!session) return <LoginPage />;
  if (needsPassword(session.user)) return <SetPasswordPage />;
  if (meError)
    return (
      <div className="center">
        <p className="error">Could not reach the API: {meError.message}</p>
        {/* A session can outlive its account (deleted on another device); let it go. */}
        <button className="ghost" onClick={() => supabase.auth.signOut({ scope: "local" })}>
          Sign out
        </button>
      </div>
    );
  return (
    <Routes>
      {/* History shares its ticked runs with the shell's ⌘K palette (#151). */}
      <Route element={<TickedRunsProvider><Layout /></TickedRunsProvider>}>
        <Route index element={<OverviewPage />} />
        <Route path="lab" element={<LabLayout />}>
          <Route index element={<LabPage />} />
          <Route path="history" element={<HistoryPage />} />
        </Route>
        <Route path="backtests" element={<Navigate to="/lab/history" replace />} />
        <Route path="backtests/:id" element={<BacktestPage />} />
        <Route path="research" element={<ResearchPage />} />
        <Route path="compare" element={<ComparePage />} />
        <Route path="portfolios" element={<PortfoliosPage />} />
        <Route path="how-it-works" element={<HowItWorksPage />} />
        <Route path="account" element={<AccountPage />} />
        <Route path="more" element={<MorePage />} />
        <Route path="admin" element={<AdminRoute access={adminAccess(me)} />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
