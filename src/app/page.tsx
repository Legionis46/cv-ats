'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import {
  Candidate,
  CandidateStats,
  CandidateStatus,
  FilterParams,
  SortOption,
  SystemInfo,
} from '@/types';
import { VALID_STATUSES, safeReadJson } from '@/lib/utils';
import UploadZone from '@/components/UploadZone';
import CandidateCard from '@/components/CandidateCard';
import CandidateTable from '@/components/CandidateTable';
import KanbanBoard from '@/components/KanbanBoard';
import FilterBar from '@/components/FilterBar';
import CandidateModal from '@/components/CandidateModal';
import CreateCandidateModal from '@/components/CreateCandidateModal';
import {
  Users,
  Upload,
  LayoutGrid,
  List,
  Columns3,
  RefreshCw,
  Briefcase,
  TrendingUp,
  UserCheck,
  Search,
  ChevronLeft,
  ChevronRight,
  Download,
  UserPlus,
  SlidersHorizontal,
  X,
  Trash2,
  Eye,
  XCircle,
  Sparkles,
  Database,
  ArrowUpDown,
} from 'lucide-react';
import { toast } from 'sonner';

function useDebounce<T>(value: T, delay: number): T {
  const [deb, setDeb] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDeb(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return deb;
}

type ViewMode = 'grid' | 'list' | 'kanban';

const STORAGE_KEY = 'talentpool_ephemeral_cache';

const EMPTY_STATS: CandidateStats = {
  total: 0,
  new: 0,
  reviewed: 0,
  interview: 0,
  offer: 0,
  rejected: 0,
};

function buildQueryParams(filters: FilterParams): URLSearchParams {
  const p = new URLSearchParams();
  if (filters.search) p.set('search', filters.search);
  if (filters.university) p.set('university', filters.university);
  if (filters.department) p.set('department', filters.department);
  if (filters.location) p.set('location', filters.location);
  if (filters.skills?.length) p.set('skills', filters.skills.join(','));
  if (filters.min_experience !== undefined) p.set('min_experience', String(filters.min_experience));
  if (filters.max_experience !== undefined) p.set('max_experience', String(filters.max_experience));
  if (filters.min_rating !== undefined) p.set('min_rating', String(filters.min_rating));
  if (filters.status) p.set('status', filters.status);
  if (filters.sort) p.set('sort', filters.sort);
  return p;
}

function countActiveFilters(f: FilterParams): number {
  let count = 0;
  if (f.search?.trim()) count++;
  if (f.university?.trim()) count++;
  if (f.department?.trim()) count++;
  if (f.location?.trim()) count++;
  if (f.skills && f.skills.length > 0) count++;
  if (f.min_experience !== undefined) count++;
  if (f.max_experience !== undefined) count++;
  if (f.min_rating !== undefined) count++;
  if (f.status) count++;
  return count;
}

export default function DashboardPage() {
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [stats, setStats] = useState<CandidateStats>(EMPTY_STATS);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState<FilterParams>({ sort: 'newest' });
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [showUpload, setShowUpload] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const [systemInfo, setSystemInfo] = useState<SystemInfo | null>(null);

  // Bulk selection state
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [bulkWorking, setBulkWorking] = useState(false);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);

  const deletedIdsRef = useRef<Set<number>>(new Set());
  const debouncedFilters = useDebounce(filters, 300);

  // Fetch runtime environment status once
  useEffect(() => {
    fetch('/api/health')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.system) setSystemInfo(data.system as SystemInfo);
      })
      .catch(() => {
        // Non-critical
      });
  }, []);

  const fetchCandidates = useCallback(async () => {
    setLoading(true);
    try {
      const params = buildQueryParams(debouncedFilters);
      const res = await fetch(`/api/candidates?${params.toString()}`, {
        cache: 'no-store',
      });
      const data = await safeReadJson<{ candidates?: Candidate[]; stats?: CandidateStats }>(res);
      if (!res.ok) throw new Error(data.error || 'Adaylar yüklenemedi.');

      const serverList: Candidate[] = Array.isArray(data.candidates) ? data.candidates : [];

      if (systemInfo?.storage === 'serverless-ephemeral' && countActiveFilters(debouncedFilters) === 0) {
        // Merge only in ephemeral serverless mode without Turso, excluding deleted items
        let cached: Candidate[] = [];
        try {
          const raw = localStorage.getItem(STORAGE_KEY);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) cached = parsed;
          }
        } catch {
          // ignore
        }
        const map = new Map<number, Candidate>();
        cached.forEach((c) => {
          if (!deletedIdsRef.current.has(c.id)) map.set(c.id, c);
        });
        serverList.forEach((c) => {
          if (!deletedIdsRef.current.has(c.id)) map.set(c.id, c);
        });
        const merged = Array.from(map.values());
        setCandidates(merged);
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
        } catch {
          // ignore
        }
      } else {
        setCandidates(serverList);
      }

      if (data.stats) {
        setStats(data.stats);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Adaylar yüklenemedi.');
    } finally {
      setLoading(false);
    }
  }, [debouncedFilters, systemInfo?.storage]);

  useEffect(() => {
    fetchCandidates();
  }, [fetchCandidates]);

  // Clear stale selections when candidate list changes
  useEffect(() => {
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      const valid = new Set(candidates.map((c) => c.id));
      const next = new Set<number>();
      prev.forEach((id) => {
        if (valid.has(id)) next.add(id);
      });
      return next.size === prev.size ? prev : next;
    });
  }, [candidates]);

  const handleUploadSuccess = (newCandidates: Candidate[]) => {
    if (systemInfo?.storage === 'serverless-ephemeral' && newCandidates.length > 0) {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        const existing: Candidate[] = raw ? JSON.parse(raw) : [];
        const map = new Map<number, Candidate>();
        existing.forEach((c) => map.set(c.id, c));
        newCandidates.forEach((c) => map.set(c.id, c));
        localStorage.setItem(STORAGE_KEY, JSON.stringify(Array.from(map.values())));
      } catch {
        // ignore
      }
    }
    fetchCandidates();
  };

  const handleManualCreated = (newCandidate: Candidate) => {
    handleUploadSuccess([newCandidate]);
  };

  const handleCandidateUpdated = (updatedCandidate?: Candidate) => {
    if (updatedCandidate) {
      setCandidates((prev) =>
        prev.map((c) => (c.id === updatedCandidate.id ? updatedCandidate : c))
      );
    }
    fetchCandidates();
  };

  const handleCandidateDeleted = (deletedId: number) => {
    deletedIdsRef.current.add(deletedId);
    setSelectedId(null);
    setCandidates((prev) => prev.filter((c) => c.id !== deletedId));
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed: Candidate[] = JSON.parse(raw);
        localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify(parsed.filter((c) => c.id !== deletedId))
        );
      }
    } catch {
      // ignore
    }
    fetchCandidates();
  };

  const handleQuickStatusChange = async (id: number, status: CandidateStatus) => {
    const previous = candidates;
    setCandidates((prev) => prev.map((c) => (c.id === id ? { ...c, status } : c)));

    try {
      const res = await fetch(`/api/candidates/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      const data = await safeReadJson(res);
      if (!res.ok) throw new Error(data.error || 'Durum güncellenemedi.');
      toast.success(`Durum güncellendi: ${status}`);
      fetchCandidates();
    } catch (err) {
      setCandidates(previous);
      toast.error(err instanceof Error ? err.message : 'Durum güncellenemedi.');
    }
  };

  const toggleSelect = (id: number) => {
    setConfirmBulkDelete(false);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    setConfirmBulkDelete(false);
    if (candidates.length > 0 && candidates.every((c) => selectedIds.has(c.id))) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(candidates.map((c) => c.id)));
    }
  };

  const handleBulkStatus = async (status: CandidateStatus) => {
    if (selectedIds.size === 0) return;
    setBulkWorking(true);
    try {
      const res = await fetch('/api/candidates', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_status',
          ids: Array.from(selectedIds),
          status,
        }),
      });
      const data = await safeReadJson<{ updatedCount?: number }>(res);
      if (!res.ok) throw new Error(data.error || 'Toplu güncelleme başarısız.');
      toast.success(`${data.updatedCount ?? selectedIds.size} adayın durumu "${status}" yapıldı.`);
      setSelectedIds(new Set());
      fetchCandidates();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Toplu işlem başarısız.');
    } finally {
      setBulkWorking(false);
    }
  };

  const handleBulkDelete = async () => {
    if (selectedIds.size === 0) return;
    setBulkWorking(true);
    const ids = Array.from(selectedIds);
    try {
      const res = await fetch('/api/candidates', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete', ids }),
      });
      const data = await safeReadJson<{ deletedCount?: number }>(res);
      if (!res.ok) throw new Error(data.error || 'Toplu silme başarısız.');
      ids.forEach((id) => deletedIdsRef.current.add(id));
      toast.success(`${data.deletedCount ?? ids.length} aday silindi.`);
      setSelectedIds(new Set());
      setConfirmBulkDelete(false);
      fetchCandidates();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Toplu silme başarısız.');
    } finally {
      setBulkWorking(false);
    }
  };

  const handleExportCSV = () => {
    const params = buildQueryParams(debouncedFilters);
    window.open(`/api/candidates/export?${params.toString()}`, '_blank');
  };

  const activeFilterCount = countActiveFilters(filters);

  const statCards: Array<{
    label: string;
    value: number;
    status?: CandidateStatus;
    Icon: typeof Users;
    cls: string;
  }> = [
    {
      label: 'Toplam Aday',
      value: stats.total,
      status: undefined,
      Icon: Users,
      cls: 'text-blue-600 bg-blue-50',
    },
    {
      label: 'Yeni',
      value: stats.new,
      status: 'Yeni',
      Icon: TrendingUp,
      cls: 'text-sky-600 bg-sky-50',
    },
    {
      label: 'İncelendi',
      value: stats.reviewed,
      status: 'İncelendi',
      Icon: Eye,
      cls: 'text-slate-600 bg-slate-100',
    },
    {
      label: 'Görüşme',
      value: stats.interview,
      status: 'Görüşme Planlandı',
      Icon: UserCheck,
      cls: 'text-amber-600 bg-amber-50',
    },
    {
      label: 'Teklif',
      value: stats.offer,
      status: 'Teklif Yapıldı',
      Icon: Briefcase,
      cls: 'text-emerald-600 bg-emerald-50',
    },
    {
      label: 'Reddedildi',
      value: stats.rejected,
      status: 'Reddedildi',
      Icon: XCircle,
      cls: 'text-rose-600 bg-rose-50',
    },
  ];

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Navbar */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30 shadow-sm">
        <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 bg-gradient-to-br from-blue-600 to-blue-700 rounded-xl flex items-center justify-center shadow-sm flex-shrink-0">
              <Briefcase className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <h1 className="font-bold text-slate-900 leading-none text-base sm:text-lg truncate">
                TalentPool
              </h1>
              <p className="text-xs text-slate-400 truncate">CV Havuzu &amp; ATS</p>
            </div>
            {systemInfo && (
              <div className="hidden xl:flex items-center gap-1.5 ml-3 pl-3 border-l border-slate-200">
                <span
                  title={
                    systemInfo.ai === 'gemini'
                      ? `Gemini AI aktif (${systemInfo.geminiModel})`
                      : 'GEMINI_API_KEY tanımlı değil — yerel regex ayrıştırıcı aktif'
                  }
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border ${
                    systemInfo.ai === 'gemini'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-slate-50 text-slate-600 border-slate-200'
                  }`}
                >
                  <Sparkles className="w-3 h-3" />
                  {systemInfo.ai === 'gemini' ? 'Gemini AI' : 'Regex Analiz'}
                </span>
                <span
                  title={
                    systemInfo.storage === 'turso'
                      ? 'Turso Cloud SQLite bağlı'
                      : systemInfo.storage === 'serverless-ephemeral'
                        ? 'Geçici serverless depolama — kalıcılık için TURSO_DATABASE_URL önerilir'
                        : 'Yerel JSON veritabanı aktif'
                  }
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border ${
                    systemInfo.storage === 'turso'
                      ? 'bg-blue-50 text-blue-700 border-blue-200'
                      : systemInfo.storage === 'serverless-ephemeral'
                        ? 'bg-amber-50 text-amber-700 border-amber-200'
                        : 'bg-slate-50 text-slate-600 border-slate-200'
                  }`}
                >
                  <Database className="w-3 h-3" />
                  {systemInfo.storage === 'turso'
                    ? 'Turso Cloud'
                    : systemInfo.storage === 'serverless-ephemeral'
                      ? 'Geçici Depolama'
                      : 'Yerel DB'}
                </span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5 flex-shrink-0">
            {/* Mobile Filter Button */}
            <button
              type="button"
              onClick={() => setMobileFilterOpen(true)}
              aria-label="Filtreleri aç"
              className="lg:hidden relative p-2 text-slate-600 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors"
            >
              <SlidersHorizontal className="w-4 h-4" />
              {activeFilterCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-blue-600 text-white text-[10px] font-bold flex items-center justify-center">
                  {activeFilterCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={fetchCandidates}
              title="Yenile"
              aria-label="Aday listesini yenile"
              className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>

            {/* View Switcher */}
            <div className="hidden sm:flex items-center border border-slate-200 rounded-lg overflow-hidden">
              <button
                type="button"
                title="Kart Görünümü"
                aria-label="Kart görünümü"
                onClick={() => setViewMode('grid')}
                className={`p-2 transition-colors ${
                  viewMode === 'grid'
                    ? 'bg-blue-50 text-blue-600'
                    : 'text-slate-400 hover:bg-slate-50'
                }`}
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
              <button
                type="button"
                title="Tablo Görünümü"
                aria-label="Tablo görünümü"
                onClick={() => setViewMode('list')}
                className={`p-2 transition-colors ${
                  viewMode === 'list'
                    ? 'bg-blue-50 text-blue-600'
                    : 'text-slate-400 hover:bg-slate-50'
                }`}
              >
                <List className="w-4 h-4" />
              </button>
              <button
                type="button"
                title="Kanban Süreç Panosu"
                aria-label="Kanban süreç panosu"
                onClick={() => setViewMode('kanban')}
                className={`p-2 transition-colors ${
                  viewMode === 'kanban'
                    ? 'bg-blue-50 text-blue-600'
                    : 'text-slate-400 hover:bg-slate-50'
                }`}
              >
                <Columns3 className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={handleExportCSV}
              disabled={candidates.length === 0}
              title="Filtrelenmiş adayları CSV olarak dışa aktar"
              className="hidden md:inline-flex items-center gap-1.5 btn-secondary text-sm py-2 px-3 disabled:opacity-40"
            >
              <Download className="w-4 h-4" />
              CSV
            </button>

            <button
              type="button"
              aria-label="Manuel aday ekle"
              title="Manuel Aday Ekle"
              onClick={() => setShowCreateModal(true)}
              className="btn-secondary flex items-center gap-1.5 text-sm py-2 px-3"
            >
              <UserPlus className="w-4 h-4" />
              <span className="hidden md:inline">Manuel Ekle</span>
            </button>

            <button
              type="button"
              aria-label="CV yükle"
              title="CV Yükle"
              onClick={() => setShowUpload(!showUpload)}
              className={`btn-primary flex items-center gap-2 text-sm py-2 px-3.5 ${
                showUpload ? 'bg-blue-700' : ''
              }`}
            >
              <Upload className="w-4 h-4" />
              <span className="hidden sm:inline">CV Yükle</span>
            </button>
          </div>
        </div>
      </header>

      {/* Upload panel */}
      {showUpload && (
        <div className="bg-white border-b border-slate-200 shadow-sm">
          <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 py-6">
            <div className="max-w-2xl mx-auto">
              <UploadZone
                onUploadSuccess={handleUploadSuccess}
                onClose={() => setShowUpload(false)}
              />
            </div>
          </div>
        </div>
      )}

      {/* Mobile Filter Drawer */}
      {mobileFilterOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm"
            onClick={() => setMobileFilterOpen(false)}
          />
          <div className="relative w-80 max-w-[85vw] bg-white h-full shadow-2xl p-5 overflow-y-auto flex flex-col">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-slate-100">
              <span className="font-semibold text-slate-800">Filtreleme</span>
              <button
                type="button"
                onClick={() => setMobileFilterOpen(false)}
                aria-label="Filtre panelini kapat"
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <FilterBar filters={filters} onChange={setFilters} />
          </div>
        </div>
      )}

      <div className="flex-1 max-w-screen-2xl mx-auto w-full px-4 sm:px-6 py-6 flex gap-6">
        {/* Desktop Sidebar */}
        <div className="hidden lg:block relative flex-shrink-0">
          <button
            type="button"
            onClick={() => setSidebarOpen(!sidebarOpen)}
            aria-label={sidebarOpen ? 'Filtre panelini daralt' : 'Filtre panelini aç'}
            className="absolute -right-3.5 top-4 z-20 w-7 h-7 bg-white border border-slate-200 rounded-full flex items-center justify-center shadow-sm hover:bg-slate-50 transition-colors"
          >
            {sidebarOpen ? (
              <ChevronLeft className="w-3.5 h-3.5 text-slate-500" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
            )}
          </button>
          <aside
            className={`transition-all duration-300 overflow-hidden ${
              sidebarOpen ? 'w-64' : 'w-0'
            }`}
          >
            {sidebarOpen && (
              <div className="card p-4 w-64 sticky top-20 max-h-[calc(100vh-6rem)] overflow-y-auto">
                <FilterBar filters={filters} onChange={setFilters} />
              </div>
            )}
          </aside>
        </div>

        {/* Main */}
        <main className="flex-1 min-w-0">
          {/* Clickable Pipeline Stats */}
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3 mb-6">
            {statCards.map(({ label, value, status, Icon, cls }) => {
              const isActive =
                status === undefined ? !filters.status : filters.status === status;
              return (
                <button
                  key={label}
                  type="button"
                  onClick={() =>
                    setFilters((prev) => ({
                      ...prev,
                      status:
                        status === undefined
                          ? undefined
                          : prev.status === status
                            ? undefined
                            : status,
                    }))
                  }
                  className={`card p-3.5 flex items-center gap-3 text-left transition-all hover:shadow-md ${
                    isActive
                      ? 'border-blue-500 ring-2 ring-blue-100'
                      : 'hover:border-slate-300'
                  }`}
                >
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${cls}`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xl font-bold text-slate-900 leading-tight">{value}</p>
                    <p className="text-xs text-slate-500 truncate">{label}</p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Toolbar: Count, Sort, Mobile View Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-3">
              <p className="text-sm text-slate-600 font-medium">
                {loading && candidates.length === 0
                  ? 'Yükleniyor...'
                  : `${candidates.length} aday gösteriliyor`}
                {stats.total > 0 && candidates.length !== stats.total && (
                  <span className="text-slate-400 font-normal"> / {stats.total} toplam</span>
                )}
              </p>
              {activeFilterCount > 0 && (
                <button
                  type="button"
                  onClick={() => setFilters({ sort: filters.sort })}
                  className="text-xs text-red-600 hover:text-red-700 bg-red-50 px-2 py-0.5 rounded-full font-medium inline-flex items-center gap-1"
                >
                  <X className="w-3 h-3" />
                  Filtreleri Sıfırla ({activeFilterCount})
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              {/* Mobile view switcher */}
              <div className="flex sm:hidden items-center border border-slate-200 rounded-lg overflow-hidden bg-white">
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  aria-label="Kart görünümü"
                  className={`p-1.5 ${viewMode === 'grid' ? 'bg-blue-50 text-blue-600' : 'text-slate-400'}`}
                >
                  <LayoutGrid className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  aria-label="Tablo görünümü"
                  className={`p-1.5 ${viewMode === 'list' ? 'bg-blue-50 text-blue-600' : 'text-slate-400'}`}
                >
                  <List className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('kanban')}
                  aria-label="Kanban görünümü"
                  className={`p-1.5 ${viewMode === 'kanban' ? 'bg-blue-50 text-blue-600' : 'text-slate-400'}`}
                >
                  <Columns3 className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 hidden sm:block" />
                <select
                  aria-label="Sıralama"
                  value={filters.sort || 'newest'}
                  onChange={(e) =>
                    setFilters((prev) => ({ ...prev, sort: e.target.value as SortOption }))
                  }
                  className="border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs sm:text-sm bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="newest">En Yeni</option>
                  <option value="oldest">En Eski</option>
                  <option value="experience_desc">Deneyim (Çoktan Aza)</option>
                  <option value="experience_asc">Deneyim (Azdan Çoğa)</option>
                  <option value="rating_desc">Puan (Yüksekten Düşüğe)</option>
                  <option value="name_asc">İsim (A-Z)</option>
                </select>
              </div>
            </div>
          </div>

          {/* Bulk Action Bar */}
          {selectedIds.size > 0 && viewMode !== 'kanban' && (
            <div className="mb-4 bg-blue-600 text-white rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-sm">
              <div className="flex items-center gap-3 text-sm font-medium">
                <span>{selectedIds.size} aday seçildi</span>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedIds(new Set());
                    setConfirmBulkDelete(false);
                  }}
                  className="text-xs text-blue-100 hover:text-white underline"
                >
                  Seçimi temizle
                </button>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <select
                  aria-label="Toplu durum değiştir"
                  disabled={bulkWorking}
                  defaultValue=""
                  onChange={(e) => {
                    if (e.target.value) {
                      handleBulkStatus(e.target.value as CandidateStatus);
                      e.target.value = '';
                    }
                  }}
                  className="bg-white text-slate-800 text-xs font-medium px-3 py-1.5 rounded-lg focus:outline-none"
                >
                  <option value="" disabled>
                    Durum Değiştir...
                  </option>
                  {VALID_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>

                {confirmBulkDelete ? (
                  <div className="flex items-center gap-1.5 bg-red-700 px-2.5 py-1 rounded-lg">
                    <span className="text-xs">Silinsin mi?</span>
                    <button
                      type="button"
                      disabled={bulkWorking}
                      onClick={handleBulkDelete}
                      className="text-xs font-bold bg-white text-red-700 px-2 py-0.5 rounded"
                    >
                      Evet
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmBulkDelete(false)}
                      className="text-xs text-red-100 hover:text-white px-1"
                    >
                      İptal
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={bulkWorking}
                    onClick={() => setConfirmBulkDelete(true)}
                    className="inline-flex items-center gap-1.5 bg-red-500 hover:bg-red-600 text-white text-xs font-medium px-3 py-1.5 rounded-lg transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Seçilenleri Sil
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Content: Loading / Empty / Grid / Table / Kanban */}
          {loading && candidates.length === 0 ? (
            <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 xl:grid-cols-3">
              {[...Array(6)].map((_, i) => (
                <div key={i} className="card p-5 animate-pulse">
                  <div className="flex gap-3 mb-4">
                    <div className="w-11 h-11 rounded-xl bg-slate-200" />
                    <div className="flex-1 space-y-2">
                      <div className="h-4 bg-slate-200 rounded w-3/4" />
                      <div className="h-3 bg-slate-200 rounded w-1/2" />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <div className="h-3 bg-slate-200 rounded" />
                    <div className="h-3 bg-slate-200 rounded w-4/5" />
                  </div>
                </div>
              ))}
            </div>
          ) : candidates.length === 0 && viewMode !== 'kanban' ? (
            <div className="card text-center py-16 px-4">
              <div className="w-16 h-16 bg-slate-100 rounded-2xl flex items-center justify-center mx-auto mb-4">
                <Search className="w-8 h-8 text-slate-300" />
              </div>
              <h3 className="font-semibold text-slate-700 mb-1">
                {activeFilterCount > 0
                  ? 'Filtrelere uygun aday bulunamadı'
                  : 'Henüz aday bulunmuyor'}
              </h3>
              <p className="text-sm text-slate-400 mb-6">
                {activeFilterCount > 0
                  ? 'Arama veya filtre kriterlerini gevşetmeyi deneyin.'
                  : 'CV yükleyerek veya manuel aday ekleyerek havuzunuzu oluşturun.'}
              </p>
              <div className="flex items-center justify-center gap-3 flex-wrap">
                {activeFilterCount > 0 ? (
                  <button
                    type="button"
                    onClick={() => setFilters({ sort: filters.sort })}
                    className="btn-secondary text-sm"
                  >
                    Filtreleri Temizle
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => setShowUpload(true)}
                      className="btn-primary inline-flex items-center gap-2 text-sm"
                    >
                      <Upload className="w-4 h-4" />
                      İlk CV&apos;yi Yükle
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowCreateModal(true)}
                      className="btn-secondary inline-flex items-center gap-2 text-sm"
                    >
                      <UserPlus className="w-4 h-4" />
                      Manuel Aday Ekle
                    </button>
                  </>
                )}
              </div>
            </div>
          ) : viewMode === 'kanban' ? (
            <KanbanBoard
              candidates={candidates}
              onSelectCandidate={(id) => setSelectedId(id)}
              onMoveStatus={handleQuickStatusChange}
            />
          ) : viewMode === 'list' ? (
            <CandidateTable
              candidates={candidates}
              selectedIds={selectedIds}
              onToggleSelect={toggleSelect}
              onToggleSelectAll={toggleSelectAll}
              onSelectCandidate={(id) => setSelectedId(id)}
              onQuickStatusChange={handleQuickStatusChange}
            />
          ) : (
            <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 xl:grid-cols-3">
              {candidates.map((c) => (
                <CandidateCard
                  key={c.id}
                  candidate={c}
                  selected={selectedIds.has(c.id)}
                  onToggleSelect={toggleSelect}
                  onClick={() => setSelectedId(c.id)}
                />
              ))}
            </div>
          )}
        </main>
      </div>

      {/* Candidate Detail / Edit Modal */}
      {selectedId !== null && (
        <CandidateModal
          candidateId={selectedId}
          initialCandidate={candidates.find((c) => c.id === selectedId) || null}
          onClose={() => setSelectedId(null)}
          onUpdate={handleCandidateUpdated}
          onDelete={handleCandidateDeleted}
        />
      )}

      {/* Manual Create Candidate Modal */}
      {showCreateModal && (
        <CreateCandidateModal
          onClose={() => setShowCreateModal(false)}
          onCreated={handleManualCreated}
        />
      )}
    </div>
  );
}
