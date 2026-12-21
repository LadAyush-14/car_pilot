import { ReactNode } from 'react';

export interface ColumnDef<T> {
  key: string;
  header: string;
  render: (row: T) => ReactNode;
}

interface DataTableProps<T> {
  columns: ColumnDef<T>[];
  data: T[];
  emptyMessage?: string;
  keyExtractor: (row: T) => string;
  footer?: ReactNode;
}

export function DataTable<T>({
  columns,
  data,
  emptyMessage = 'No records found.',
  keyExtractor,
  footer,
}: DataTableProps<T>) {
  if (data.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-xs">
        <div className="p-8 text-center text-sm text-slate-500">{emptyMessage}</div>
        {footer && (
          <div className="border-t border-slate-200 bg-slate-50/70 px-4 py-2.5">{footer}</div>
        )}
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-xs">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-100/80 text-xs uppercase text-slate-600 border-b border-slate-200">
            <tr>
              {columns.map((col) => (
                <th key={col.key} className="px-4 py-3 font-semibold">
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {data.map((row) => (
              <tr key={keyExtractor(row)} className="hover:bg-slate-50 transition">
                {columns.map((col) => (
                  <td key={col.key} className="px-4 py-3 text-slate-800">
                    {col.render(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {footer && (
        <div className="border-t border-slate-200 bg-slate-50/70 px-4 py-2.5">{footer}</div>
      )}
    </div>
  );
}
