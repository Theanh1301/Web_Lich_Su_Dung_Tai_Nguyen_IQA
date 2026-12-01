/**
 * APP.JS - Quản lý tài nguyên Viện Quản lý chất lượng và Khảo thí
 * Hỗ trợ: Xem Lịch Cả Tháng (12 Tháng), Chọn Bảng Dịch Vụ, Xem Chi Tiết Ngày
 */

// Cấu hình Kích thước
const CONFIG = {
    MONTH_DAY_WIDTH: 78, // px mỗi ngày trong chế độ tháng
    DAY_HOUR_WIDTH: 90,  // px mỗi giờ trong chế độ ngày
    START_HOUR: 7,       // 07:00
    END_HOUR: 19,        // 19:00
    RESOURCE_COL_WIDTH: 280
};

// Trạng thái ứng dụng
let appState = {
    viewMode: 'MONTH',          // 'MONTH' (mặc định) hoặc 'DAY'
    selectedYear: new Date().getFullYear(),
    selectedMonth: new Date().getMonth(), // 0 = Tháng 1, 10 = Tháng 11
    selectedDay: new Date().getDate(),
    selectedService: 'ALL',     // 'ALL' hoặc category.id (cat_lab, cat_meeting, cat_car...)
    categories: [],
    resources: [],
    bookings: [],
    currentUser: null
};

// Tên các ngày trong tuần
const DOW_NAMES = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

// Khởi chạy khi tải trang
document.addEventListener('DOMContentLoaded', () => {
    initApp();
});

function initApp() {
    // 1. Tải dữ liệu từ DataService
    appState.categories = DataService.getCategories();
    appState.resources = DataService.getEffectiveResources();
    appState.bookings = DataService.getBookings();
    appState.currentUser = DataService.getCurrentUser();

    // 2. Đồng bộ các điều khiển giao diện
    populateServiceDropdown();
    syncMonthYearSelectors();

    // 3. Render giao diện lịch
    renderCalendar();

    // 4. Lắng nghe sự kiện
    setupEventListeners();

    // 5. Lắng nghe cập nhật tự động từ máy chủ nội bộ
    window.onExternalDataUpdate = () => {
        appState.categories = DataService.getCategories();
        appState.resources = DataService.getEffectiveResources();
        appState.bookings = DataService.getBookings();
        populateServiceDropdown();
        renderCalendar();
        DataService.showSaveNotification('Lịch đã tự động đồng bộ thời gian thực!');
    };
}

// ---------------- Dropdown & Selectors ----------------
function populateServiceDropdown() {
    const select = document.getElementById('serviceTableSelect');
    if (!select) return;
    select.innerHTML = `<option value="ALL">📋 Tất Cả Các Tài Nguyên (${appState.resources.length})</option>`;

    appState.categories.forEach(cat => {
        const count = appState.resources.filter(r => r.categoryId === cat.id).length;
        const opt = document.createElement('option');
        opt.value = cat.id;
        opt.textContent = `${cat.name} (${count})`;
        select.appendChild(opt);
    });

    if (appState.selectedService && Array.from(select.options).some(o => o.value === appState.selectedService)) {
        select.value = appState.selectedService;
    }
}

function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function syncMonthYearSelectors() {
    const monthSel = document.getElementById('monthSelector');
    const yearSel = document.getElementById('yearSelector');

    if (monthSel) monthSel.value = appState.selectedMonth;
    if (yearSel) {
        const yStr = String(appState.selectedYear);
        if (!Array.from(yearSel.options).some(o => o.value === yStr)) {
            const opt = document.createElement('option');
            opt.value = yStr;
            opt.textContent = `Năm ${yStr}`;
            yearSel.appendChild(opt);
        }
        yearSel.value = yStr;
    }
}

function onMonthChange(monthVal) {
    appState.selectedMonth = parseInt(monthVal, 10);
    renderCalendar();
}

function onYearChange(yearVal) {
    appState.selectedYear = parseInt(yearVal, 10);
    renderCalendar();
}

