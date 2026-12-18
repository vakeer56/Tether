import { Link, Route, Routes } from 'react-router-dom';

function HomePage() {
  return (
    <main className="mx-auto max-w-4xl px-6 py-16">
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-8">
        <p className="text-xs font-semibold uppercase tracking-widest text-amber-400">
          Phase 0 — Project Initialization
        </p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-white">
          Tether
        </h1>
        <p className="mt-3 text-slate-300">
          AI-Powered Industrial Spare-Part Discovery and Emergency Recovery Network.
        </p>
        <div className="mt-6 flex gap-3">
          <Link
            to="/health"
            className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-medium text-slate-950 hover:bg-amber-400"
          >
            System Status
          </Link>
        </div>
      </div>
    </main>
  );
}

function HealthPage() {
  return (
    <main className="mx-auto max-w-4xl px-6 py-16">
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-8">
        <h2 className="text-xl font-semibold text-white">Frontend Router Active</h2>
        <p className="mt-2 text-sm text-slate-300">
          React + Vite + JavaScript + Tailwind CSS + React Router initialized.
        </p>
        <Link
          to="/"
          className="mt-4 inline-block text-sm font-medium text-amber-400 hover:underline"
        >
          ← Back to Home
        </Link>
      </div>
    </main>
  );
}

export default function App() {
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/health" element={<HealthPage />} />
      </Routes>
    </div>
  );
}
