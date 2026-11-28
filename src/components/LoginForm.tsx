import React, { useState } from 'react';
import { AlertCircle, ArrowRight, Flame, ShieldCheck } from 'lucide-react';

interface LoginFormProps {
  onLogin: (email: string, pass: string, stationName?: string) => Promise<void>;
  loading: boolean;
}

const LoginForm: React.FC<LoginFormProps> = ({ onLogin, loading }) => {
  const [email, setEmail] = useState('jan.mensik@gmail.com');
  const [password, setPassword] = useState('stanice01');
  const [stationName, setStationName] = useState('Centrální stanice 01');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await onLogin(email, password, stationName);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Neplatné přihlašovací údaje.');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-10 sm:flex sm:items-center sm:justify-center">
      <div className="mx-auto grid w-full max-w-4xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm lg:grid-cols-12">
        {/* Left operational overview panel */}
        <div className="flex flex-col justify-between bg-slate-900 p-8 text-white lg:col-span-5 lg:p-10">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-red-600 text-white">
                <Flame className="h-5 w-5" />
              </div>
              <span className="text-lg font-bold tracking-tight">FireGuard</span>
            </div>

            <h1 className="mt-10 text-2xl font-bold tracking-tight text-balance text-white sm:text-3xl">
              Evidence a revize zásahové techniky
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-slate-300">
              Přehled technických prostředků, pravidelné kontroly podle intervalů a rychlá identifikace pomocí QR štítků.
            </p>
          </div>

          <div className="mt-10 border-t border-slate-800 pt-6">
            <div className="flex items-start gap-3 text-xs leading-relaxed text-slate-300">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
              <span>
                Lokální evidence připravená pro rychlé skenování na zásahové stanici i v terénu.
              </span>
            </div>
          </div>
        </div>

        {/* Right sign-in form */}
        <div className="p-8 lg:col-span-7 lg:p-10">
          <div className="max-w-md">
            <h2 className="text-xl font-bold tracking-tight text-slate-900">Přihlášení ke stanici</h2>
            <p className="mt-1 text-sm text-slate-500">
              Zadejte své údaje pro vstup do evidence vybavení.
            </p>

            {error && (
              <div
                role="alert"
                className="mt-5 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-800"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <div>
                <label htmlFor="login-station" className="block text-sm font-medium text-slate-700">
                  Název stanice
                </label>
                <input
                  id="login-station"
                  type="text"
                  value={stationName}
                  onChange={(e) => setStationName(e.target.value)}
                  placeholder="např. Centrální stanice 01"
                  required
                  className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-red-600 focus:ring-2 focus:ring-red-600/15 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="login-email" className="block text-sm font-medium text-slate-700">
                  E-mailová adresa
                </label>
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="jmeno@stanice.cz"
                  required
                  className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-red-600 focus:ring-2 focus:ring-red-600/15 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="login-password" className="block text-sm font-medium text-slate-700">
                  Heslo
                </label>
                <input
                  id="login-password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                  minLength={3}
                  className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-red-600 focus:ring-2 focus:ring-red-600/15 focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="mt-2 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-red-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-red-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <span>{loading ? 'Přihlašování...' : 'Přihlásit se'}</span>
                {!loading && <ArrowRight className="h-4 w-4" />}
              </button>
            </form>

            <p className="mt-6 text-xs text-slate-500">
              Pro přístup k dalším stanicím kontaktujte velitele nebo správce jednotky.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default LoginForm;