function navigateMonth(delta) {
    let newMonth = appState.selectedMonth + delta;
    if (newMonth < 0) {
        newMonth = 11;
        appState.selectedYear -= 1;
    } else if (newMonth > 11) {
        newMonth = 0;
        appState.selectedYear += 1;
    }
    appState.selectedMonth = newMonth;
    syncMonthYearSelectors();
    renderCalendar();
}

function goToCurrentMonth() {
    const now = new Date();
    appState.selectedYear = now.getFullYear();
    appState.selectedMonth = now.getMonth();
    appState.selectedDay = now.getDate();
    syncMonthYearSelectors();
    renderCalendar();
}

function switchViewMode(mode) {
    appState.viewMode = mode;
    document.getElementById('btnViewMonth').classList.toggle('active', mode === 'MONTH');
    document.getElementById('btnViewDay').classList.toggle('active', mode === 'DAY');
    renderCalendar();
}

function onServiceTableChange(serviceId) {
    appState.selectedService = serviceId;
    updateServiceBanner();
    renderCalendar();
}

function updateServiceBanner() {
    const banner = document.getElementById('activeServiceInfoBanner');
    if (!banner) return;
    if (appState.selectedService === 'ALL') {
        banner.style.display = 'none';
    } else {
        const cat = appState.categories.find(c => c.id === appState.selectedService);
        const resCount = appState.resources.filter(r => r.categoryId === appState.selectedService).length;
        if (cat) {
            banner.style.display = 'flex';
            banner.innerHTML = `
                <div>
                    <i class="fa-solid ${cat.icon || 'fa-cubes'}" style="color: ${cat.color || '#2563eb'}; font-size: 16px; margin-right: 8px;"></i>
                    <b>Đang xem: ${cat.name}</b> (${cat.catalogType || 'Tài nguyên'} - ${cat.quantity || '1'}) • <i>${cat.managingDept || ''}</i>
                </div>
                <button class="btn btn-secondary btn-sm" onclick="onServiceTableChange('ALL'); document.getElementById('serviceTableSelect').value='ALL';">
                    Xem Tất Cả
                </button>
            `;
        }
    }
}

// ---------------- Master Render: Điều phối Month View & Day View ----------------
function renderCalendar() {
    const monthContainer = document.getElementById('monthCalendarContainer');
    const dayWrapper = document.getElementById('schedulerWrapper');

    if (appState.viewMode === 'MONTH') {
        if (monthContainer) monthContainer.style.display = 'block';
        if (dayWrapper) dayWrapper.style.display = 'none';
        renderMonthView();
    } else {
        if (monthContainer) monthContainer.style.display = 'none';
        if (dayWrapper) dayWrapper.style.display = 'block';
        renderDayView();
    }
}

