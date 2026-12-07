import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { SearchableSelect } from '../common/SearchableSelect';
import { MultiSearchableSelect, MultiSelectOption } from '../common/MultiSearchableSelect';
import api from '../../services/api';
import { useToast } from '../../core/context/ToastContext';
import { useNotifications } from '../../core/context/NotificationContext';
import { getTodayDateString } from '../../core/utils/dateUtils';
import type { ReminderItem } from '../../services/reminderService';
import { AppIcon, ModalShell, AlertBanner } from '../ui';

export type { ReminderItem };

interface CreateReminderModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  reminderToEdit?: ReminderItem | null;
  moduleKey?: string;
}

export const CreateReminderModal: React.FC<CreateReminderModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  reminderToEdit,
  moduleKey,
}) => {
  const { t } = useTranslation();
  const toast = useToast();
  const { triggerReminderSync } = useNotifications();

  const isEditing = Boolean(reminderToEdit);

  // Form states
  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState<'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT'>('MEDIUM');
  const [category, setCategory] = useState('');
  const [assignedValues, setAssignedValues] = useState<string[]>([]);
  const [recurrence, setRecurrence] = useState<'ONE_TIME' | 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY'>(
    'ONE_TIME',
  );
  const [startDate, setStartDate] = useState('');
  const [reminderTime, setReminderTime] = useState('09:00');
  const [description, setDescription] = useState('');

  // Recurrence box states
  const [repeatEvery, setRepeatEvery] = useState(1);
  const [repeatOnDays, setRepeatOnDays] = useState<number[]>([4]);
  const [monthlyType, setMonthlyType] = useState<'ON_DAY' | 'ON_THE'>('ON_DAY');
  const [monthlyDay, setMonthlyDay] = useState(24);
  const [monthlyRank, setMonthlyRank] = useState<'FIRST' | 'SECOND' | 'THIRD' | 'FOURTH' | 'LAST'>('LAST');
  const [monthlyWeekday, setMonthlyWeekday] = useState('MONDAY');

  // End conditions
  const [endType, setEndType] = useState<'ON_DATE' | 'AFTER_OCCURRENCES' | 'NEVER'>('ON_DATE');
  const [endDate, setEndDate] = useState('');
  const [endOccurrences, setEndOccurrences] = useState(10);

  // Candidate assignees
  const [assigneeOptions, setAssigneeOptions] = useState<MultiSelectOption[]>([]);
  const [loadingAssignees, setLoadingAssignees] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const toDateString = (d: Date) => {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };

  useEffect(() => {
    if (!isOpen) return;

    const fetchAssignees = async () => {
      setLoadingAssignees(true);
      try {
        const targetMod = reminderToEdit?.moduleKey || moduleKey || 'LAB';
        const res = await api.get('/reminders/assignees', {
          params: { moduleKey: targetMod },
        });
        const options: MultiSelectOption[] = (res.data || []).map((c: any) => ({
          value: c.id,
          label: c.label,
          sublabel: c.email || undefined,
          profession: c.profession,
        }));
        setAssigneeOptions(options);
      } catch {
        toast.error(
          t('reminders.notifications.loadAssigneesFailed', 'Failed to load assignee candidates.'),
        );
      } finally {
        setLoadingAssignees(false);
      }
    };

    fetchAssignees();
  }, [isOpen, reminderToEdit?.moduleKey, moduleKey]);

  useEffect(() => {
    if (!isOpen) return;

    if (reminderToEdit) {
      setTitle(reminderToEdit.title);
      setPriority(reminderToEdit.priority || 'MEDIUM');
      setCategory(reminderToEdit.category || '');
      setRecurrence(reminderToEdit.recurrence || 'ONE_TIME');
      setReminderTime(reminderToEdit.reminderTime || '09:00');
      setDescription(reminderToEdit.description || '');

      const sDate = reminderToEdit.startDate
        ? reminderToEdit.startDate.substring(0, 10)
        : toDateString(new Date());
      setStartDate(sDate);

      const selectedIds = (reminderToEdit.assignees || []).map((a) =>
        a.userId ? `u:${a.userId}` : a.doctorId ? `d:${a.doctorId}` : a.id,
      );
      setAssignedValues(selectedIds);

      const cfg = reminderToEdit.recurrenceConfig || {};
      setRepeatEvery(cfg.repeatEvery || 1);
      setRepeatOnDays(
        cfg.repeatOnDays && cfg.repeatOnDays.length > 0
          ? cfg.repeatOnDays
          : [new Date().getDay()],
      );
      setMonthlyType(cfg.monthlyType || 'ON_DAY');
      setMonthlyDay(cfg.monthlyDay || new Date().getDate());
      setMonthlyRank(cfg.monthlyRank || 'LAST');
      setMonthlyWeekday(cfg.monthlyWeekday || 'MONDAY');

      setEndType(reminderToEdit.endType || 'ON_DATE');
      setEndDate(reminderToEdit.endDate ? reminderToEdit.endDate.substring(0, 10) : '');
      setEndOccurrences(reminderToEdit.endOccurrences || 10);
    } else {
      const today = new Date();
      setTitle('');
      setPriority('MEDIUM');
      setCategory('');
      setAssignedValues([]);
      setRecurrence('ONE_TIME');
      setStartDate(getTodayDateString());
      setReminderTime('09:00');
      setDescription('');

      setRepeatEvery(1);
      setRepeatOnDays([today.getDay()]);
      setMonthlyType('ON_DAY');
      setMonthlyDay(today.getDate());
      setMonthlyRank('LAST');
      setMonthlyWeekday('MONDAY');

      setEndType('ON_DATE');
      setEndDate('');
      setEndOccurrences(10);
    }
  }, [isOpen, reminderToEdit]);

  if (!isOpen) return null;

  const priorityOptions = [
    { value: 'LOW', label: t('reminders.priorities.low', 'Low') },
    { value: 'MEDIUM', label: t('reminders.priorities.medium', 'Medium') },
    { value: 'HIGH', label: t('reminders.priorities.high', 'High') },
    { value: 'URGENT', label: t('reminders.priorities.urgent', 'Urgent') },
  ];

  const recurrenceOptions = [
    { value: 'ONE_TIME', label: t('reminders.oneTime', 'One time') },
    { value: 'DAILY', label: t('reminders.daily', 'Daily') },
    { value: 'WEEKLY', label: t('reminders.weekly', 'Weekly') },
    { value: 'MONTHLY', label: t('reminders.monthly', 'Monthly') },
    { value: 'YEARLY', label: t('reminders.yearly', 'Yearly') },
  ];

  const monthlyRankOptions = [
    { value: 'FIRST', label: t('reminders.first', 'First') },
    { value: 'SECOND', label: t('reminders.second', 'Second') },
    { value: 'THIRD', label: t('reminders.third', 'Third') },
    { value: 'FOURTH', label: t('reminders.fourth', 'Fourth') },
    { value: 'LAST', label: t('reminders.last', 'Last') },
  ];

  const monthlyWeekdayOptions = [
    { value: 'MONDAY', label: t('reminders.monday', 'Monday') },
    { value: 'TUESDAY', label: t('reminders.tuesday', 'Tuesday') },
    { value: 'WEDNESDAY', label: t('reminders.wednesday', 'Wednesday') },
    { value: 'THURSDAY', label: t('reminders.thursday', 'Thursday') },
    { value: 'FRIDAY', label: t('reminders.friday', 'Friday') },
    { value: 'SATURDAY', label: t('reminders.saturday', 'Saturday') },
    { value: 'SUNDAY', label: t('reminders.sunday', 'Sunday') },
  ];

  const daysOfWeek = [
    { day: 0, label: t('reminders.daysOfWeekShort.sun', 'Sun') },
    { day: 1, label: t('reminders.daysOfWeekShort.mon', 'Mon') },
    { day: 2, label: t('reminders.daysOfWeekShort.tue', 'Tue') },
    { day: 3, label: t('reminders.daysOfWeekShort.wed', 'Wed') },
    { day: 4, label: t('reminders.daysOfWeekShort.thu', 'Thu') },
    { day: 5, label: t('reminders.daysOfWeekShort.fri', 'Fri') },
    { day: 6, label: t('reminders.daysOfWeekShort.sat', 'Sat') },
  ];

  const toggleDayOfWeek = (dayNumber: number) => {
    if (repeatOnDays.includes(dayNumber)) {
      if (repeatOnDays.length === 1) return;
      setRepeatOnDays(repeatOnDays.filter((d) => d !== dayNumber));
    } else {
      setRepeatOnDays([...repeatOnDays, dayNumber].sort((a, b) => a - b));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!title.trim()) {
      toast.error(t('reminders.notifications.validationTitle', 'Reminder title is required.'));
      return;
    }

    if (assignedValues.length === 0) {
      toast.error(
        t('reminders.notifications.validationAssignees', 'Please select at least one assignee.'),
      );
      return;
    }

    if (!startDate) {
      toast.error(
        t('reminders.notifications.validationDate', 'Please specify a valid start date.'),
      );
      return;
    }

    if (recurrence !== 'ONE_TIME' && endType === 'ON_DATE') {
      if (!endDate) {
        toast.error(
          t(
            'reminders.notifications.validationEndDate',
            'Please specify an end date for the recurring reminder.',
          ),
        );
        return;
      }
      if (endDate < startDate) {
        toast.error(
          t(
            'reminders.notifications.validationEndDateOrder',
            'End date must be on or after the start date.',
          ),
        );
        return;
      }
    }

    setSubmitting(true);
    try {
      const payload: any = {
        title: title.trim(),
        priority,
        category: category.trim() || undefined,
        assigneeIds: assignedValues,
        recurrence,
        startDate,
        reminderTime,
        description: description.trim() || undefined,
        moduleKey: reminderToEdit?.moduleKey || moduleKey || 'LAB',
      };

      if (recurrence !== 'ONE_TIME') {
        payload.endType = endType;
        if (endType === 'ON_DATE') {
          payload.endDate = endDate || undefined;
        } else if (endType === 'AFTER_OCCURRENCES') {
          payload.endOccurrences = Number(endOccurrences) || 10;
        }

        payload.recurrenceConfig = {
          repeatEvery: Number(repeatEvery) || 1,
        };

        if (recurrence === 'WEEKLY') {
          payload.recurrenceConfig.repeatOnDays = repeatOnDays;
        } else if (recurrence === 'MONTHLY') {
          payload.recurrenceConfig.monthlyType = monthlyType;
          if (monthlyType === 'ON_DAY') {
            payload.recurrenceConfig.monthlyDay = Number(monthlyDay) || 1;
          } else {
            payload.recurrenceConfig.monthlyRank = monthlyRank;
            payload.recurrenceConfig.monthlyWeekday = monthlyWeekday;
          }
        }
      }

      if (isEditing && reminderToEdit) {
        await api.patch(`/reminders/${reminderToEdit.id}`, payload);
        toast.success(
          t('reminders.notifications.updateSuccess', 'Reminder updated successfully.'),
        );
      } else {
        await api.post('/reminders', payload);
        toast.success(
          t('reminders.notifications.createSuccess', 'Reminder created successfully.'),
        );
      }

      triggerReminderSync();
      onSuccess();
      onClose();
    } catch (err: any) {
      const msg =
        err.response?.data?.message || t('reminders.notifications.actionFailed', 'Operation failed.');
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={() => !submitting && onClose()}
      title={
        isEditing
          ? t('reminders.editReminderTitle', 'Edit Reminder')
          : t('reminders.createReminderTitle', 'Create Reminder')
      }
      icon={<AppIcon name="notifications_active" size="md" />}
      iconVariant="blue"
      size="lg"
      zIndex={1050}
      disableClose={submitting}
      footer={
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 w-full">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="ui-btn-secondary w-full sm:w-auto justify-center min-h-[42px]"
          >
            {t('reminders.actions.cancel', 'Cancel')}
          </button>
          <button
            type="submit"
            form="create-reminder-form"
            disabled={submitting}
            className="ui-btn-primary w-full sm:w-auto justify-center min-h-[42px]"
          >
            {submitting
              ? t('common.saving', 'Saving...')
              : isEditing
                ? t('reminders.actions.save', 'Save Changes')
                : t('reminders.actions.create', 'Create')}
          </button>
        </div>
      }
    >
      <form id="create-reminder-form" onSubmit={handleSubmit} className="flex flex-col gap-4">
        {/* Row 1: Title & Priority */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="font-label text-label-md font-semibold text-light-on-surface">
              {t('reminders.title', 'Title')} <span className="text-light-error">*</span>
            </label>
            <input
              type="text"
              className="ui-input min-h-[42px]"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t('reminders.titlePlaceholder', 'Enter reminder title')}
              required
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="font-label text-label-md font-semibold text-light-on-surface">
              {t('reminders.priority', 'Priority')}
            </label>
            <SearchableSelect
              options={priorityOptions}
              value={priority}
              onChange={(val) => setPriority(val as any)}
            />
          </div>
        </div>

        {/* Row 2: Category */}
        <div className="flex flex-col gap-1.5">
          <label className="font-label text-label-md font-semibold text-light-on-surface">
            {t('reminders.category', 'Category')}
          </label>
          <input
            type="text"
            className="ui-input min-h-[42px]"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            placeholder={t('reminders.categoryPlaceholder', 'e.g. Cleaning, Inventory, Follow-up')}
          />
        </div>

        {/* Row 3: Assigned To & Recurrence */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="font-label text-label-md font-semibold text-light-on-surface">
              {t('reminders.assignedTo', 'Assigned To')} <span className="text-light-error">*</span>
            </label>
            <MultiSearchableSelect
              options={assigneeOptions}
              values={assignedValues}
              onChange={setAssignedValues}
              placeholder={t('reminders.selectUsersPlaceholder', 'Select users to assign')}
              disabled={loadingAssignees}
            />
            {assignedValues.some((v) => v.startsWith('d:')) && (
              <div className="mt-1">
                <AlertBanner
                  variant="warning"
                  message={t(
                    'reminders.completion.proxyAdminHint',
                    'External Lab Doctors do not have a portal login. 2-hour & overdue alerts notify the Branch Lab Admin for follow-up.',
                  )}
                />
              </div>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="font-label text-label-md font-semibold text-light-on-surface">
              {t('reminders.recurrence', 'Recurrence')}
            </label>
            <SearchableSelect
              options={recurrenceOptions}
              value={recurrence}
              onChange={(val) => setRecurrence(val as any)}
            />
          </div>
        </div>

        {/* Row 4: Date & Time */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="font-label text-label-md font-semibold text-light-on-surface">
              {recurrence === 'ONE_TIME'
                ? t('reminders.reminderDate', 'Reminder Date')
                : t('reminders.startDate', 'Start Date')}{' '}
              <span className="text-light-error">*</span>
            </label>
            <input
              type="date"
              className="ui-input min-h-[42px]"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              required
            />
            <span className="font-body text-label-sm text-light-on-surface-variant">
              {t('reminders.dateHelper', 'Choose a date within the next 3 years.')}
            </span>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="font-label text-label-md font-semibold text-light-on-surface">
              {t('reminders.reminderTime', 'Reminder Time')}{' '}
              <span className="text-light-error">*</span>
            </label>
            <input
              type="time"
              className="ui-input min-h-[42px]"
              value={reminderTime}
              onChange={(e) => setReminderTime(e.target.value)}
              required
            />
            <span className="font-body text-label-sm text-light-on-surface-variant">
              {t(
                'reminders.timeHelper',
                'Assignees receive an instant in-app alert and a notification 2 hours before the scheduled time.',
              )}
            </span>
          </div>
        </div>

        {/* Recurrence Sub-Box */}
        {recurrence !== 'ONE_TIME' && (
          <div className="rounded-xl border border-stage-blue-border bg-stage-blue-bg/40 p-4 flex flex-col gap-3.5">
            {/* Repeat Every Row */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-label text-label-md font-semibold text-stage-blue-text">
                {t('reminders.repeatEvery', 'Repeat every')}
              </span>
              <input
                type="number"
                className="ui-input !w-16 !min-h-[36px] !py-1 !px-2 text-center font-mono"
                min="1"
                max="365"
                value={repeatEvery}
                onChange={(e) => setRepeatEvery(Math.max(1, parseInt(e.target.value, 10) || 1))}
              />
              <span className="font-body text-body-sm text-light-on-surface">
                {recurrence === 'DAILY'
                  ? t('reminders.days', 'day(s)')
                  : recurrence === 'WEEKLY'
                    ? t('reminders.weeks', 'week(s)')
                    : recurrence === 'MONTHLY'
                      ? t('reminders.months', 'month(s)')
                      : t('reminders.years', 'year(s)')}
              </span>
            </div>

            {/* Weekly: Day Selection Buttons */}
            {recurrence === 'WEEKLY' && (
              <div className="flex flex-col gap-2">
                <span className="font-label text-label-sm font-semibold text-stage-blue-text">
                  {t('reminders.repeatOn', 'Repeat on')}
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {daysOfWeek.map((d) => {
                    const isSelected = repeatOnDays.includes(d.day);
                    return (
                      <button
                        key={d.day}
                        type="button"
                        onClick={() => toggleDayOfWeek(d.day)}
                        aria-pressed={isSelected}
                        className={`min-h-[36px] px-3 py-1.5 rounded-md font-label text-label-md border transition-colors ${
                          isSelected
                            ? 'bg-light-primary text-light-on-primary border-transparent font-bold shadow-bento'
                            : 'bg-light-surface text-light-on-surface border-hairline-border hover:bg-slate-well font-medium'
                        }`}
                      >
                        {d.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Monthly: Recurrence Pattern */}
            {recurrence === 'MONTHLY' && (
              <div className="flex flex-col gap-2">
                <span className="font-label text-label-sm font-semibold text-stage-blue-text">
                  {t('reminders.recurrence', 'Recurrence')}
                </span>

                <div className="flex flex-col gap-2">
                  <div
                    className={`flex flex-wrap items-center gap-2 p-2.5 rounded-lg border transition-colors ${
                      monthlyType === 'ON_DAY'
                        ? 'bg-light-surface border-hairline-border'
                        : 'border-transparent'
                    }`}
                  >
                    <input
                      type="radio"
                      id="monthly_on_day"
                      name="monthlyType"
                      checked={monthlyType === 'ON_DAY'}
                      onChange={() => setMonthlyType('ON_DAY')}
                    />
                    <label
                      htmlFor="monthly_on_day"
                      className="font-body text-body-sm text-light-on-surface cursor-pointer"
                    >
                      {t('reminders.onDayOfMonth', 'On day')}
                    </label>
                    <input
                      type="number"
                      className="ui-input !w-16 !min-h-[34px] !py-1 !px-2 text-center font-mono"
                      min="1"
                      max="31"
                      value={monthlyDay}
                      onChange={(e) =>
                        setMonthlyDay(Math.min(31, Math.max(1, parseInt(e.target.value, 10) || 1)))
                      }
                    />
                    <span className="font-body text-body-sm text-light-on-surface">
                      {t('reminders.ofTheMonth', 'of the month')}
                    </span>
                  </div>

                  <div
                    className={`flex flex-wrap items-center gap-2 p-2.5 rounded-lg border transition-colors ${
                      monthlyType === 'ON_THE'
                        ? 'bg-light-surface border-hairline-border'
                        : 'border-transparent'
                    }`}
                  >
                    <input
                      type="radio"
                      id="monthly_on_the"
                      name="monthlyType"
                      checked={monthlyType === 'ON_THE'}
                      onChange={() => setMonthlyType('ON_THE')}
                    />
                    <label
                      htmlFor="monthly_on_the"
                      className="font-body text-body-sm text-light-on-surface cursor-pointer"
                    >
                      {t('reminders.onThe', 'On the')}
                    </label>
                    <div className="w-[100px]">
                      <SearchableSelect
                        compact
                        options={monthlyRankOptions}
                        value={monthlyRank}
                        onChange={(val) => setMonthlyRank(val as any)}
                      />
                    </div>
                    <div className="w-[130px]">
                      <SearchableSelect
                        compact
                        options={monthlyWeekdayOptions}
                        value={monthlyWeekday}
                        onChange={(val) => setMonthlyWeekday(val)}
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Ends Section */}
            <div className="flex flex-col gap-2">
              <span className="font-label text-label-sm font-semibold text-stage-blue-text">
                {t('reminders.ends', 'Ends')}
              </span>

              <div className="flex flex-col gap-2">
                <div
                  className={`flex flex-wrap items-center gap-2 p-2.5 rounded-lg border transition-colors ${
                    endType === 'ON_DATE'
                      ? 'bg-light-surface border-hairline-border'
                      : 'border-transparent'
                  }`}
                >
                  <input
                    type="radio"
                    id="end_on_date"
                    name="endType"
                    checked={endType === 'ON_DATE'}
                    onChange={() => setEndType('ON_DATE')}
                  />
                  <label
                    htmlFor="end_on_date"
                    className="font-body text-body-sm text-light-on-surface cursor-pointer min-w-[64px]"
                  >
                    {t('reminders.onDate', 'On date')}
                  </label>
                  <input
                    type="date"
                    className="ui-input !w-auto !min-h-[34px] !py-1 !px-2.5 text-label-md"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    disabled={endType !== 'ON_DATE'}
                  />
                </div>

                <div
                  className={`flex flex-wrap items-center gap-2 p-2.5 rounded-lg border transition-colors ${
                    endType === 'AFTER_OCCURRENCES'
                      ? 'bg-light-surface border-hairline-border'
                      : 'border-transparent'
                  }`}
                >
                  <input
                    type="radio"
                    id="end_after"
                    name="endType"
                    checked={endType === 'AFTER_OCCURRENCES'}
                    onChange={() => setEndType('AFTER_OCCURRENCES')}
                  />
                  <label
                    htmlFor="end_after"
                    className="font-body text-body-sm text-light-on-surface cursor-pointer min-w-[64px]"
                  >
                    {t('reminders.after', 'After')}
                  </label>
                  <input
                    type="number"
                    className="ui-input !w-16 !min-h-[34px] !py-1 !px-2 text-center font-mono"
                    min="1"
                    max="365"
                    value={endOccurrences}
                    onChange={(e) =>
                      setEndOccurrences(Math.max(1, parseInt(e.target.value, 10) || 1))
                    }
                    disabled={endType !== 'AFTER_OCCURRENCES'}
                  />
                  <span className="font-body text-body-sm text-light-on-surface-variant">
                    {t('reminders.occurrences', 'occurrences')}
                  </span>
                </div>

                <div
                  className={`flex items-center gap-2 p-2.5 rounded-lg border transition-colors ${
                    endType === 'NEVER'
                      ? 'bg-light-surface border-hairline-border'
                      : 'border-transparent'
                  }`}
                >
                  <input
                    type="radio"
                    id="end_never"
                    name="endType"
                    checked={endType === 'NEVER'}
                    onChange={() => setEndType('NEVER')}
                  />
                  <label
                    htmlFor="end_never"
                    className="font-body text-body-sm text-light-on-surface cursor-pointer"
                  >
                    {t('reminders.never', 'Never')}
                  </label>
                </div>
              </div>
            </div>

            {/* Dashed Helper */}
            <div className="pt-2.5 border-t border-dashed border-stage-blue-border font-body text-label-sm text-light-on-surface-variant leading-relaxed">
              {t(
                'reminders.recurrenceBoxHelper',
                'Choose how often this reminder repeats, which days it uses, and when the series should stop. Limited to 365 upcoming occurrences, and never beyond 3 years from today.',
              )}
            </div>
          </div>
        )}

        {/* Description */}
        <div className="flex flex-col gap-1.5">
          <label className="font-label text-label-md font-semibold text-light-on-surface">
            {t('reminders.description', 'Description')}
          </label>
          <textarea
            className="ui-textarea"
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={t(
              'reminders.descriptionPlaceholder',
              'Optional details about this reminder',
            )}
          />
        </div>
      </form>
    </ModalShell>
  );
};
