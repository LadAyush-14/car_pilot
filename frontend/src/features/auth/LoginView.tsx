import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Lock, ShieldCheck, User } from 'lucide-react';
import { apiClient, setAuthToken } from '../../api/client';
import { useToast } from '../../components/Toast';
import { AuthUser } from '../../types';
import brandHeroImg from '../../public/images/CarPilot ERP Automotive Branding.png';

const loginSchema = z.object({
  userId: z.string().trim().min(1, 'User ID is required'),
  password: z.string().min(1, 'Password is required'),
});

type LoginForm = z.infer<typeof loginSchema>;

interface LoginViewProps {
  onLoginSuccess: (user: AuthUser) => void;
}

export function LoginView({ onLoginSuccess }: LoginViewProps) {
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const toast = useToast();

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
  });

  const onSubmit = async (data: LoginForm) => {
    setErrorMsg(null);
    try {
      const res = await apiClient.post<{ token: string; user: AuthUser }>(
        '/api/auth/login',
        data
      );
      setAuthToken(res.data.token);
      toast.success(`Welcome back, ${res.data.user.name}`);
      onLoginSuccess(res.data.user);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Sign-in failed. Check credentials.';
      setErrorMsg(msg);
      toast.error(msg);
    }
  };

  const fillDemo = (userId: string, password: string) => {
    setValue('userId', userId);
    setValue('password', password);
  };

  return (
    <div className="w-screen h-screen overflow-hidden bg-white grid grid-cols-1 lg:grid-cols-12">
      {/* Left Branding Hero Panel */}
      <div className="lg:col-span-7 h-56 sm:h-72 lg:h-full bg-white relative flex items-center justify-center overflow-hidden">
        <img
          src={brandHeroImg}
          alt="CarPilot ERP — Navigate Every Deal"
          className="w-full h-full object-cover object-left"
        />
      </div>

      {/* Right Sign-In Form Panel */}
      <div className="lg:col-span-5 h-full p-6 sm:p-10 flex flex-col justify-center bg-white overflow-y-auto">
        <div className="w-full max-w-md mx-auto bg-white rounded-2xl border-2 border-blue-600/25 shadow-xl ring-1 ring-blue-500/10 overflow-hidden">
          <div className="h-1.5 w-full bg-gradient-to-r from-blue-600 via-blue-500 to-orange-500" />
          <div className="p-7 sm:p-8">
          <div className="mb-6">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-50 border border-blue-200 text-blue-700 text-[11px] font-semibold mb-3">
              <ShieldCheck className="w-3.5 h-3.5" />
              Dealership Operations Portal
            </div>
            <h1 className="font-display text-2xl font-bold text-slate-900">
              Sign In
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Access your dealership ledger, inventory, and GST closing desk
            </p>
          </div>

          {errorMsg && (
            <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                User ID
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  {...register('userId')}
                  type="text"
                  placeholder="e.g. admin"
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-slate-50 border border-slate-300 text-sm text-slate-900 focus:bg-white focus:outline-none focus:border-blue-600"
                />
              </div>
              {errors.userId && (
                <p className="mt-1 text-xs text-red-600">{errors.userId.message}</p>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  {...register('password')}
                  type="password"
                  placeholder="••••••••"
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-slate-50 border border-slate-300 text-sm text-slate-900 focus:bg-white focus:outline-none focus:border-blue-600"
                />
              </div>
              {errors.password && (
                <p className="mt-1 text-xs text-red-600">{errors.password.message}</p>
              )}
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-semibold text-sm shadow-sm transition cursor-pointer"
            >
              {isSubmitting ? 'Signing in...' : 'Sign In'}
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-slate-200">
            <p className="text-[11px] font-medium text-slate-500 mb-2">
              Quick-Fill Demo Accounts:
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => fillDemo('admin', 'dealer123')}
                className="py-2 px-3 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs text-slate-800 font-medium cursor-pointer transition"
              >
                Fill Admin
              </button>
              <button
                type="button"
                onClick={() => fillDemo('employee', 'employee123')}
                className="py-2 px-3 rounded-lg bg-orange-50 hover:bg-orange-100 border border-orange-200 text-xs text-orange-800 font-medium cursor-pointer transition"
              >
                Fill Employee
              </button>
            </div>
          </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export const LoginPage = LoginView;
