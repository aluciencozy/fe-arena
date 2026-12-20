import { lazy, Suspense } from "react";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { AuthProvider } from "@/context/AuthContext";
import Account from "@/pages/Account";
import Home from "@/pages/Home";
import Room from "@/pages/Room";
import Solo from "@/pages/Solo";

const CPractice = lazy(() => import("@/pages/CPractice"));

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/room/:id" element={<Room />} />
          <Route path="/solo" element={<Solo />} />
          <Route
            path="/practice/c"
            element={<Suspense fallback={<p role="status">Opening C sandbox…</p>}><CPractice /></Suspense>}
          />
          <Route path="/account" element={<Account />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
