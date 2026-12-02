import { Navigate, Route, Routes } from "react-router-dom";
import { LabLayout } from "./components/LabLayout";
import { Layout } from "./components/Layout";
import { needsPassword, useAuth } from "./lib/auth";
import { supabase } from "./lib/supabase";
import { AccountPage } from "./pages/AccountPage";
import { AdminPage } from "./pages/AdminPage";
import { BacktestPage } from "./pages/BacktestPage";
import { ComparePage } from "./pages/ComparePage";
import { HistoryPage } from "./pages/HistoryPage";
import { LabPage } from "./pages/LabPage";
import { LoginPage } from "./pages/LoginPage";
import { MorePage } from "./pages/MorePage";
import { ResearchPage } from "./pages/ResearchPage";
import { SetPasswordPage } from "./pages/SetPasswordPage";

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
      <Route element={<Layout />}>
        {/* Overview takes `/` once it exists (#146). */}
        <Route index element={<Navigate to="/lab" replace />} />
        <Route path="lab" element={<LabLayout />}>
          <Route index element={<LabPage />} />
          <Route path="history" element={<HistoryPage />} />
        </Route>
        <Route path="backtests" element={<Navigate to="/lab/history" replace />} />
        <Route path="backtests/:id" element={<BacktestPage />} />
        <Route path="research" element={<ResearchPage />} />
        <Route path="compare" element={<ComparePage />} />
        <Route path="account" element={<AccountPage />} />
        <Route path="more" element={<MorePage />} />
        <Route
          path="admin"
          element={me?.is_admin ? <AdminPage /> : <Navigate to="/" replace />}
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
