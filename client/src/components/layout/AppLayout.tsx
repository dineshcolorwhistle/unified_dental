import React, { useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { AppHeader } from './AppHeader';
import { Sidebar } from './Sidebar';
import { useModule } from '../../core/context/ModuleContext';

export const AppLayout: React.FC = () => {
  const { activeModuleMode } = useModule();
  const location = useLocation();
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [isDesktopCollapsed, setIsDesktopCollapsed] = useState<boolean>(() => {
    return typeof window !== 'undefined'
      ? localStorage.getItem('ud_sidebar_collapsed') === 'true'
      : false;
  });

  const handleCloseMobile = React.useCallback(() => {
    setMobileSidebarOpen(false);
  }, []);

  React.useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth > 1024) {
        setMobileSidebarOpen(false);
      }
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const handleToggleSidebar = React.useCallback(() => {
    if (typeof window !== 'undefined' && window.innerWidth <= 1024) {
      setMobileSidebarOpen((prev) => !prev);
    } else {
      setIsDesktopCollapsed((prev) => {
        const next = !prev;
        localStorage.setItem('ud_sidebar_collapsed', String(next));
        return next;
      });
    }
  }, []);

  const handleToggleCollapse = React.useCallback(() => {
    setIsDesktopCollapsed((prev) => {
      const next = !prev;
      localStorage.setItem('ud_sidebar_collapsed', String(next));
      return next;
    });
  }, []);

  const isFinanceRoute = location.pathname.startsWith('/finance');

  return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden w-full max-w-full flex flex-col lg:flex-row bg-light-background text-light-on-surface font-body antialiased transition-colors duration-state-change">
      <div className="lg:py-3 lg:pl-3 lg:h-full shrink-0">
        <Sidebar
          activeModuleMode={activeModuleMode}
          isMobileOpen={mobileSidebarOpen}
          onCloseMobile={handleCloseMobile}
          isCollapsedProp={isDesktopCollapsed}
          onToggleCollapseProp={handleToggleCollapse}
        />
      </div>

      {/* Right section after sidebar: generous balanced L/R body padding while keeping vertical scrollbar crisp on far right edge */}
      <div className="flex-1 flex flex-col gap-3 sm:gap-4 min-w-0 px-3 sm:px-5 lg:px-6 xl:px-7 py-3 lg:h-full lg:overflow-y-auto bento-page-scroll">
        <AppHeader
          onToggleSidebar={handleToggleSidebar}
          onToggleMobileSidebar={handleToggleSidebar}
          isSidebarCollapsed={isDesktopCollapsed}
        />

        <main
          className={
            isFinanceRoute
              ? 'page-container w-full min-w-0'
              : 'w-full min-w-0 pb-6'
          }
        >
          <Outlet />
        </main>
      </div>
    </div>
  );
};
