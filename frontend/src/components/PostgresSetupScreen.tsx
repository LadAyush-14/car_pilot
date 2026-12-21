import { AlertTriangle, Database, RefreshCw, Server } from 'lucide-react';

interface PostgresSetupScreenProps {
  apiReachable: boolean;
  databaseError?: string;
  onRetry: () => void;
  isRetrying: boolean;
}

export function PostgresSetupScreen({
  apiReachable,
  databaseError,
  onRetry,
  isRetrying,
}: PostgresSetupScreenProps) {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex items-center justify-center p-6">
      <div className="max-w-lg w-full bg-white border border-slate-200 rounded-2xl p-8 shadow-2xl">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-12 h-12 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-700">
            {apiReachable ? <Database className="w-6 h-6" /> : <Server className="w-6 h-6" />}
          </div>
          <div>
            <h1 className="text-xl font-semibold text-slate-900">
              {apiReachable
                ? 'Local PostgreSQL 16 Not Connected'
                : 'Starting MotorLedger Local API...'}
            </h1>
            <p className="text-sm text-slate-500">
              {apiReachable
                ? 'The local API is running, but PostgreSQL is unreachable.'
                : 'Waiting for the local 127.0.0.1:4545 service to respond.'}
            </p>
          </div>
        </div>

        {databaseError && (
          <div className="mb-5 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-mono break-all flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
            <span>{databaseError}</span>
          </div>
        )}

        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 mb-6 text-sm text-slate-700 space-y-2">
          <p className="font-medium text-slate-900">Quick Checklist:</p>
          <ol className="list-decimal list-inside space-y-1.5 text-xs text-slate-500">
            <li>Ensure PostgreSQL 16 service is running on <code className="text-slate-800">localhost:5432</code>.</li>
            <li>Verify <code className="text-slate-800">DATABASE_URL</code> in your local <code className="text-slate-800">.env</code> file.</li>
            <li>
              Run <code className="text-slate-800">npm run prisma:migrate</code> and{' '}
              <code className="text-slate-800">npm run prisma:seed</code> for first-time setup.
            </li>
          </ol>
        </div>

        <button
          onClick={onRetry}
          disabled={isRetrying}
          className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-medium text-sm flex items-center justify-center gap-2 transition cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${isRetrying ? 'animate-spin' : ''}`} />
          {isRetrying ? 'Checking Connection...' : 'Retry Connection'}
        </button>
      </div>
    </div>
  );
}
