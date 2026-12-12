import { zodResolver } from '@hookform/resolvers/zod';
import { loginSchema } from '@payroll/shared';
import { Eye, EyeOff, FileSpreadsheet, Moon, Sun } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import { Button, Card } from '../components/ui/Primitives';
import { useAuth } from '../hooks/useAuth';
import { useTheme } from '../hooks/useTheme';
import { ApiClientError } from '../lib/apiClient';

export function LoginPage() {
  const { login } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(loginSchema),
    mode: 'onBlur',
  });

  const onSubmit = async (values) => {
    setServerError(null);
    try {
      await login(values);
      navigate('/', { replace: true });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setServerError(err.message);
      } else {
        setServerError('Unable to sign in. Please check your connection.');
      }
    }
  };

  return (
    <main className="relative flex min-h-dvh items-center justify-center bg-google-canvas px-4 py-12">
      <button
        type="button"
        onClick={toggleTheme}
        aria-pressed={theme === 'dark'}
        aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
        title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
        className="absolute right-5 top-5 inline-flex h-10 w-10 items-center justify-center rounded-full border border-google-border bg-google-surface text-google-textMuted hover:bg-google-surfaceAlt hover:text-google-text"
      >
        {theme === 'dark' ? (
          <Sun className="h-4 w-4" aria-hidden="true" />
        ) : (
          <Moon className="h-4 w-4" aria-hidden="true" />
        )}
      </button>
      <Card className="w-full max-w-[440px] rounded-3xl p-8 sm:p-10">
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-google-blue text-google-onBlue shadow-sm">
            <FileSpreadsheet className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-google-text">Sign in</h1>
          <p className="mt-1.5 text-sm text-google-textMuted">
            Continue to Payroll Desk Workspace
          </p>
        </div>

        {serverError && (
          <div
            role="alert"
            className="mb-5 rounded-xl border border-google-red/30 bg-google-redSoft px-4 py-3 text-sm text-google-red"
          >
            {serverError}
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
          <div>
            <label htmlFor="username" className="mb-1.5 block text-sm font-medium text-google-text">
              Username
            </label>
            <input
              id="username"
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="next"
              aria-invalid={errors.username ? 'true' : 'false'}
              aria-describedby={errors.username ? 'username-error' : undefined}
              className="min-h-[44px] w-full rounded-xl border border-google-border bg-google-surface px-3.5 py-2.5 text-sm text-google-text focus:border-google-blue focus:outline-none"
              {...register('username')}
            />
            {errors.username && (
              <p id="username-error" className="mt-1.5 text-xs font-medium text-google-red">
                {errors.username.message}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="password"
              className="mb-1.5 block text-sm font-medium text-google-text"
            >
              Password
            </label>
            <div className="relative">
              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                enterKeyHint="done"
                aria-invalid={errors.password ? 'true' : 'false'}
                aria-describedby={errors.password ? 'password-error' : undefined}
                className="min-h-[44px] w-full rounded-xl border border-google-border bg-google-surface px-3.5 py-2.5 pr-11 text-sm text-google-text focus:border-google-blue focus:outline-none"
                {...register('password')}
              />
              <button
                type="button"
                aria-pressed={showPassword}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-google-textMuted hover:bg-google-surfaceAlt"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
            {errors.password && (
              <p id="password-error" className="mt-1.5 text-xs font-medium text-google-red">
                {errors.password.message}
              </p>
            )}
          </div>

          <Button type="submit" disabled={isSubmitting} className="min-h-[44px] w-full text-sm">
            {isSubmitting ? 'Signing in...' : 'Sign in'}
          </Button>
        </form>
      </Card>
    </main>
  );
}
