import React, { useMemo, useState } from 'react';
import { AppSettings, NotificationItem, WeatherInfo } from '../types/app';
import { formatDateTimeVi } from '../utils/format';

export interface TabNotificationsProps {
  notifications: NotificationItem[];
  weather: WeatherInfo;
  settings: AppSettings;
  speakingId: string | null;
  isSpeakingWeather: boolean;
  queueCount: number;
  onSpeakNotification: (item: NotificationItem, repeatCount?: number, isTestRepeat?: boolean) => void;
  onStopSpeaking: () => void;
  onReadWeather: () => void;
  onRefreshWeather: () => void;
  onMarkAllRead: () => void;
  onClearNotifications: () => void;
  onSimulateIncomingNotification: (sample: {
    packageName?: string;
    appName?: string;
    sender?: string;
    title?: string;
    body: string;
  }) => void;
  onShowToast: (msg: string) => void;
}

export default function TabNotifications({
  notifications,
  weather,
  settings,
  speakingId,
  isSpeakingWeather,
  queueCount,
  onSpeakNotification,
  onStopSpeaking,
  onReadWeather,
  onRefreshWeather,
  onMarkAllRead,
  onClearNotifications,
  onSimulateIncomingNotification,
  onShowToast,
}: TabNotificationsProps) {
  const [filterApp, setFilterApp] = useState<string>('all');
  const [searchText, setSearchText] = useState<string>('');
  const [testSampleText, setTestSampleText] = useState<string>(
    'Zalo - Khách Trần Văn A chuyển khoản cọc 5.000.000đ đơn máy may trụ.'
  );

  const appFilters = useMemo(() => {
    const map = new Map<string, string>();
    for (const n of notifications) {
      const key = n.appName || n.packageName || 'Khác';
      if (!map.has(key)) map.set(key, key);
    }
    return ['all', ...Array.from(map.keys())];
  }, [notifications]);

  const filteredNotifications = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return notifications.filter((n) => {
      const appLabel = n.appName || n.packageName || 'Khác';
      if (filterApp !== 'all' && appLabel !== filterApp) return false;
      if (!q) return true;
      return `${n.appName || ''} ${n.sender || ''} ${n.title || ''} ${n.body || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [filterApp, notifications, searchText]);

  const handleTriggerTest10Times = () => {
    const cleanBody =
      testSampleText.trim() ||
      'Thông báo kiểm tra hàng đợi đọc lặp 10 lần trên Vĩ Lương Business.';
    const targetItem: NotificationItem =
      filteredNotifications[0] || notifications[0] || {
        id: `test_notif_${Date.now()}`,
        packageName: 'com.zing.zalo',
        appName: 'Zalo',
        sender: 'Kiểm tra hàng đợi',
        title: 'Test đọc lại 10 lần',
        body: cleanBody,
        timestamp: new Date().toISOString(),
        read: false,
        spokenCount: 0,
      };

    const itemToRepeat: NotificationItem = {
      ...targetItem,
      body: filteredNotifications[0] ? filteredNotifications[0].body : cleanBody,
    };

    onSpeakNotification(itemToRepeat, 10, true);
    onShowToast('Đã đưa thông báo vào hàng đợi test đọc lặp 10 lần.');
  };

  return (
    <div className="space-y-4">
      {/* 1. Khối đọc thông báo thời tiết hiện tại (Lỗi #4 & #13) */}
      <section className="rounded-2xl bg-slate-900 border border-slate-800 p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-sky-300">Thông báo thời tiết & Đọc thành tiếng</h2>
            <p className="text-xs text-slate-400">
              {weather.location || 'Bình Trị Đông, TP. Hồ Chí Minh'} •{' '}
              <strong className="text-amber-300">{weather.temperatureC ?? 31}°C</strong> •{' '}
              {weather.condition || 'Nắng nhẹ'}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onRefreshWeather}
              className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold"
            >
              Cập nhật thời tiết
            </button>
            <button
              type="button"
              onClick={onReadWeather}
              className="px-3 py-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold"
            >
              {isSpeakingWeather ? 'Đang đọc thời tiết...' : 'Đọc thời tiết'}
            </button>
          </div>
        </div>

        <p className="text-xs text-slate-300 bg-slate-950/80 border border-slate-800 rounded-xl p-2.5">
          Độ ẩm: {weather.humidity ?? 72}% • Gió: {weather.windKmh ?? 10} km/h —{' '}
          {weather.advice || 'Thời tiết thuận lợi cho công việc giao hàng.'}
        </p>
      </section>

      {/* 2. Hàng đợi lặp đọc thông báo + Test đọc lại 10 lần + Log thông báo (Lỗi #1 & #13) */}
      <section className="rounded-2xl bg-slate-900 border border-slate-800 p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-sky-300">
              Hàng đợi đọc & Log thông báo ({notifications.length})
            </h2>
            <p className="text-xs text-slate-400">
              Đang chờ trong hàng đợi: <strong>{queueCount}</strong> • Chế độ lặp mặc định:{' '}
              <strong>
                {settings.repeatNotifications ? `${settings.repeatCount || 2} lần` : '1 lần'}
              </strong>
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            {(speakingId || queueCount > 0 || isSpeakingWeather) && (
              <button
                type="button"
                onClick={onStopSpeaking}
                className="px-2.5 py-1.5 rounded-xl bg-rose-500/20 border border-rose-400/40 text-rose-200 text-xs font-bold"
              >
                Dừng đọc
              </button>
            )}
            <button
              type="button"
              onClick={handleTriggerTest10Times}
              className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold"
            >
              Test đọc lại 10 lần
            </button>
          </div>
        </div>

        {/* Mô phỏng / đẩy nhanh thông báo mẫu vào hàng đợi */}
        <div className="flex flex-col sm:flex-row gap-2 bg-slate-950/70 border border-slate-800 rounded-xl p-2.5">
          <input
            type="text"
            value={testSampleText}
            onChange={(e) => setTestSampleText(e.target.value)}
            placeholder="Nội dung thông báo mẫu để test đọc lặp..."
            className="flex-1 rounded-xl bg-slate-900 border border-slate-700 px-3 py-1.5 text-xs text-slate-100"
          />
          <button
            type="button"
            onClick={() =>
              onSimulateIncomingNotification({
                packageName: 'com.zing.zalo',
                appName: 'Zalo',
                sender: 'Thông báo mẫu',
                title: 'Tin nhắn Zalo mới',
                body:
                  testSampleText.trim() ||
                  'Khách hàng vừa nhắn hỏi mua máy xén da và máy trụ.',
              })
            }
            className="px-3 py-1.5 rounded-xl bg-sky-500/20 border border-sky-400/40 text-sky-200 text-xs font-semibold shrink-0"
          >
            Đẩy vào hàng đợi đọc
          </button>
        </div>

        {/* Bộ lọc & tìm kiếm log */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {appFilters.map((appKey) => (
              <button
                key={appKey}
                type="button"
                onClick={() => setFilterApp(appKey)}
                className={`px-2.5 py-1 rounded-xl text-xs font-semibold shrink-0 ${
                  filterApp === appKey
                    ? 'bg-sky-500/25 text-sky-200 border border-sky-400/40'
                    : 'bg-slate-950 text-slate-400 border border-slate-800'
                }`}
              >
                {appKey === 'all' ? 'Tất cả app' : appKey}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Tìm trong log thông báo..."
              className="rounded-xl bg-slate-950 border border-slate-700 px-2.5 py-1 text-xs text-slate-100 flex-1"
            />
            <button
              type="button"
              onClick={onMarkAllRead}
              className="px-2.5 py-1 rounded-xl bg-slate-800 text-slate-200 text-xs shrink-0"
            >
              Đã đọc hết
            </button>
            <button
              type="button"
              onClick={onClearNotifications}
              className="px-2.5 py-1 rounded-xl bg-rose-500/15 text-rose-300 text-xs shrink-0"
            >
              Xóa log
            </button>
          </div>
        </div>

        {/* Danh sách log thông báo + nút Đọc thành tiếng (Lỗi #13) */}
        <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
          {filteredNotifications.length === 0 ? (
            <div className="text-center text-xs text-slate-400 py-8 rounded-xl bg-slate-950 border border-slate-800">
              Chưa có thông báo nào trong log.
            </div>
          ) : (
            filteredNotifications.map((item) => {
              const isCurrentSpeaking = speakingId === item.id;
              return (
                <div
                  key={item.id}
                  className={`rounded-xl border p-3 space-y-1.5 ${
                    isCurrentSpeaking
                      ? 'bg-sky-950/35 border-sky-400/60'
                      : item.read
                        ? 'bg-slate-950/80 border-slate-800'
                        : 'bg-slate-950 border-amber-400/35'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-sky-500/20 text-sky-300">
                          {item.appName || 'Thông báo'}
                        </span>
                        <span className="text-xs font-bold text-slate-100 truncate">
                          {item.sender || item.title || 'Tin nhắn'}
                        </span>
                        {!item.read && (
                          <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300">
                            Mới
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        {formatDateTimeVi(item.timestamp)}
                        {typeof item.spokenCount === 'number' && item.spokenCount > 0
                          ? ` • Đã đọc ${item.spokenCount} lần`
                          : ''}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onSpeakNotification(item, 1, false)}
                        className="px-2.5 py-1 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold"
                      >
                        {isCurrentSpeaking ? 'Đang đọc...' : 'Đọc thành tiếng'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onSpeakNotification(item, 10, true)}
                        className="px-2 py-1 rounded-xl bg-amber-500/20 border border-amber-400/40 text-amber-200 text-[11px] font-semibold"
                      >
                        Đọc 10 lần
                      </button>
                    </div>
                  </div>

                  <p className="text-xs text-slate-200 leading-relaxed break-words">
                    {item.body}
                  </p>
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}