// ==============================================================================
// 1. CHẾ ĐỘ XEM CẢ THÁNG (LỊCH 7 CỘT THỨ 2 -> CHỦ NHẬT TRÊN 1 MÀN HÌNH)
// ==============================================================================
function renderMonthView() {
    const container = document.getElementById('monthCalendarContainer');
    if (!container) return;
    container.innerHTML = '';

    const year = appState.selectedYear;
    const month = appState.selectedMonth; // 0-indexed
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const today = new Date();
    const isCurrentYearMonth = today.getFullYear() === year && today.getMonth() === month;
    const todayDate = today.getDate();

    // Tên bảng dịch vụ đang chọn để hiển thị trên tiêu đề
    let serviceLabel = 'TẤT CẢ TÀI NGUYÊN';
    if (appState.selectedService !== 'ALL') {
        const selectedCat = appState.categories.find(c => c.id === appState.selectedService);
        if (selectedCat) serviceLabel = selectedCat.name.toUpperCase();
    }

    // 1. Banner Tiêu Đề Lịch Tháng
    const banner = document.createElement('div');
    banner.className = 'month-cal-banner';
    banner.textContent = `LỊCH THÁNG ${String(month + 1).padStart(2, '0')}/${year} – ${serviceLabel}`;
    container.appendChild(banner);

    // 2. Hàng Tiêu Đề Thứ 2 -> Chủ Nhật
    const weekdaysRow = document.createElement('div');
    weekdaysRow.className = 'month-cal-weekdays';
    const weekdayNames = ['Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy', 'Chủ nhật'];
    weekdayNames.forEach((name, idx) => {
        const cell = document.createElement('div');
        cell.className = `month-cal-weekday-cell ${idx >= 5 ? 'is-weekend' : ''}`;
        cell.textContent = name;
        weekdaysRow.appendChild(cell);
    });
    container.appendChild(weekdaysRow);

    // 3. Lưới 7 cột các ngày trong tháng (Thứ 2 đầu tuần)
    const firstDow = new Date(year, month, 1).getDay(); // 0=CN, 1=T2 ... 6=T7
    const startOffset = firstDow === 0 ? 6 : firstDow - 1;
    const totalCells = Math.ceil((startOffset + daysInMonth) / 7) * 7;

    // Danh sách resourceId hợp lệ theo bộ lọc đang chọn
    const allowedResourceIds = new Set();
    if (appState.selectedService !== 'ALL') {
        allowedResourceIds.add(appState.selectedService);
        appState.resources
            .filter(r => r.categoryId === appState.selectedService)
            .forEach(r => allowedResourceIds.add(r.id));
    }

    const grid = document.createElement('div');
    grid.className = 'month-cal-grid';

    for (let i = 0; i < totalCells; i++) {
        const colIdx = i % 7; // 0..4 = T2..T6, 5=T7, 6=CN
        const isWeekend = colIdx >= 5;
        const dayNum = i - startOffset + 1;
        const isValidDay = dayNum >= 1 && dayNum <= daysInMonth;

        const cell = document.createElement('div');
        cell.className = `month-cal-cell ${isWeekend ? 'is-weekend' : ''} ${!isValidDay ? 'is-empty' : ''}`;

        if (!isValidDay) {
            const emptyTop = document.createElement('div');
            emptyTop.className = `month-cal-date-bar ${isWeekend ? 'is-weekend' : ''}`;
            emptyTop.innerHTML = '&nbsp;';
            cell.appendChild(emptyTop);

            const emptyBody = document.createElement('div');
            emptyBody.className = 'month-cal-events';
            cell.appendChild(emptyBody);
            grid.appendChild(cell);
            continue;
        }

        const isToday = isCurrentYearMonth && dayNum === todayDate;
        if (isToday) cell.classList.add('is-today');

        const dayStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
        const dateDisplay = `${String(dayNum).padStart(2, '0')}/${String(month + 1).padStart(2, '0')}/${year}`;

        // Dải ngày phía trên ô
        const dateBar = document.createElement('div');
        dateBar.className = `month-cal-date-bar ${isWeekend ? 'is-weekend' : ''} ${isToday ? 'is-today' : ''}`;
        dateBar.title = `Nhấp để xem chi tiết theo giờ ngày ${dateDisplay}`;
        dateBar.innerHTML = isToday
            ? `<span>${dateDisplay}</span> <span class="today-pill">Hôm nay</span>`
            : `<span>${dateDisplay}</span>`;
        dateBar.onclick = () => {
            appState.selectedDay = dayNum;
            switchViewMode('DAY');
        };
        cell.appendChild(dateBar);

        // Vùng hiển thị danh sách lịch đặt trong ngày
        const eventsBox = document.createElement('div');
        eventsBox.className = 'month-cal-events';

        const bookingsOnDay = appState.bookings
            .filter(b => {
                if (b.date !== dayStr) return false;
                if (b.status === 'REJECTED' || b.status === 'CANCELLED') return false;
                if (appState.selectedService !== 'ALL' && !allowedResourceIds.has(b.resourceId)) return false;
                return true;
            })
            .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));

        bookingsOnDay.forEach(booking => {
            const resObj = appState.resources.find(r => r.id === booking.resourceId);
            const cat = appState.categories.find(c => c.id === booking.resourceId || (resObj && resObj.categoryId === c.id));
            const resLabel = resObj ? resObj.name : (cat ? cat.name : '');
            const accentColor = (cat && cat.color) ? cat.color : '#2563eb';

            const item = document.createElement('div');
            item.className = `month-cal-event ${booking.status === 'PENDING' ? 'is-pending' : ''}`;
            item.style.borderLeftColor = accentColor;
            item.title = `${booking.startTime} - ${booking.endTime}: ${booking.title}${resLabel ? ' [' + resLabel + ']' : ''} (${booking.userName})`;

            const timeRange = (booking.startTime && booking.endTime) ? `(${escapeHtml(booking.startTime)} - ${escapeHtml(booking.endTime)})` : '';
            const pendingTag = booking.status === 'PENDING' ? `<span class="pending-badge-mini">Chờ duyệt</span>` : '';
            const resTag = (appState.selectedService === 'ALL' && resLabel)
                ? `<div class="event-res-tag" style="color:${accentColor};"><i class="fa-solid fa-location-dot" style="font-size:9px;"></i> ${escapeHtml(resLabel)}</div>`
                : '';

            item.innerHTML = `
                ${resTag}
                <div class="event-main-title">${escapeHtml(booking.title)} ${pendingTag}</div>
                ${timeRange ? `<div class="event-time-range">${timeRange}</div>` : ''}
            `;
            item.onclick = (e) => {
                e.stopPropagation();
                openBookingDetailModal(booking, cat);
            };
            eventsBox.appendChild(item);
        });

        cell.appendChild(eventsBox);
        grid.appendChild(cell);
    }

    container.appendChild(grid);
}

