import { useMemo, useState } from 'react';
import { ErpShell } from '../components/stitch/ErpShell.jsx';
import { useToast } from '../components/stitch/ToastContext.jsx';
import { getAttendanceRecords, saveAttendanceRecords } from '../services/mockErpService.js';
import { exportToExcel } from '../utils/excel.js';
import { toInputDate } from '../utils/formatters.js';

export default function AttendanceRegisterPage() {
  const { showToast } = useToast();

  const [viewMode, setViewMode] = useState('daily');
  const [dateKey, setDateKey] = useState(() => toInputDate(new Date()));
  const [branchFilter, setBranchFilter] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [rows, setRows] = useState(() => getAttendanceRecords(dateKey));

  const handleDateChange = (nextDate) => {
    setDateKey(nextDate);
    setRows(getAttendanceRecords(nextDate));
  };

  const filteredRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return rows.filter((r) => {
      const matchBranch = branchFilter === 'all' || r.branch === branchFilter;
      const matchSearch = !q || r.name.toLowerCase().includes(q) || r.role.toLowerCase().includes(q);
      return matchBranch && matchSearch;
    });
  }, [rows, branchFilter, searchTerm]);

  const kpis = useMemo(() => {
    const total = rows.length;
    const present = rows.filter((r) => r.status === 'Present').length;
    const half = rows.filter((r) => r.status === 'Half-Day').length;
    const absent = rows.filter((r) => r.status === 'Absent').length;
    return { total, present, half, absent };
  }, [rows]);

  const changeStatus = (id, status) => {
    const next = rows.map((r) =>
      r.id === id
        ? {
            ...r,
            status,
            inTime: status === 'Absent' ? '—' : r.inTime === '—' ? '06:00 AM' : r.inTime
          }
        : r
    );
    setRows(next);
  };

  const markAllPresent = () => {
    const next = rows.map((r) => ({ ...r, status: 'Present', inTime: r.inTime === '—' ? '06:00 AM' : r.inTime }));
    setRows(next);
    showToast('Marked all staff Present for selected date');
  };

  const handleSaveRegister = () => {
    saveAttendanceRecords(dateKey, rows);
    showToast(`Attendance register saved locally for ${dateKey}`);
  };

  const handleExport = () => {
    const data = filteredRows.map((r) => ({
      StaffID: r.id,
      Name: r.name,
      Role: r.role,
      Branch: r.branch,
      Shift: r.shift,
      Status: r.status,
      CheckIn: r.inTime,
      PayableDays: r.payableDays
    }));
    exportToExcel(data, `attendance_${dateKey}`);
    showToast(`Exported ${data.length} attendance records`);
  };

  return (
    <ErpShell
      breadcrumbs={[{ label: 'Management' }, { label: 'Attendance Register' }]}
      headerRight={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExport}
            className="px-3 py-1.5 rounded bg-surface-container-lowest border border-outline-variant text-on-surface hover:bg-surface-container-low font-label text-label-md shrink-0"
          >
            Save as Excel
          </button>
          <button
            type="button"
            onClick={handleSaveRegister}
            className="px-3 py-1.5 rounded bg-secondary text-on-secondary hover:bg-primary font-label text-label-md shrink-0"
          >
            Save Register
          </button>
        </div>
      }
      showDefaultHeaderTools={false}
    >
      {/* Page Title & View Toggle */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-gutter-md">
        <div>
          <h1 data-design-text-token="headline-lg" className="font-headline text-headline-lg text-primary">
            Staff Attendance Register
          </h1>
          <p className="font-body text-body-md text-on-surface-variant">
            Track daily check-ins, harbour &amp; cold-storage shifts, leaves, and monthly payable days.
          </p>
        </div>
        <div className="flex items-center gap-1.5 bg-surface-container-lowest border border-outline-variant rounded-md p-1 shadow-sm shrink-0">
          <button
            type="button"
            onClick={() => setViewMode('daily')}
            className={`px-3.5 py-1.5 rounded font-label text-label-md shrink-0 ${
              viewMode === 'daily' ? 'bg-primary text-on-primary' : 'text-on-surface-variant hover:bg-surface-container-low'
            }`}
          >
            Daily Register
          </button>
          <button
            type="button"
            onClick={() => setViewMode('monthly')}
            className={`px-3.5 py-1.5 rounded font-label text-label-md shrink-0 ${
              viewMode === 'monthly' ? 'bg-primary text-on-primary' : 'text-on-surface-variant hover:bg-surface-container-low'
            }`}
          >
            Monthly Summary
          </button>
        </div>
      </div>

      {/* Attendance KPI Cards */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-md items-stretch">
        <article className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-md shadow-sm h-full">
          <p data-design-text-token="label-md" className="font-label text-label-md text-on-surface-variant">Total Staff</p>
          <p data-design-text-token="headline-md" className="font-headline text-headline-md text-primary tabular-nums mt-1">{kpis.total}</p>
          <p className="font-body text-body-sm text-on-surface-variant mt-0.5">Chennai Central &amp; Harbour</p>
        </article>
        <article className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-md shadow-sm h-full">
          <p data-design-text-token="label-md" className="font-label text-label-md text-on-surface-variant">Present Today</p>
          <p data-design-text-token="headline-md" className="font-headline text-headline-md text-success tabular-nums mt-1">{kpis.present}</p>
          <p className="font-body text-body-sm text-success mt-0.5">On duty</p>
        </article>
        <article className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-md shadow-sm h-full">
          <p data-design-text-token="label-md" className="font-label text-label-md text-on-surface-variant">Half Day / Late</p>
          <p data-design-text-token="headline-md" className="font-headline text-headline-md text-warning tabular-nums mt-1">{kpis.half}</p>
          <p className="font-body text-body-sm text-on-surface-variant mt-0.5">Partial shift</p>
        </article>
        <article className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-md shadow-sm h-full">
          <p data-design-text-token="label-md" className="font-label text-label-md text-on-surface-variant">Absent / Leave</p>
          <p data-design-text-token="headline-md" className="font-headline text-headline-md text-error tabular-nums mt-1">{kpis.absent}</p>
          <p className="font-body text-body-sm text-on-surface-variant mt-0.5">Approved or unexcused</p>
        </article>
      </section>

      {/* Filter & Action Toolbar */}
      <section className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-gutter-md">
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2">
            <span className="font-label text-label-md text-on-surface-variant shrink-0">Date:</span>
            <input
              type="date"
              value={dateKey}
              onChange={(e) => handleDateChange(e.target.value)}
              className="rounded border border-outline-variant px-3 py-1.5 text-body-md text-on-surface"
            />
          </label>
          <select
            value={branchFilter}
            onChange={(e) => setBranchFilter(e.target.value)}
            className="rounded border border-outline-variant px-3 py-1.5 text-body-md text-on-surface"
          >
            <option value="all">All Branches</option>
            <option value="Chennai Central">Chennai Central</option>
            <option value="Kasimedu Harbour">Kasimedu Harbour</option>
          </select>
          <div className="relative">
            <span className="material-symbols-outlined text-[18px] text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true">
              search
            </span>
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search staff name..."
              className="rounded border border-outline-variant pl-9 pr-3 py-1.5 text-body-md text-on-surface placeholder:text-on-surface-variant/60"
            />
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={markAllPresent}
            className="px-3 py-1.5 rounded border border-outline-variant bg-surface-container-lowest hover:bg-surface-container-low font-label text-label-md text-primary shrink-0"
          >
            Mark All Present
          </button>
        </div>
      </section>

      {viewMode === 'daily' ? (
        <section className="bg-surface-container-lowest border border-outline-variant rounded-md shadow-sm overflow-hidden">
          <div className="px-gutter-lg py-gutter-md border-b border-outline-variant flex items-center justify-between gap-2">
            <h2 className="font-headline text-title-lg text-primary">Daily Attendance — {dateKey}</h2>
            <span className="font-mono text-mono-md text-on-surface-variant">IST (Asia/Kolkata)</span>
          </div>
          <div className="w-full overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-surface-variant border-b border-outline-variant">
                <tr>
                  <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Staff Member</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Role</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Branch &amp; Shift</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Check-In</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Attendance Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/60">
                {filteredRows.map((r) => (
                  <tr key={r.id} className="hover:bg-surface-container-low/50">
                    <td className="px-gutter-md py-3.5">
                      <p className="font-body text-body-md font-medium text-on-surface">{r.name}</p>
                      <p className="font-mono text-label-sm text-on-surface-variant">{r.id}</p>
                    </td>
                    <td className="px-gutter-md py-3.5 font-body text-body-md text-on-surface-variant">{r.role}</td>
                    <td className="px-gutter-md py-3.5">
                      <p className="font-body text-body-sm text-on-surface">{r.branch}</p>
                      <p className="font-mono text-label-sm text-on-surface-variant">{r.shift}</p>
                    </td>
                    <td className="px-gutter-md py-3.5 font-mono text-mono-md text-on-surface-variant">{r.inTime}</td>
                    <td className="px-gutter-md py-3.5">
                      <select
                        value={r.status}
                        onChange={(e) => changeStatus(r.id, e.target.value)}
                        className="rounded border border-outline-variant bg-surface-container-lowest px-2.5 py-1.5 font-label text-label-md text-on-surface"
                      >
                        <option value="Present">Present</option>
                        <option value="Half-Day">Half-Day</option>
                        <option value="Absent">Absent</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        <section className="bg-surface-container-lowest border border-outline-variant rounded-md shadow-sm overflow-hidden">
          <div className="px-gutter-lg py-gutter-md border-b border-outline-variant flex items-center justify-between gap-2">
            <h2 className="font-headline text-title-lg text-primary">Monthly Summary (24 Working Days)</h2>
            <span className="font-mono text-mono-md text-on-surface-variant">Payroll Ready</span>
          </div>
          <div className="w-full overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-surface-variant border-b border-outline-variant">
                <tr>
                  <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Staff Member</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Role</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase text-right">Present</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase text-right">Half Day</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase text-right">Leave / Absent</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase text-right">Payable Days</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/60">
                {filteredRows.map((r) => (
                  <tr key={r.id} className="hover:bg-surface-container-low/50">
                    <td className="px-gutter-md py-3.5 font-body text-body-md font-medium text-on-surface">{r.name}</td>
                    <td className="px-gutter-md py-3.5 font-body text-body-sm text-on-surface-variant">{r.role}</td>
                    <td className="px-gutter-md py-3.5 font-mono text-mono-md text-success text-right tabular-nums">{r.presentDays}</td>
                    <td className="px-gutter-md py-3.5 font-mono text-mono-md text-warning text-right tabular-nums">{r.halfDays}</td>
                    <td className="px-gutter-md py-3.5 font-mono text-mono-md text-error text-right tabular-nums">{r.absentDays}</td>
                    <td className="px-gutter-md py-3.5 font-mono text-mono-md font-semibold text-primary text-right tabular-nums">{r.payableDays}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </ErpShell>
  );
}
