import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../core/context/AuthContext';
import { formatHeaderDateTime, DEFAULT_TIMEZONE } from '../../core/utils/dateUtils';

export const HeaderLiveClock: React.FC = () => {
  const { user } = useAuth();
  const { t, i18n } = useTranslation();
  const [now, setNow] = useState<Date>(() => new Date());

  const activeTimezone = (user?.activeTenant?.settings as any)?.timezone || DEFAULT_TIMEZONE;

  useEffect(() => {
    const interval = setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  const { dateText, timeText } = formatHeaderDateTime(now, {
    locale: i18n.language,
    timeZone: activeTimezone,
  });

  return (
    <div
      className="hidden sm:inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-stage-slate-bg border border-hairline-border shrink-0 select-none"
      title={t('header.timezoneTooltip', { timezone: activeTimezone })}
      aria-label={`${dateText} ${timeText}`}
    >
      <span className="w-2 h-2 rounded-full bg-success shrink-0" />
      <span className="font-mono text-mono-md text-light-on-surface-variant tabular-nums">
        {dateText}
      </span>
      <span className="text-light-on-surface-variant/60 font-mono text-mono-md">•</span>
      <span className="font-mono text-mono-md font-semibold text-light-on-surface tabular-nums">
        {timeText}
      </span>
    </div>
  );
};