// ==============================================================================
// 2. CHẾ ĐỘ XEM CHI TIẾT NGÀY (DAY TIMELINE: 07:00 - 19:00)
// ==============================================================================
function renderDayView() {
    const headerTrack = document.getElementById('columnsTrack');
    const gridBody = document.getElementById('timelineBody');
    const titleHeader = document.getElementById('resourceHeaderTitle');

    headerTrack.innerHTML = '';
    gridBody.innerHTML = '';

    const year = appState.selectedYear;
    const month = appState.selectedMonth;
    const day = appState.selectedDay;
    const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

    titleHeader.innerHTML = `<i class="fa-solid fa-cubes-stacked"></i> TÀI NGUYÊN (${day}/${month + 1}/${year})`;

    // Header giờ: 07:00 -> 19:00
    for (let h = CONFIG.START_HOUR; h <= CONFIG.END_HOUR; h++) {
        const cell = document.createElement('div');
        cell.className = 'hour-header-cell';
        cell.style.width = `${CONFIG.DAY_HOUR_WIDTH}px`;
        cell.textContent = `${h.toString().padStart(2, '0')}:00`;
        headerTrack.appendChild(cell);
    }

    const totalHours = CONFIG.END_HOUR - CONFIG.START_HOUR + 1;
    const totalWidthPx = totalHours * CONFIG.DAY_HOUR_WIDTH;

    // Lọc danh mục
    const categoriesToRender = appState.selectedService === 'ALL'
        ? appState.categories
        : appState.categories.filter(c => c.id === appState.selectedService);

    categoriesToRender.forEach(cat => {
        const resourcesInCat = appState.resources.filter(r => r.categoryId === cat.id);
        if (resourcesInCat.length === 0) return;

        // Group Header Row
        const groupRow = document.createElement('div');
        groupRow.className = 'category-group-row';
        groupRow.style.width = `calc(${CONFIG.RESOURCE_COL_WIDTH}px + ${totalWidthPx}px)`;
        groupRow.innerHTML = `
            <i class="fa-solid ${cat.icon || 'fa-cubes'}" style="color: ${cat.color || '#2563eb'}"></i>
            <span>${cat.name.toUpperCase()} (${cat.catalogType || 'Tài nguyên'} - ${cat.quantity || '1'})</span>
            <span style="font-weight: normal; font-size: 11.5px; color: #64748b; margin-left: auto;">
                <i class="fa-solid fa-building"></i> ${cat.managingDept || 'Phòng phụ trách'}
            </span>
        `;
        gridBody.appendChild(groupRow);

        resourcesInCat.forEach(res => {
            const row = document.createElement('div');
            row.className = 'resource-row';
            row.style.width = `calc(${CONFIG.RESOURCE_COL_WIDTH}px + ${totalWidthPx}px)`;

            const infoCell = document.createElement('div');
            infoCell.className = 'resource-info-cell';
            infoCell.innerHTML = `
                <div class="resource-name">${res.name}</div>
                <div class="resource-meta"><span><i class="fa-solid fa-location-dot"></i> ${res.location}</span></div>
            `;
            row.appendChild(infoCell);

            const slotsTrack = document.createElement('div');
            slotsTrack.className = 'slots-track';
            slotsTrack.style.width = `${totalWidthPx}px`;

            const resBookings = appState.bookings.filter(b =>
                (b.resourceId === res.id || (res.id === cat.id && b.resourceId === cat.id)) &&
                b.date === dateStr &&
                b.status !== 'REJECTED' &&
                b.status !== 'CANCELLED'
            );
            resBookings.forEach(booking => {
                const block = createDayBookingBlock(booking, cat);
                if (block) slotsTrack.appendChild(block);
            });

            row.appendChild(slotsTrack);
            gridBody.appendChild(row);
        });
    });
}

