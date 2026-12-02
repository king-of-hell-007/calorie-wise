import { LayoutDashboard, Camera, BarChart3, Award, User, Plus, ScanBarcode } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { ThemeToggle } from './ThemeToggle';

const navItems = [
  { path: '/dashboard', icon: LayoutDashboard, label: 'Overview' },
  { path: '/analyze', icon: Camera, label: 'Log Meal' },
  { path: '/progress', icon: BarChart3, label: 'Analytics' },
  { path: '/badges', icon: Award, label: 'Milestones' },
  { path: '/profile', icon: User, label: 'Profile' },
];

export const DesktopHeader = () => {
  const location = useLocation();
  const navigate = useNavigate();

  return (
    <header className="hidden md:flex items-center justify-between gap-4 px-6 lg:px-8 h-16 w-full max-w-full bg-card/95 backdrop-blur-md border-b border-border sticky top-0 z-40 overflow-hidden">
      <Link
        to="/"
        className="text-lg font-bold tracking-tight text-foreground whitespace-nowrap shrink-0"
      >
        CalorieWise
      </Link>

      <nav className="flex items-center gap-5 lg:gap-7 text-sm font-medium min-w-0">
        {navItems.map(({ path, label }) => {
          const isActive = location.pathname === path;
          return (
            <Link
              key={path}
              to={path}
              className={cn(
                'whitespace-nowrap shrink-0 py-5 transition-colors border-b-2 -mb-[1px]',
                isActive
                  ? 'text-foreground border-primary font-semibold'
                  : 'text-muted-foreground border-transparent hover:text-foreground'
              )}
            >
              {label}
            </Link>
          );
        })}
      </nav>

      <div className="flex items-center gap-2 shrink-0">
        <ThemeToggle />
        <button
          type="button"
          onClick={() => navigate('/analyze?mode=barcode')}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-foreground bg-secondary hover:bg-secondary/80 border border-border rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <ScanBarcode className="w-3.5 h-3.5 text-primary" />
          <span>Barcode</span>
        </button>
        <button
          type="button"
          onClick={() => navigate('/analyze?mode=scanner')}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-primary-foreground bg-primary hover:bg-primary/90 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Scan Plate</span>
        </button>
      </div>
    </header>
  );
};

interface MobileTopBarProps {
  title?: string;
  subtitle?: string;
  rightAction?: React.ReactNode;
}

export const MobileTopBar = ({ title = 'CalorieWise', subtitle, rightAction }: MobileTopBarProps) => {
  const navigate = useNavigate();

  return (
    <div className="md:hidden sticky top-0 z-30 w-full max-w-full overflow-hidden bg-card/95 backdrop-blur-md border-b border-border px-4 h-14 flex items-center justify-between gap-2">
      <div className="min-w-0 flex-1">
        <span className="text-base font-bold tracking-tight text-foreground block truncate">
          {title}
        </span>
        {subtitle && (
          <span className="text-[11px] text-muted-foreground block truncate">
            {subtitle}
          </span>
        )}
      </div>

      <div className="shrink-0 flex items-center gap-1.5">
        <ThemeToggle compact />
        {rightAction !== undefined ? (
          rightAction
        ) : (
          <>
            <button
              type="button"
              onClick={() => navigate('/analyze?mode=barcode')}
              className="inline-flex items-center gap-1 h-8 px-2.5 text-xs font-semibold bg-secondary text-foreground border border-border rounded-lg whitespace-nowrap"
              title="Scan Barcode"
            >
              <ScanBarcode className="w-3.5 h-3.5 text-primary" />
              <span>Barcode</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/analyze?mode=scanner')}
              className="inline-flex items-center gap-1 h-8 px-2.5 text-xs font-semibold bg-primary text-primary-foreground rounded-lg whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Log</span>
            </button>
          </>
        )}
      </div>
    </div>
  );
};

export const MobileNav = () => {
  const location = useLocation();

  return (
    <nav className="md:hidden fixed bottom-0 left-0 right-0 w-full max-w-full overflow-hidden bg-card/95 backdrop-blur-md border-t border-border z-40">
      <div className="grid grid-cols-5 items-center h-14 max-w-md mx-auto px-1">
        {navItems.map(({ path, icon: Icon, label }) => {
          const isActive = location.pathname === path;
          return (
            <Link
              key={path}
              to={path}
              className={cn(
                'flex flex-col items-center justify-center min-h-[44px] min-w-0 transition-colors touch-manipulation',
                isActive
                  ? 'text-primary'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <Icon className="w-5 h-5 shrink-0" />
              <span className="text-[10px] font-medium tracking-tight mt-0.5 truncate max-w-full px-0.5">
                {label}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
};
