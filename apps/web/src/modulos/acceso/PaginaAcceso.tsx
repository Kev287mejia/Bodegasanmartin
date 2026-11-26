import React, { useState } from 'react';
import { ArrowRight, Eye, EyeOff, Lock, User } from 'lucide-react';
import { useAuth } from '../../contextos/SesionContexto';
import { ApiError } from '../../servicios';
import { OctagonButton } from '../../componentes/interfaz/Primitivos';

const UNIFORM_INPUT_CLASS =
  'w-full h-10 bg-[#12141A] border border-white/[0.14] rounded-md text-sm text-white placeholder:text-zinc-500 transition-colors focus:outline-none focus:border-white/40 focus:ring-2 focus:ring-[#DC141A]/25 [&:-webkit-autofill]:[-webkit-text-fill-color:#ffffff] [&:-webkit-autofill]:[box-shadow:0_0_0px_1000px_#12141A_inset]';

export function LoginPage() {
  const { login } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await login(username.trim(), password);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Error de conexión con el servidor.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-dvh lg:h-dvh w-full lg:overflow-hidden grid grid-cols-1 lg:grid-cols-12 bg-[#0A0B0E] text-white">
      <div className="lg:col-span-5 bg-[#0A0B0E] flex items-center justify-center py-10 px-6 lg:h-full border-b lg:border-b-0 lg:border-r border-white/[0.06]">
        <div className="flex flex-col items-center select-none">
          <svg
            viewBox="0 0 200 200"
            role="img"
            aria-label="Carnes San Martín"
            className="w-32 h-32 sm:w-40 sm:h-40 lg:w-48 lg:h-48"
          >
            <polygon
              points="64,18 136,18 182,64 182,136 136,182 64,182 18,136 18,64"
              fill="#E60000"
              stroke="#E60000"
              strokeWidth="22"
              strokeLinejoin="round"
            />
            <circle cx="100" cy="100" r="47" fill="#FFFFFF" />
          </svg>

          <div className="mt-5 w-32 sm:w-40 lg:w-48 text-left font-bold tracking-[0.03em] text-white text-2xl sm:text-[28px] lg:text-[32px] leading-[1.06]">
            <div>CARNES</div>
            <div>SAN</div>
            <div>MARTÍN</div>
          </div>
        </div>
      </div>

      <div className="lg:col-span-7 h-full flex flex-col justify-between bg-[#0A0B0E] px-6 sm:px-12 lg:px-16 xl:px-24 py-6 lg:py-8">
        <header className="flex items-center justify-center text-center border-b border-white/[0.06] pb-4">
          <div className="flex items-center justify-center gap-2.5">
            <svg viewBox="0 0 32 32" aria-hidden="true" className="w-5 h-5 shrink-0">
              <polygon
                points="10,3 22,3 29,10 29,22 22,29 10,29 3,22 3,10"
                fill="#E60000"
                stroke="#E60000"
                strokeWidth="3"
                strokeLinejoin="round"
              />
              <circle cx="16" cy="16" r="6.8" fill="#FFFFFF" />
            </svg>
            <div className="text-xs font-bold tracking-[0.06em] text-white">
              INDUSTRIAL COMERCIAL SAN MARTÍN, S.A.
            </div>
          </div>
        </header>

        <main className="w-full max-w-[380px] mx-auto my-8 lg:my-0">
          <div className="mb-7 text-center">
            <h1 className="text-2xl font-bold tracking-tight text-white">
              Iniciar sesión
            </h1>
            <p className="text-xs text-zinc-400 mt-1.5 leading-relaxed">
              Ingrese sus credenciales operativas para acceder al control de bodega y remisiones.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="login-username"
                className="block text-xs font-semibold text-zinc-200 mb-1.5"
              >
                Usuario
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="login-username"
                  type="text"
                  required
                  autoFocus
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="nombre.apellido"
                  className={`${UNIFORM_INPUT_CLASS} pl-9 pr-3.5`}
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-xs font-semibold text-zinc-200 mb-1.5"
              >
                Contraseña
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className={`${UNIFORM_INPUT_CLASS} pl-9 pr-10`}
                />
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-zinc-400 hover:text-white transition-colors cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="px-3.5 py-2.5 rounded-md bg-[#DC141A]/15 border border-[#DC141A]/40 text-xs text-red-200 font-medium"
              >
                {error}
              </div>
            )}

            <div className="pt-1.5">
              <OctagonButton
                type="submit"
                variant="primary"
                size="lg"
                disabled={loading}
                className="w-full h-10"
              >
                {loading ? 'Verificando acceso...' : 'Ingresar al sistema'}
                <ArrowRight className="w-4 h-4" />
              </OctagonButton>
            </div>
          </form>
        </main>

        <footer className="flex flex-col items-center justify-center text-center gap-0.5 border-t border-white/[0.06] pt-4 text-[11px] text-zinc-500">
          <span>Uso exclusivo de personal autorizado · Bodega Finca El Paraíso</span>
          <span className="font-mono">© {new Date().getFullYear()} Carnes San Martín</span>
        </footer>
      </div>
    </div>
  );
}