function createDayBookingBlock(booking, category) {
    if (!booking.startTime || !booking.endTime || !booking.startTime.includes(':') || !booking.endTime.includes(':')) {
        return null;
    }
    const [startH, startM] = booking.startTime.split(':').map(Number);
    const [endH, endM] = booking.endTime.split(':').map(Number);
    if (isNaN(startH) || isNaN(startM) || isNaN(endH) || isNaN(endM)) return null;

    const startDecimal = startH + (startM / 60);
    const endDecimal = endH + (endM / 60);

    if (endDecimal <= CONFIG.START_HOUR || startDecimal >= (CONFIG.END_HOUR + 1)) return null;

    const clampedStart = Math.max(startDecimal, CONFIG.START_HOUR);
    const clampedEnd = Math.min(endDecimal, CONFIG.END_HOUR + 1);

    const left = (clampedStart - CONFIG.START_HOUR) * CONFIG.DAY_HOUR_WIDTH;
    const width = (clampedEnd - clampedStart) * CONFIG.DAY_HOUR_WIDTH;

    const block = document.createElement('div');
    block.className = `booking-block ${booking.status === 'PENDING' ? 'status-pending' : ''}`;
    block.style.left = `${left + 2}px`;
    block.style.width = `${width - 4}px`;
    block.style.borderLeftColor = (category && category.color) ? category.color : '#2563eb';
    block.innerHTML = `
        <div style="font-weight:600; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
            ${booking.status === 'PENDING' ? '[Chờ duyệt] ' : ''}${escapeHtml(booking.title)}
        </div>
        <div style="font-size:11px; opacity:0.85;">${escapeHtml(booking.startTime)} - ${escapeHtml(booking.endTime)} • ${escapeHtml(booking.userName)}</div>
    `;

    block.onclick = (e) => {
        e.stopPropagation();
        openBookingDetailModal(booking, category);
    };

    return block;
}

// ---------------- Modal: Chi Tiết Lịch ----------------
function openBookingDetailModal(booking, category) {
    const modal = document.getElementById('bookingDetailModal');
    const content = document.getElementById('bookingDetailContent');
    const resource = appState.resources.find(r => r.id === booking.resourceId) || appState.categories.find(c => c.id === booking.resourceId);

    let detailsHtml = '';
    if (booking.notes && booking.notes.trim()) {
        detailsHtml += `<tr><td style="color:#64748b; padding:4px 0;">Ghi chú:</td><td style="font-weight:600; padding:4px 0 4px 12px;">${escapeHtml(booking.notes)}</td></tr>`;
    }
    if (booking.details && typeof booking.details === 'object') {
        for (const [key, val] of Object.entries(booking.details)) {
            if (key === 'Ghi chú' && booking.notes) continue;
            const displayVal = Array.isArray(val) ? val.join(', ') : val;
            if (displayVal !== undefined && displayVal !== null && displayVal !== '') {
                detailsHtml += `<tr><td style="color:#64748b; padding:4px 0;">${escapeHtml(key)}:</td><td style="font-weight:600; padding:4px 0 4px 12px;">${escapeHtml(displayVal)}</td></tr>`;
            }
        }
    }

    const statusBadgeStyle = booking.status === 'APPROVED'
        ? 'background:#dbeafe; color:#1e40af;'
        : (booking.status === 'PENDING' ? 'background:#fef3c7; color:#92400e;' : 'background:#fee2e2; color:#991b1b;');
    const statusText = booking.status === 'APPROVED'
        ? 'ĐÃ DUYỆT'
        : (booking.status === 'PENDING' ? 'CHỜ DUYỆT' : (booking.status === 'REJECTED' ? 'TỪ CHỐI' : 'ĐÃ HỦY'));

    content.innerHTML = `
        <div style="margin-bottom: 16px;">
            <span style="font-size: 11px; font-weight:700; padding:2px 8px; border-radius:4px; ${statusBadgeStyle}">
                ${statusText}
            </span>
            <h3 style="font-size: 16.5px; font-weight:700; margin-top: 8px; color: #0f172a;">${escapeHtml(booking.title)}</h3>
        </div>

        <table style="width: 100%; font-size: 13.5px; border-collapse: collapse; margin-bottom: 16px;">
            <tr><td style="color:#64748b; width:130px; padding:4px 0;">Tài nguyên:</td><td style="font-weight:600; padding:4px 0 4px 12px;">${escapeHtml(resource ? resource.name : '-')}</td></tr>
            <tr><td style="color:#64748b; padding:4px 0;">Địa điểm:</td><td style="font-weight:600; padding:4px 0 4px 12px;">${escapeHtml(resource ? resource.location : '-')}</td></tr>
            <tr><td style="color:#64748b; padding:4px 0;">Thời gian:</td><td style="font-weight:600; padding:4px 0 4px 12px;">${escapeHtml(booking.startTime)} - ${escapeHtml(booking.endTime)} (Ngày ${escapeHtml(booking.date)})</td></tr>
            <tr><td style="color:#64748b; padding:4px 0;">Người đặt:</td><td style="font-weight:600; padding:4px 0 4px 12px;">${escapeHtml(booking.userName)}</td></tr>
            ${detailsHtml}
        </table>
    `;

    document.getElementById('detailModalActions').innerHTML = `
        <button class="btn btn-secondary" onclick="closeModal('bookingDetailModal')">Đóng</button>
    `;

    modal.classList.add('active');
}

function cancelBooking(bookingId) {
    showToast('Trang xem lịch chỉ dùng để hiển thị thông tin, không cho phép chỉnh sửa hoặc hủy lịch!', 'info');
}

// ---------------- Helpers & Toast ----------------
function closeModal(id) {
    const el = document.getElementById(id);
    if (el) el.classList.remove('active');
}

function showToast(message, type = 'info') {
    const container = document.getElementById('toastContainer');
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    const icon = type === 'success' ? 'fa-circle-check' : (type === 'error' ? 'fa-circle-exclamation' : 'fa-circle-info');
    toast.innerHTML = `<i class="fa-solid ${icon}"></i> <span>${message}</span>`;
    container.appendChild(toast);

    setTimeout(() => {
        toast.style.opacity = '0';
        setTimeout(() => toast.remove(), 250);
    }, 3500);
}

function setupEventListeners() {
    document.querySelectorAll('.modal-backdrop').forEach(backdrop => {
        backdrop.addEventListener('click', (e) => {
            if (e.target === backdrop) backdrop.classList.remove('active');
        });
    });
}
